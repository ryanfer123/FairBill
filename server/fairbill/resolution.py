import hashlib
import os
import re
import textwrap
from collections.abc import Iterable
from pathlib import Path
from typing import Literal

import pymupdf

from .claims import validate_claims
from .investigation import Wording, eligible_for_model, event, gemini
from .redaction import RedactionError, assert_no_private_values, known_values, redact_text

Action = Literal["letter", "call"]
OPENINGS = ("Please review the following items on my hospital bill and settlement statement.",
            "I am requesting clarification about the following items.")
CLOSINGS = ("Please send a written response with any supporting records.",
            "Thank you for reviewing these questions.")


def money(amount: int) -> str:
    whole, fraction = divmod(abs(amount), 100)
    leading, tail = divmod(whole, 1000)
    digits = str(whole)
    if leading:
        groups = [f"{tail:03d}"]
        while leading >= 100:
            leading, group = divmod(leading, 100)
            groups.append(f"{group:02d}")
        groups.append(str(leading))
        digits = ",".join(reversed(groups))
    sign = "−" if amount < 0 else ""
    return f"{sign}₹{digits}.{fraction:02d}"


def approved_points(case):
    points = []
    for item in case["findings"]:
        if item["status"] != "active":
            continue
        label = item["title"]
        amount = item["amount"]
        value = f" ({money(amount)})" if amount is not None else ""
        ask = {
            "duplicates": "Please confirm the repeated entries against their service orders.",
            "quantities": "Please reconcile the billed and documented quantities.",
            "settlement": "Please explain the deduction and identify the policy clause.",
            "patient_balance": "Please reconcile the hospital’s patient balance with the insurer’s final cashless advice.",
            "patient_report": "Please confirm the service against the treatment record.",
            "unit_limit": "Please confirm the documented units for this service.",
            "line_arithmetic": "Please explain how the line amount was calculated.",
            "invoice_arithmetic": "Please reconcile the itemised charges with the invoice total.",
            "net_payable_arithmetic": "Please explain the printed net payable after the advance and list any other adjustments.",
            "missing_itemisation": "Please provide the itemised invoice with a breakdown of the charges.",
            "reference_tariff": "Please explain the difference from the cited fictional reference tariff.",
        }.get(item["check"], "Please clarify this item using the linked supporting records.")
        points.append(f"{label}{value}. {ask}")
    return points


def make_draft(case: dict, action: Action, *, allow_model: bool = True, patient_call: bool = False) -> dict:
    points = approved_points(case)
    if not points:
        points = ["Please provide an itemised bill and the available billing records."]
    fallback_reason = None
    if action == "letter":
        model_allowed = allow_model and eligible_for_model(case)
        choice = gemini(
            Wording,
            "Choose an opening and closing by copying exactly one sentence from each list. "
            "The message will request clarification about hospital billing. "
            f"Openings: {OPENINGS}. Closings: {CLOSINGS}.",
        ) if model_allowed else None
        text = "\n\n".join(("Dear billing or claims team,", OPENINGS[0], *points, CLOSINGS[0], "Thank you."))
        mode = "Offline"
        if choice:
            candidate = "\n\n".join(("Dear billing or claims team,", choice.opening, *points, choice.closing, "Thank you."))
            if validate_claims(candidate, case):
                fallback_reason = "unsupported_claim"
            elif choice.opening in OPENINGS and choice.closing in CLOSINGS:
                text, mode = candidate, "Gemini"
            else:
                fallback_reason = "unverified_model_wording"
        elif model_allowed and os.environ.get("GEMINI_API_KEY"):
            fallback_reason = "model_unavailable"
    else:
        introduction = (
            "I'm calling about my hospital bill. I can verify my identity if needed.",
        ) if patient_call else (
            "I am FairBill, a virtual billing advocate. The patient is on the line.",
            "I will wait while the patient completes identity verification.",
        )
        text = "\n\n".join((
            *introduction, *points,
            "Could you place a hold while you review the account and provide the itemised bill, supporting records and a reference number?",
        ))
        mode = "Offline"
    digest = hashlib.sha256(text.encode("utf-8")).hexdigest()
    draft = {"action": action, "revision": case["revision"], "hash": digest, "text": text, "mode": mode}
    if fallback_reason:
        draft["fallback_reason"] = fallback_reason
        event(case, "Draft used the offline template", fallback_reason, "Resolution strategist")
    case["drafts"][action] = draft
    event(case, f"{action.title()} prepared", f"Exact wording ready for review. Draft mode: {mode}.",
          "Resolution strategist")
    return draft


