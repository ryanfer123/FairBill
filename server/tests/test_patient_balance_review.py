import pymupdf
import pytest

from fairbill.documents import read_rows
from test_india_pilot import attach
from test_v1_workflow import client, new_case, operation

INVOICE = (
    "Cashless Final Hospital Bill\n"
    "Invoice No. FB-4537\n"
    "Currency: INR\n"
    "Description | Qty | Rate | Amount\n"
    "Fictional consultation | 1 | 600 | 600\n"
    "Gross total: 600\n"
    "Patient balance due: 250"
)
SETTLEMENT = (
    "Final Claim Settlement Advice\n"
    "Claim type: Cashless\n"
    "Hospital Bill No: fb-4537\n"
    "Particulars | Claimed amount | Admitted amount | Disallowed amount\n"
    "Fictional consultation | ₹600 | ₹450 | ₹150\n"
    "Patient balance due | ₹150"
)


def import_pair(client, invoice=INVOICE, settlement=SETTLEMENT):
    case, invoice_id = attach(client, new_case(client, sample=False), "invoice", invoice)
    case, statement_id = attach(client, case, "settlement", settlement)
    return case, invoice_id, statement_id


def balance_questions(reviewed):
    return [finding for finding in reviewed["findings"] if finding["check"] == "patient_balance"]


@pytest.mark.parametrize(("patient_balance", "difference", "direction"), [
    ("150", 10000, "more"), ("350", 10000, "less"), ("250", None, None), ("0", 25000, "more"),
])
def test_review_reconciles_explicit_final_patient_balances(client, patient_balance, difference, direction):
    settlement = SETTLEMENT.replace("Patient balance due | ₹150", f"Patient balance due | ₹{patient_balance}")
    case, invoice_id, statement_id = import_pair(client, settlement=settlement)
    invoice_row, = [row for row in case["documents"][0]["rows"] if row["type"] == "patient_balance"]
    statement_row, = [row for row in case["documents"][1]["rows"] if row["type"] == "patient_balance"]
    assert invoice_row["amount"] == 25000 and statement_row["amount"] == int(patient_balance) * 100
    reviewed = operation(client, case, "investigate")
    assert reviewed["scenario"]["billed"] == 60000
    assert reviewed["scenario"]["adjustments"] == 0
    assert reviewed["scenario"]["unresolved_deduction"] == 15000
    if difference is None:
        assert not balance_questions(reviewed)
        return
    question, = balance_questions(reviewed)
    assert question["amount"] == difference and not question["adjustment"]
    assert f"shows ₹{difference // 100}.00 {direction}" in question["explanation"]
    assert "FB-4537" not in question["explanation"]
    assert [(item["document_id"], item["line"], item["quote"]) for item in question["evidence"]] == [
        (invoice_id, 7, "Patient balance due: 250"),
        (statement_id, 6, f"Patient balance due | ₹{patient_balance}"),
    ]
    response = client.get(f"/v1/cases/{case['id']}/packet", params={"revision": reviewed["revision"]})
    assert response.status_code == 200
    with pymupdf.open(stream=response.content, filetype="pdf") as pdf:
        redacted = "\n".join(page.get_text() for page in pdf)
    assert question["title"] in redacted
    assert "FB-4537" not in redacted.upper()


@pytest.mark.parametrize(("target", "old", "new"), [
    ("settlement", "fb-4537", "fb-9999"),
    ("settlement", "Final Claim Settlement Advice", "Provisional Claim Settlement Advice\nFinal Claim Settlement Advice"),
    ("settlement", "Claim type: Cashless", "Claim type: Reimbursement"),
    ("settlement", "Patient balance due | ₹150", "Amount admitted | ₹150"),
    ("settlement", "Patient balance due | ₹150", "Patient balance due | ₹150\nPatient balance due | ₹50"),
    ("settlement", "Patient balance due | ₹150", "Patient balance due | 150"),
    ("settlement", "Patient balance due | ₹150", "Patient balance due after deposit: ₹150"),
    ("settlement", "Hospital Bill No: fb-4537", "Hospital Bill No: fb-4537\nInvoice No: fb-7777"),
    ("invoice", "Patient balance due: 250", "Advance paid: 100\nPatient balance due: 250"),
    ("invoice", "Patient balance due: 250", "Net payable: 250"),
])
def test_review_leaves_incomparable_patient_balances_alone(client, target, old, new):
    documents = {"invoice": INVOICE, "settlement": SETTLEMENT}
    documents[target] = documents[target].replace(old, new)
    case, _, _ = import_pair(client, **documents)
    assert not balance_questions(operation(client, case, "investigate"))


def test_patient_balances_after_advance_use_the_same_basis(client):
    invoice = INVOICE.replace("Patient balance due: 250",
                              "Advance paid: 100\nPatient balance due (after insurer payment and advance): 250")
    settlement = SETTLEMENT.replace("Patient balance due | ₹150", "Balance payable by patient after deposit | ₹150")
    case, _, _ = import_pair(client, invoice, settlement)
    question, = balance_questions(operation(client, case, "investigate"))
    assert question["amount"] == 10000


def test_revised_patient_amount_withdraws_old_question_when_source_no_longer_matches(client):
    case, _, statement_id = import_pair(client)
    reviewed = operation(client, case, "investigate")
    old, = balance_questions(reviewed)
    statement = next(doc for doc in reviewed["documents"] if doc["id"] == statement_id)
    rows = [{**row, "amount": 25000} if row["type"] == "patient_balance" else row for row in statement["rows"]]
    revised = operation(client, reviewed, f"documents/{statement_id}/confirm", rows=rows)
    question, = balance_questions(operation(client, revised, "investigate"))
    assert question["id"] == old["id"]
    assert question["status"] == "withdrawn" and question["amount"] is None


def test_balance_requires_an_invoice_number_and_one_clear_rupee_row():
    for text in [
        INVOICE.replace("Invoice No. FB-4537", "Claim No. FB-4537"),
        INVOICE.replace("Currency: INR", "Currency: USD"),
        INVOICE.replace("Patient balance due: 250", "Patient balance due: 250\nPatient balance due: unreadable"),
    ]:
        rows, _ = read_rows([text], "invoice", observed=True)
        assert not any(row["type"] == "patient_balance" for row in rows)


def test_cashless_balance_check_from_pdf_uploads(client):
    case = new_case(client, sample=False)
    uri = f"/v1/cases/{case['id']}/documents/file"
    for kind, text in [("invoice", INVOICE), ("settlement", SETTLEMENT.replace("₹", "INR "))]:
        with pymupdf.open() as pdf:
            page = pdf.new_page()
            for index, line in enumerate(text.splitlines()):
                page.insert_text((38, 70 + 18 * index), line)
            source = pdf.tobytes()
        response = client.post(uri, data={"revision": case["revision"], "kind": kind},
                               files={"file": (f"fictional-{kind}.pdf", source, "application/pdf")})
        assert response.status_code == 200, response.text
        case = response.json()
        document = case["documents"][-1]
        assert any(row["type"] == "patient_balance" for row in document["rows"])
        case = operation(client, case, f"documents/{document['id']}/confirm")
    question, = balance_questions(operation(client, case, "investigate"))
    assert question["amount"] == 10000
