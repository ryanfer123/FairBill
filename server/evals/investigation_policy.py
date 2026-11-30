"""Read-only investigation experiment. The hosted review does not import this module."""

from collections import Counter
from copy import deepcopy
from dataclasses import dataclass
from time import perf_counter
from typing import Callable, Literal

from fairbill import investigation
from fairbill.rules import RULES, _scenario, run_rules

Action = Literal[
    "duplicates", "quantities", "line_arithmetic", "invoice_arithmetic", "settlement", "patient_report",
    "ask_service_record", "ask_policy", "stop",
]
LABELS: dict[Action, str] = {
    "duplicates": "compare repeated invoice charges with distinct service orders",
    "quantities": "compare billed quantities with documented quantities",
    "line_arithmetic": "reconcile an item quantity times its unit rate with the line amount",
    "invoice_arithmetic": "reconcile the printed invoice total with the sum of its charges",
    "settlement": "check insurance deductions against the supplied policy clauses",
    "patient_report": "record the service the patient marked as not received",
    "ask_service_record": "ask for a dated service order or quantity record",
    "ask_policy": "ask for the missing insurance policy clause",
    "stop": "stop this review without requesting evidence or running another check",
}
CHECKS = tuple(check for check in RULES if check in LABELS)
MAX_STEPS = 4


@dataclass(frozen=True)
class Menu:
    revision: int
    actions: tuple[Action, ...]
    facts: tuple[str, ...]
    ambiguous: bool


@dataclass(frozen=True)
class Decision:
    revision: int
    action: Action


Selector = Callable[[Menu], Decision | None]


def rows_at(case):
    return [(doc, row) for doc in case["documents"] for row in doc["rows"]]


def menu_at(case, rows, completed, findings) -> Menu:
    charges = investigation.grouped_rows(rows, "charge")
    orders = investigation.grouped_rows(rows, "order")
    quantities = investigation.grouped_rows(rows, "quantity")
    counts = Counter(row["type"] for _, row in rows)
    repeat_groups = sum(len(items) > 1 for items in charges.values())
    quantity_matches = sum(key in charges for key in quantities)
    conflicting = sum(len({row["units"] for _, row in records}) > 1 for records in quantities.values())
    for records in orders.values():
        units: dict[str, set[int]] = {}
        for _, row in records:
            units.setdefault(row["reference"].casefold(), set()).add(row["units"])
        conflicting += sum(len(values) > 1 for values in units.values())
    reported = sum(row["type"] == "charge" and row["received"] is False for _, row in rows)
    lines = [row for _, row in rows if row["type"] == "charge"]
    totals = [row["amount"] for _, row in rows if row["type"] == "invoice_total"]
    line_mismatch = sum(row["unit_price"] is not None and row["units"] * row["unit_price"] != row["amount"]
                        for row in lines)
    total_mismatch = bool(lines and len(totals) == 1 and totals[0] != sum(row["amount"] for row in lines))
    signals = dict(duplicates=repeat_groups, quantities=quantity_matches, line_arithmetic=line_mismatch,
                   invoice_arithmetic=total_mismatch, settlement=counts["deduction"], patient_report=reported)
    old = {item["check"] for item in case["findings"] if item["status"] == "active"}
    actions = [check for check in CHECKS if (signals[check] or check in old) and check not in completed]
    checks_open = len(actions)
    active = {item["check"] for item in findings if item["status"] == "active"}
    ask_service = (
        ("duplicates" in active and not orders)
        or (counts["quantity"] and not quantity_matches)
        or (conflicting and not checks_open)
    )
    if ask_service:
        actions.append("ask_service_record")
    if "settlement" in active and not counts["clause"]:
        actions.append("ask_policy")
    actions.append("stop")
    facts = (
        f"Unreviewed repeated charge groups: {repeat_groups if 'duplicates' in actions else 0}",
        f"Unreviewed quantity groups with an invoice match: {quantity_matches if 'quantities' in actions else 0}",
        f"Unreviewed monetary line and total mismatches: {line_mismatch if 'line_arithmetic' in actions else 0}, "
        f"{int(total_mismatch) if 'invoice_arithmetic' in actions else 0}",
        f"Unreviewed insurance deductions: {signals['settlement'] if 'settlement' in actions else 0}",
        f"Unreviewed services marked not received: {reported if 'patient_report' in actions else 0}",
        f"Confirmed service order rows: {counts['order']}",
        f"Confirmed policy clause rows: {counts['clause']}",
        f"Conflicting evidence groups: {conflicting}",
        f"Completed checks: {', '.join(completed) or 'none'}",
        f"Active questions by check: {', '.join(sorted(active)) or 'none'}",
    )
    substantive = len(actions) - 1
    return Menu(case["revision"], tuple(actions), facts, substantive > 1 or bool(conflicting))