def packet_lines(case: dict) -> list[str]:
    scenario = case["scenario"]
    lines = ["FairBill  /  Redacted evidence packet", f"Synthetic demo  |  Case revision {case['revision']}", ""]
    billed = scenario["billed"]
    lines.append(f"Original invoice: {money(billed) if billed is not None else 'Unavailable'}")
    if scenario["conditional"] is not None and scenario["conditional"] != billed:
        lines.append(f"If billing agrees with these questions: {money(scenario['conditional'])}")
        lines.append("The estimate only applies if billing agrees to change the charges.")
    if scenario["unresolved_deduction"]:
        lines.append(f"Insurer deduction to explain: {money(scenario['unresolved_deduction'])}")
        lines.append("The insurer deduction is separate from the hospital invoice.")
    lines += ["", "Evidence review", ""]
    if not case["findings"]:
        lines.extend(("No questions were found in this review.", ""))
    bundled_sources = {doc["sha256"] for doc in case["documents"] if doc["bundled"]}
    for item in case["findings"]:
        value = f"  |  {money(item['amount'])}" if item["amount"] is not None else ""
        lines.append(f"{item['title']}  |  {item['status'].title()}{value}")
        lines.append(item["explanation"])
        for ref in item["evidence"]:
            kind = ref["document_kind"]
            label = {"invoice": "Hospital invoice", "settlement": "Insurer settlement", "policy": "Insurance policy",
                     "order": "Service order"}.get(kind, kind.replace("_", " ").title())
            lines.append(f"Source: {label}, page {ref['page']}, line {ref['line']}")
            if ref["sha256"] in bundled_sources and ref["basis"] == "document" and ref["quote"]:
                lines.append(f"  {ref['quote']}")
        lines.append("")
    lines += ["Revision history"]
    for entry in case["history"]:
        total = entry["scenario"]["conditional"]
        lines.append(f"Revision {entry['revision']}: {money(total) if total is not None else 'Unavailable'}")
    return lines


def _packet_parts(line, face, currency_body, rupee, size, available_width):
    rupee_width = rupee.text_length("₹", fontsize=size)
    adjustment = rupee_width - currency_body.text_length("₹", fontsize=size)
    for part in textwrap.wrap(line, width=93) or [""]:
        width = (currency_body.text_length(part, fontsize=size) + adjustment * part.count("₹")
                 if "₹" in part else face.text_length(part, fontsize=size))
        if width <= available_width:
            yield part
        else:
            # A character-count limit alone can overflow for wide letters.
            widest = max(rupee_width, *face.char_lengths(part, fontsize=size),
                         *currency_body.char_lengths(part, fontsize=size))
            yield from textwrap.wrap(part, width=max(1, int(available_width / widest)))


