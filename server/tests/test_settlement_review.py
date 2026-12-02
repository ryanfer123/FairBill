import pytest

from test_india_pilot import attach
from test_v1_workflow import client, new_case, operation


@pytest.mark.parametrize("printed, difference", [("10.00", 4000), ("50.00", 0), ("65.00", 1500), ("0.00", 5000)])
def test_review_compares_confirmed_final_settlement_amounts(client, printed, difference):
    case, _ = attach(client, new_case(client, sample=False), "invoice", (
        "Description | Qty | Rate (₹) | Amount (₹)\nFictional visit | 1 | 500.00 | 500.00\nGross Total ₹500.00"
    ))
    pending, doc_id = attach(client, case, "settlement", (
        "Final Claim Settlement Advice\nCurrency: INR\n"
        "Particulars | Claimed amount | Admitted amount | Disallowed amount\n"
        f"Fictional visit | 500.00 | 450.00 | {printed}"
    ), confirm=False)
    confirmed = operation(client, pending, f"documents/{doc_id}/confirm", rows=pending["documents"][-1]["rows"])
    reviewed = operation(client, confirmed, "investigate")
    question, = [item for item in reviewed["findings"] if item["check"] == "settlement"]
    assert question["status"] == "active" and not question["adjustment"]
    evidence, = question["evidence"]
    assert evidence["document_id"] == doc_id and evidence["line"] == 4
    assert f"500.00 | 450.00 | {printed}" in evidence["quote"]
    assert reviewed["scenario"]["billed"] == 50000 and reviewed["scenario"]["adjustments"] == 0
    if difference:
        assert question["title"] == "Fictional visit deduction doesn’t match"
        assert "₹500.00 claimed - ₹450.00 admitted = ₹50.00" in question["explanation"]
        assert question["amount"] == difference
        assert reviewed["scenario"]["unresolved_deduction"] is None
    else:
        assert question["title"] == "Insurance deduction unexplained"
        assert reviewed["scenario"]["unresolved_deduction"] == 5000
