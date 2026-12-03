import json
from concurrent.futures import ThreadPoolExecutor

import httpx

from fairbill.v1 import email_delivery
from test_india_pilot import attach
from test_v1_workflow import AUTH, OTHER, client, new_case, operation


def prepare(client, monkeypatch, *, approve=True):
    invoice = "Currency: INR\nDescription | Qty | Rate | Amount\nFictional test | 1 | 50 | 50\nGross total: 50"
    case, _ = attach(client, new_case(client, sample=False), "invoice", invoice)
    case = operation(client, case, "investigate")
    case = operation(client, case, "drafts", action="letter")
    draft = case["drafts"]["letter"]
    if approve:
        case = operation(client, case, "approvals", action="letter", hash=draft["hash"])
    monkeypatch.setenv("FAIRBILL_APPROVED_EMAIL", "1")
    monkeypatch.setenv("FAIRBILL_RESEND_API_KEY", "test-key")
    monkeypatch.setenv("FAIRBILL_EMAIL_FROM", "sender@example.invalid")
    monkeypatch.setenv("FAIRBILL_EMAIL_RECIPIENT_ALLOWLIST", "controlled@example.invalid,second@example.invalid")
    monkeypatch.setenv("FAIRBILL_EMAIL_CASE_ALLOWLIST", case["id"])
    return case, draft


def test_approved_email_uses_exact_text_once_and_returns_acceptance(client, monkeypatch):
    case, draft = prepare(client, monkeypatch)
    requests = []
    real_client = httpx.Client

    def transport(request):
        requests.append(request)
        assert str(request.url) == "https://api.resend.com/emails"
        assert request.headers["Idempotency-Key"].startswith("fairbill-")
        assert json.loads(request.content) == {
            "from": "sender@example.invalid", "to": ["controlled@example.invalid"],
            "subject": "Hospital bill clarification", "text": draft["text"],
        }
        return httpx.Response(200, json={"id": "fixture-receipt"})

    monkeypatch.setattr(email_delivery.httpx, "Client", lambda **kwargs:
                        real_client(transport=httpx.MockTransport(transport), **kwargs))
    path = f"/v1/cases/{case['id']}/deliveries/email"
    data = {"revision": draft["revision"], "hash": draft["hash"], "recipient": "controlled@example.invalid", "confirmed": True}
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: client.post(path, json=data), range(2)))
    assert all(item.status_code in {200, 409} for item in results)
    replay = client.post(path, json=data)
    assert replay.status_code == 200 and replay.json()["status"] == "accepted"
    assert len(requests) == 1
    assert client.post(path, json={**data, "recipient": "second@example.invalid"}).status_code == 409
    stored = client.get(path.split("/deliveries")[0]).json()
    assert "controlled@example.invalid" not in json.dumps(stored)
    assert "destination_hash" not in json.dumps(stored)


def test_outreach_requires_case_recipient_owner_revision_and_current_approval(client, monkeypatch):
    case, draft = prepare(client, monkeypatch, approve=False)
    def forbidden(*_args, **_kwargs):
        raise AssertionError("External send must not be attempted")

    monkeypatch.setattr(email_delivery, "_send", forbidden)
    path = f"/v1/cases/{case['id']}/deliveries/email"
    data = {"revision": draft["revision"], "hash": draft["hash"], "recipient": "controlled@example.invalid", "confirmed": True}
    assert client.post(path, json=data, headers=OTHER).status_code == 404
    assert client.post(path, json=data).status_code == 409
    operation(client, case, "approvals", action="letter", hash=draft["hash"])
    assert client.post(path, json={**data, "revision": draft["revision"] + 1}).status_code == 409
    assert client.post(path, json={**data, "recipient": "not-approved@example.invalid"}).status_code == 403
    assert client.post(path, json={**data, "confirmed": False}).status_code == 422
    operation(client, case, "approvals/withdraw", action="letter", hash=draft["hash"])
    assert client.post(path, json=data, headers=AUTH).status_code == 409
    monkeypatch.delenv("FAIRBILL_APPROVED_EMAIL")
    assert client.post(path, json=data).status_code == 404


def test_uncertain_delivery_never_automatically_retries(client, monkeypatch):
    case, draft = prepare(client, monkeypatch)
    calls = []

    def timeout(*_args):
        calls.append(True)
        return "unknown"

    monkeypatch.setattr(email_delivery, "_send", timeout)
    path = f"/v1/cases/{case['id']}/deliveries/email"
    data = {"revision": draft["revision"], "hash": draft["hash"], "recipient": "controlled@example.invalid", "confirmed": True}
    for _ in range(2):
        response = client.post(path, json=data)
        assert response.status_code == 200 and response.json()["status"] == "unknown"
    assert len(calls) == 1