def rules(menu: Menu) -> Decision:
    return Decision(menu.revision, menu.actions[0])


def _try(selector: Selector | None, menu: Menu):
    if selector is None:
        return None, "unavailable"
    try:
        result = selector(menu)
    except TimeoutError:
        return None, "timeout"
    except (ValueError, OSError, RuntimeError):
        return None, "unavailable"
    if result is None:
        return None, "abstained"
    if not isinstance(result, Decision) or result.action not in menu.actions:
        return None, "invalid"
    if result.revision != menu.revision:
        return None, "stale_decision"
    return result, "selected"


def run(case: dict, revision: int, *, enabled: bool = False, primary: Selector | None = None,
        primary_name: str = "rules", ambiguous_only: bool = False,
        live_revision: Callable[[], int] | None = None,
        bundled: Callable[[Menu, dict], Decision | None] | None = None) -> dict:
    """Use only a caller-owned fictional snapshot. No writes, network, or outbound actions."""
    current = live_revision or (lambda: case["revision"])
    if case["revision"] != revision or current() != revision:
        raise ValueError("Stale case revision")
    if (case["sample"] or not all(doc["confirmed"] for doc in case["documents"])
            or not any(doc["kind"] == "invoice" for doc in case["documents"])):
        raise ValueError("Use a confirmed fictional non-demo case")
    case = deepcopy(case)
    if not enabled:
        run_rules(case, allow_model=False, allow_fictional=False)
        return {"case": case, "steps": [], "stop": "existing_review"}
    rows = rows_at(case)
    locations = {(doc["id"], row["id"]): (doc, row) for doc, row in rows}
    findings = []
    completed = []
    steps = []
    stop = "budget"
    for _ in range(MAX_STEPS):
        if current() != revision:
            stop = "stale_case"
            break
        menu = menu_at(case, rows, completed, findings)
        start = perf_counter()
        if ambiguous_only and not menu.ambiguous:
            answer, reason, source = rules(menu), "routine", "rules"
        elif bundled is None:
            answer, reason = _try(primary, menu)
            source = primary_name
        else:
            checked = not any(action in CHECKS for action in menu.actions)
            snapshot = {**case, "findings": findings,
                        "investigated_revision": revision if checked else case["investigated_revision"]}
            answer, reason = _try(lambda choices: bundled(choices, snapshot), menu)
            source = "bundled"
        # The model can rank available checks, but a terminal action must wait
        # until those checks have run. Keep the same menu for trained adapters.
        if answer is not None and answer.action not in CHECKS and menu.actions[0] in CHECKS:
            answer, reason = None, "checks_pending"
        if answer is None:
            answer, source = rules(menu), "rules"
        if current() != revision:
            stop = "stale_case"
            break
        event = {"revision": revision, "action": answer.action, "source": source, "decision": reason,
                 "decision_ms": round(1000 * (perf_counter() - start), 3), "evidence": []}
        steps.append(event)
        if answer.action not in CHECKS:
            stop = answer.action
            event["outcome"] = "stopped" if stop == "stop" else "evidence_requested"
            break
        completed.append(answer.action)
        results = RULES[answer.action](rows, None)
        for item in results:
            if not item["evidence"]:
                raise ValueError("Check result lacks evidence")
            for ref in item["evidence"]:
                pair = locations.get((ref["document_id"], ref["row_id"]))
                if pair is None or ref != investigation.ref(pair, ref["relation"]):
                    raise ValueError("Check result does not match confirmed evidence")
                event["evidence"].append({key: ref[key] for key in ("document_id", "row_id", "page", "line")})
        if current() != revision:
            event.update(outcome="stale_case", evidence=[])
            stop = "stale_case"
            break
        current_ids = {item["id"] for item in results}
        withdrawn = [
            {**old, "status": "withdrawn", "amount": None, "adjustment": False,
             "explanation": "The current confirmed evidence no longer supports this question."}
            for old in case["findings"]
            if old["check"] == answer.action and old["status"] == "active" and old["id"] not in current_ids
        ]
        findings.extend([*results, *withdrawn])
        event["outcome"] = dict(Counter(item["status"] for item in [*results, *withdrawn]))
    unchecked = [action for action in menu_at(case, rows, completed, findings).actions
                 if action in CHECKS]
    stale = stop == "stale_case"
    return {"revision": revision, "steps": steps, "stop": stop, "unchecked": unchecked,
            "findings": [] if stale else findings,
            "scenario": None if stale or unchecked else _scenario(rows, findings)}