def evidence_packet(lines: list[str]) -> bytes:
    fonts = Path(__file__).with_name("fonts")
    heading = pymupdf.Font("hebo")
    body = pymupdf.Font("helv")
    currency_body = pymupdf.Font(fontfile=str(fonts / "PTSans-Regular.ttf"))
    rupee = pymupdf.Font(fontfile=str(fonts / "FairBillUISans-Semibold.ttf"))
    page_width, margin = 595, 46
    ink = (0.10, 0.20, 0.19)
    styled_packet = bool(lines and lines[0] == "FairBill  /  Redacted evidence packet")
    sections = {"Evidence review", "Revision history", "Approved letter | Simulation only"}
    totals = ("Original invoice:", "If billing agrees with these questions:", "Insurer deduction to explain:")
    captions = {"Evidence review": "What to ask about", "Revision history": "Earlier reviews"}
    edge = page_width - margin
    with pymupdf.open() as pdf:
        page = None
        y = 0
        source = []
        for line in lines[1:] if styled_packet else lines:
            question = re.fullmatch(r"(.+?)  \|  (Active|Withdrawn)(?:  \|  (.+))?", line) if styled_packet else None
            if question:
                title, status, amount = question.groups()
                source.append(("question", title))
                qualifier = "Open question" if status == "Active" else "Closed after review"
                source.append(("detail", f"{qualifier}  ·  {amount}" if amount else qualifier))
            else:
                role = "section" if styled_packet and line in sections else "detail" if line.startswith("Source: ") else "body"
                source.append((role, captions.get(line, line) if role == "section" else line))
        for index, (role, line) in enumerate(source):
            section = role == "section"
            question = role == "question"
            bold = section or question
            summary = styled_packet and line.startswith(totals)
            size, face = (13, heading) if section else (11, heading) if question else (10, body) if role == "detail" else (10.5, body)
            if styled_packet and not line:
                y += 9
                continue
            parts = list(_packet_parts(line, face, currency_body, rupee, size, edge - margin))
            for part in parts:
                page_end = 765 if styled_packet else 782
                if page is None or y > page_end - (35 if bold else 0):
                    page = pdf.new_page(width=page_width, height=842)
                    y = 55
                    if styled_packet:
                        page.insert_text((margin, 43), "FairBill", fontsize=11, fontname="hebo", color=ink)
                        page.draw_line((margin, 53), (edge, 53), color=(0.63, 0.72, 0.64), width=0.6)
                        y = 76
                        if len(pdf) == 1:
                            page.insert_text((margin, y), "Redacted evidence packet", fontsize=24,
                                             fontname="hebo", color=ink)
                            y += 25
                assert page is not None
                if styled_packet and index == 0:
                    page.insert_text((margin, y), part, fontsize=size, fontname="helv", color=(0.24, 0.33, 0.28))
                else:
                    if section:
                        page.draw_line((margin, y - 16), (edge, y - 16), color=(0.63, 0.72, 0.64), width=0.6)
                    if summary:
                        page.draw_rect((margin - 6, y - 12, edge + 6, y + 7), color=None, fill=(0.93, 0.96, 0.92))
                    tone = (0.24, 0.33, 0.28) if role == "detail" else ink
                    if "₹" in part:
                        # Keep the original body face and give the symbol its own font.
                        writer = pymupdf.TextWriter(page.rect)
                        position = (margin, y)
                        for text in re.split("(₹)", part):
                            if text:
                                _, position = writer.append(position, text, font=rupee if text == "₹" else currency_body,
                                                            fontsize=size)
                        writer.write_text(page, color=tone)
                    else:
                        page.insert_text((margin, y), part, fontsize=size,
                                         fontname="hebo" if bold else "helv", color=tone)
                y += 21 if section or summary else 16
        if styled_packet:
            for number, page in enumerate(pdf, 1):
                page.draw_line((margin, 793), (edge, 793), color=(0.63, 0.72, 0.64), width=0.6)
                page.insert_text((margin, 809), f"Page {number} of {len(pdf)}", fontsize=9, fontname="helv", color=ink)
            pdf.set_metadata({"title": "Redacted evidence packet", "author": "FairBill"})
        return pdf.tobytes(garbage=4, deflate=True)


def _approved_packet_letter(case: dict, candidate: dict | None) -> str | None:
    approval = case.get("approvals", {}).get("letter")
    if not approval:
        return None
    if candidate is None:
        candidate = case.get("drafts", {}).get("letter")
    if not candidate or approval.get("hash") != candidate.get("hash"):
        return None
    text = candidate.get("text")
    digest = candidate.get("hash")
    if not isinstance(text, str) or not isinstance(digest, str) or candidate.get("revision") != case["revision"]:
        return None
    return text if hashlib.sha256(text.encode()).hexdigest() == digest else None


def redacted_packet(
    case: dict, *, approved_letter: dict | None = None, known_pii: Iterable[str] = (), live_case: bool = False,
) -> tuple[list[str], bytes]:
    lines = packet_lines(case)
    revision = f"Case revision {case['revision']}"
    lines[1] = revision if live_case else f"Synthetic demo | Simulated outreach only | {revision}"
    # Patient-edited prose can contain names and addresses outside the patterns we recognize.
    letter = None if live_case else _approved_packet_letter(case, approved_letter)
    if letter:
        lines.extend(("", "Approved letter | Simulation only", *letter.splitlines()))
    private = known_values(case, known_pii, letter=letter)
    clean = [redact_text(line, private) for line in lines]
    assert_no_private_values("\n".join(clean), private)
    packet = evidence_packet(clean)
    with pymupdf.open(stream=packet, filetype="pdf") as pdf:
        output_text = "\n".join(page.get_text() for page in pdf)
    assert_no_private_values(output_text, private)
    return clean, packet
