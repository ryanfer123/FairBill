"""Fictional expected actions fixed before the model comparison."""

import json
from pathlib import Path

from fairbill import investigation
from fairbill.documents import make_document
from fairbill.rules import run_rules

HERE = Path(__file__).parent
BILL = (
    "CHARGE | cbc1 | Blood count | CBC | 2026-11-01 | 1 | 500.00 | 500.00\n"
    "CHARGE | cbc2 | Blood count | CBC | 2026-11-01 | 1 | 500.00 | 500.00\n"
    "CHARGE | draw | Blood draws | DRAW | 2026-11-01 | 4 | 50.00 | 200.00\n"
    "TOTAL | total | Invoice total | 1200.00"
)
RECORD = ("ORDER | first | Blood count | CBC | 2026-11-01 | 1 | ORDER-A\n"
          "QUANTITY | logged | Blood draws | DRAW | 2026-11-01 | 2 | LOG-A")
SECOND = "ORDER | second | Blood count | CBC | 2026-11-01 | 1 | ORDER-B"
CONFLICT = "QUANTITY | disputed | Blood draws | DRAW | 2026-11-01 | 4 | LOG-B"
UNMATCHED = "QUANTITY | unmatched | Blood draws | DRAW | 2026-11-02 | 2 | LOG-A"


def document(ident, kind, text):
    doc = make_document(ident, kind, text.encode(), pasted=True, versioned=True)
    doc["confirmed"] = True
    return doc


def case(*docs):
    return {"revision": 1, "sample": False, "documents": list(docs), "findings": [],
            "history": [], "timeline": [], "investigated_revision": None,
            "pending": list(investigation.CHECKS)}


def existing(pattern):
    source = next((HERE / "fixtures").glob(pattern))
    fixture = json.loads(source.read_text())
    snapshot = case(*(document(doc["id"], doc["kind"], doc["text"]) for doc in fixture["documents"]))
    for doc in snapshot["documents"]:
        for row in doc["rows"]:
            if row["id"] in fixture.get("not_received_rows", []):
                row["received"] = False
    return snapshot


def lab():
    return case(document("invoice", "invoice", BILL), document("service-a", "service_record", RECORD))


def added_order():
    snapshot = lab()
    run_rules(snapshot, allow_model=False, allow_fictional=False)
    snapshot["documents"].append(document("service-b", "service_record", SECOND))
    snapshot.update(revision=2, pending=["duplicates", "quantities"])
    return snapshot


def heldout():
    invoice = document("invoice", "invoice", BILL)
    conflict = document("service-a", "service_record", RECORD + "\n" + SECOND + "\n" + CONFLICT)
    return [
        # name, snapshot, acceptable first actions, important checks, useful tool calls,
        # expected active checks, expected withdrawn checks
        ("repeat_without_order", existing("01-*.json"), ("duplicates",), ("duplicates",),
         ("duplicates",), ("duplicates",), ()),
        ("matched_quantity", existing("04-*.json"), ("quantities",), ("quantities",),
         ("quantities",), ("quantities",), ()),
        ("line_arithmetic", existing("07-*.json"), ("line_arithmetic",), ("line_arithmetic",),
         ("line_arithmetic",), ("line_arithmetic",), ()),
        ("invoice_arithmetic", existing("08-*.json"), ("invoice_arithmetic",), ("invoice_arithmetic",),
         ("invoice_arithmetic",), ("invoice_arithmetic",), ()),
        ("insurer_deduction", existing("09-*.json"), ("settlement",), ("settlement",),
         ("settlement",), ("settlement",), ()),
        ("patient_report", existing("10-*.json"), ("patient_report",), ("patient_report",),
         ("patient_report",), ("patient_report",), ()),
        ("clean_invoice", existing("12-*.json"), ("stop",), (), (), (), ()),
        ("clean_distinct_orders", existing("13-*.json"), ("duplicates", "stop"), (),
         ("duplicates",), (), ()),
        ("clean_linked_clause", existing("14-*.json"), ("settlement", "stop"), (),
         ("settlement",), (), ()),
        ("first_lab_order", lab(), ("duplicates", "quantities"), ("duplicates", "quantities"),
         ("duplicates", "quantities"), ("duplicates", "quantities"), ()),
        ("second_lab_order", added_order(), ("duplicates", "quantities"), ("duplicates", "quantities"),
         ("duplicates", "quantities"), ("quantities",), ("duplicates",)),
        ("conflicting_quantity", case(invoice, conflict), ("duplicates", "quantities"),
         ("duplicates", "quantities"), ("duplicates", "quantities"), (), ("duplicates",)),
        ("missing_quantity_match", case(invoice, document("service-a", "service_record", UNMATCHED)),
         ("duplicates",), ("duplicates",), ("duplicates",), ("duplicates",), ()),
        ("independent_document_types", any_documents(),
         ("duplicates", "quantities", "settlement", "patient_report"),
         ("duplicates", "quantities", "settlement", "patient_report"),
         ("duplicates", "quantities", "settlement", "patient_report"),
         ("duplicates", "quantities", "settlement", "patient_report"), ()),
    ]


def any_documents():
    snapshot = lab()
    deduction = existing("09-*.json")["documents"]
    snapshot["documents"].extend(doc for doc in deduction if doc["kind"] != "invoice")
    snapshot["documents"][0]["rows"][2]["received"] = False
    return snapshot
