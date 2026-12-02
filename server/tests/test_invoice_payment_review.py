import pytest

from test_v1_workflow import client, new_case, operation


@pytest.mark.parametrize("footer, difference", [
    ("Advance Paid ₹600.00\nNet Payable ₹2,400.00", 40000),
    ("Advance Paid ₹600.00\nNet Payable ₹3,200.00", 40000),
    ("Advance Paid ₹600.00\nNet Payable ₹2,800.00", None),
    ("Net Payable ₹2,400.00", None),
    ("Advance Paid ₹600.00\nAdvance Paid ₹600.00\nNet Payable ₹2,400.00", None),
])
def test_patient_reviews_printed_payment_rows_and_line_amounts(client, footer, difference):
    case = new_case(client, sample=False)
    response = client.post(f"/v1/cases/{case['id']}/documents/text", json={
        "revision": case["revision"], "kind": "invoice", "text": (
            "Description | Qty | Rate (₹) | Amount (₹)\n"
            "Observation (4 days @ 500) | 1 | 500.00 | 2,250.00\n"
            "Support | 1 | 120.00 | 350.00\n"
            "Supplies | 2 | 400.00 | 800.00\n"
            f"Gross Total ₹3,400.00\n{footer}"
        ),
    })
    assert response.status_code == 200, response.text
    uploaded = response.json()
    document, = uploaded["documents"]
    assert not document["confirmed"]
    assert not uploaded["findings"]
    confirmed = operation(client, uploaded, f"documents/{document['id']}/confirm", rows=document["rows"])
    reviewed = operation(client, confirmed, "investigate")
    questions = [item for item in reviewed["findings"] if item["check"] == "net_payable_arithmetic"]
    if difference is None:
        assert questions == []
    else:
        question, = questions
        assert question["amount"] == difference and not question["adjustment"]
        assert question["status"] == "active"
        assert "₹2,800.00" in question["explanation"]
        assert [ref["quote"].split(" ₹")[0] for ref in question["evidence"]] == ["Gross Total", "Advance Paid", "Net Payable"]
    assert "invoice_arithmetic" not in [item["check"] for item in reviewed["findings"]]
    assert reviewed["scenario"]["billed"] == 340000 and reviewed["scenario"]["adjustments"] is None
    lines = [item for item in reviewed["findings"] if item["check"] == "line_arithmetic"]
    assert [(item["title"], item["amount"]) for item in lines] == [("Observation", 25000), ("Support", 23000)]
    assert "4 days at ₹500.00 = ₹2,000.00" in lines[0]["explanation"]
    assert "quantity column lists 1" in lines[0]["explanation"]
