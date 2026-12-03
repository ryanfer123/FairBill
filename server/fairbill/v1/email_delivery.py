"""Explicit, single-dispatch email pilot for controlled recipients and cases."""

import hashlib
import os
import re
from dataclasses import dataclass, field
from datetime import UTC, datetime
from uuid import uuid4

import httpx
from fastapi import HTTPException

from ..investigation import event, now
from . import store
from .models import EmailDelivery, SendApprovedEmail

EMAIL = re.compile(r"[A-Za-z0-9][A-Za-z0-9._%+\-]{0,63}@[A-Za-z0-9](?:[A-Za-z0-9.\-]*[A-Za-z0-9])?\.[A-Za-z]{2,63}")
RESEND_URL = "https://api.resend.com/emails"
SUBJECT = "Hospital bill clarification"


@dataclass(frozen=True)
class Config:
    api_key: str = field(repr=False)
    sender: str
    cases: frozenset[str]
    destinations: frozenset[str]


def _values(name):
    return frozenset(value.strip() for value in os.getenv(name, "").split(",") if value.strip())


def config() -> Config | None:
    if os.getenv("FAIRBILL_APPROVED_EMAIL") != "1":
        return None
    key = os.getenv("FAIRBILL_RESEND_API_KEY", "").strip()
    sender = os.getenv("FAIRBILL_EMAIL_FROM", "").strip()
    cases = _values("FAIRBILL_EMAIL_CASE_ALLOWLIST")
    destinations = _values("FAIRBILL_EMAIL_RECIPIENT_ALLOWLIST")
    if not key or not EMAIL.fullmatch(sender) or not cases or not destinations or not all(map(EMAIL.fullmatch, destinations)):
        return None
    return Config(key, sender, cases, destinations)


def _send(settings: Config, destination: str, text: str, attempt: str):
    try:
        with httpx.Client(timeout=8, follow_redirects=False, trust_env=False) as client:
            response = client.post(RESEND_URL, headers={
                "Authorization": f"Bearer {settings.api_key}",
                "Idempotency-Key": f"fairbill-{attempt}",
            }, json={"from": settings.sender, "to": [destination], "subject": SUBJECT, "text": text})
        if response.status_code in {400, 401, 403, 404, 422}:
            return "rejected"
        if response.is_success:
            provider_id = response.json().get("id")
            if isinstance(provider_id, str) and provider_id:
                return "accepted"
    except (httpx.HTTPError, ValueError, AttributeError):
        pass
    return "unknown"


def public_status(item: dict) -> EmailDelivery:
    view = EmailDelivery.model_validate(item)
    elapsed = datetime.now(UTC) - view.started_at
    if view.status == "sending" and elapsed.total_seconds() > 75:
        return view.model_copy(update={"status": "unknown"})
    return view


def send(owner: str, case_id: str, data: SendApprovedEmail, settings: Config) -> EmailDelivery:
    from ..api import exact_draft

    if case_id not in settings.cases:
        raise HTTPException(404, "Automated email is unavailable for this case.")
    if data.recipient not in settings.destinations:
        raise HTTPException(403, "This recipient is outside the controlled email pilot.")

    scope = f"{data.revision}:{data.hash}"
    destination_hash = hashlib.sha256(data.recipient.encode()).hexdigest()
    attempt = str(uuid4())

    def claim(case):
        draft = exact_draft(case, data)
        approval = case["approvals"].get("letter")
        if case["sample"] or not approval or approval["revision"] != data.revision or approval["hash"] != draft["hash"]:
            raise HTTPException(409, "Approve the exact wording before sending this email.")
        deliveries = case.setdefault("email_deliveries", {})
        if scope in deliveries:
            if deliveries[scope]["destination_hash"] != destination_hash:
                raise HTTPException(409, "This approved draft already has an email attempt.")
            return case
        deliveries[scope] = {
            "id": attempt, "revision": data.revision, "hash": data.hash,
            "destination_hash": destination_hash, "started_at": now(), "status": "sending",
        }
        event(case, "Approved email requested", "You confirmed sending the approved wording to the displayed recipient.", "Patient")
        return case

    committed = store.mutate(owner, None, "claim-approved-email", {"scope": scope, "attempt": attempt}, claim, case_id)
    delivery = committed["email_deliveries"][scope]
    if delivery["id"] != attempt:
        return public_status(delivery)

    status = _send(settings, data.recipient, committed["drafts"]["letter"]["text"], attempt)

    def finish(case):
        item = case["email_deliveries"][scope]
        if item["id"] != attempt:
            return case
        item["status"] = status
        messages = {
            "accepted": "The email provider accepted the message.",
            "rejected": "The email provider rejected the message.",
            "unknown": "The email provider could not confirm the result. Check before sending again.",
        }
        event(case, "Email sending status", messages[status], "FairBill")
        return case

    for _ in range(3):
        try:
            saved = store.mutate(owner, None, "finish-approved-email", {"attempt": attempt, "status": status}, finish, case_id)
            return public_status(saved["email_deliveries"][scope])
        except HTTPException as cause:
            if cause.status_code != 409:
                raise
    raise HTTPException(503, "FairBill could not save the email status. Refresh the case before trying again.")
