from datetime import date

import pytest

from fairbill import price_lookup
from test_india_pilot import attach
from test_v1_workflow import OTHER, client, new_case, operation

BILL = "\n".join((
    "Tata Memorial Hospital, Parel",
    "Billing category: B",
    "CHARGE|surgery|Grade I surgery|O161|2026-11-20|1|15000|15000",
    "CHARGE|medicine|Paracetamol 500 mg tablet per tablet|RX01|2026-11-20|3|20|60",
    "CHARGE|different|Metformin XR 500 mg tablet per tablet|RX02|2026-11-20|2|40|80",
    "CHARGE|unknown|Diagnostic service|X15|2026-11-20|1|150|150",
))
QUOTE = "\n".join((
    "Written hospital quote", "Tata Memorial Hospital, Parel", "Service date: 2026-11-20",
    "X15 Diagnostic service INR 120.00 per service",
))


def lookup(client, case, **kwargs):
    return client.post(f"/v1/cases/{case['id']}/price-lookup",
                       json={"revision": case["revision"]}, **kwargs)


def with_quote(client, case, quote=QUOTE):
    case, quote_id = attach(client, case, "service_record", quote, confirm=False)
    return operation(client, case, f"documents/{quote_id}/confirm", confirm_quote_text=True)


def test_automatic_checks_use_real_pinned_catalog_rows_and_quote_excerpts(client, monkeypatch):
    fetched = []
    monkeypatch.setattr(price_lookup, "source_status", lambda url, digest: fetched.append((url, digest)) or "live")
    case, invoice_id = attach(client, new_case(client, sample=False), "invoice", BILL)
    case = with_quote(client, case)
    response = lookup(client, case)
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["revision"] == case["revision"]
    found = {group["kind"]: group["result"]["findings"][0] for group in data["matches"]}
    assert found["tariff"]["reference_paise"] == 1_200_000
    assert found["tariff"]["source_url"].endswith("#page=39")
    assert found["medicine_reference"]["reference_paise"] == 279
    assert found["medicine_reference"]["source_url"].endswith("#page=45")
    assert "excludes applicable GST" in found["medicine_reference"]["detail"]
    assert found["hospital_quote"]["reference_paise"] == 12000
    assert found["hospital_quote"]["reference_record"]["quote"] == QUOTE.splitlines()[-1]
    assert [(item["invoice_id"], item["kind"]) for item in data["fallback"]] == [(invoice_id, "medicine_mrp")]
    assert [url for url, _ in fetched] == [price_lookup.TARIFF, price_lookup.NPPA]


@pytest.mark.parametrize("bad_quote", [
    QUOTE.replace("2026-11-20", "2026-11-21"),
    QUOTE.replace("Parel", "ACTREC"),
    QUOTE.replace("Diagnostic service", "A different service"),
    QUOTE + "\nX15 Diagnostic service INR 100.00 per service",
])
def test_uncertain_quote_is_routed_to_fallback(client, monkeypatch, bad_quote):
    monkeypatch.setattr(price_lookup, "source_status", lambda *_: "live")
    case, _ = attach(client, new_case(client, sample=False), "invoice", BILL)
    case = with_quote(client, case, bad_quote)
    data = lookup(client, case).json()
    assert all(group["kind"] != "hospital_quote" for group in data["matches"])
    assert {row["kind"] for row in data["fallback"]} == {"hospital_quote", "medicine_mrp"}


def test_refuses_stale_revision_private_other_case_and_unconfirmed_source(client, monkeypatch):
    monkeypatch.setattr(price_lookup, "source_status", lambda *_: pytest.fail("Unconfirmed case reached lookup."))
    case, invoice_id = attach(client, new_case(client, sample=False), "invoice", BILL, confirm=False)
    assert lookup(client, case, headers=OTHER).status_code == 404
    assert lookup(client, case).status_code == 422
    operation(client, case, f"documents/{invoice_id}/confirm")
    assert lookup(client, case).status_code == 409


def test_source_failure_and_out_of_scope_items_offer_manual_fallback(client, monkeypatch):
    checks = []
    monkeypatch.setattr(price_lookup, "source_status", lambda url, _: checks.append(url) or "changed")
    case, _ = attach(client, new_case(client, sample=False), "invoice", BILL)
    result = price_lookup.lookup_prices(case, checked_on=date(2026, 12, 1))
    assert not result.matches and result.source_unavailable
    assert len(result.fallback) == 4 and len(checks) == 2
    checks.clear()
    wrong = BILL.replace("Billing category: B", "Billing category: B\nBilling category: A").replace(
        "Paracetamol 500 mg tablet per tablet", "Paracetamol 650 mg tablets per pack")
    case, _ = attach(client, new_case(client, sample=False), "invoice", wrong)
    result = price_lookup.lookup_prices(case, checked_on=date(2026, 12, 1))
    assert not result.matches and not result.source_unavailable and not checks


def test_unreachable_tariff_can_use_snapshot_only_in_its_verified_dates(client, monkeypatch):
    monkeypatch.setattr(price_lookup, "source_status", lambda url, _: "unreachable" if url == price_lookup.TARIFF else "live")
    text = BILL + "\nCHARGE|later|Grade I surgery|O161|2026-12-02|1|15000|15000"
    case, _ = attach(client, new_case(client, sample=False), "invoice", text)
    result = price_lookup.lookup_prices(case, checked_on=date(2026, 12, 2))
    snapshot = next(match for match in result.matches if match.kind == "tariff_snapshot")
    assert "verified on 1 December 2026" in snapshot.result.note
    assert len(snapshot.result.findings) == 1
    assert snapshot.result.findings[0].reference_paise == 1_200_000
    assert len([row for row in result.fallback if row.kind == "hospital_quote"]) == 2
    assert result.source_unavailable


def test_matches_gazette_word_order_and_preserves_exact_dose_and_unit(client, monkeypatch):
    monkeypatch.setattr(price_lookup, "source_status", lambda *_: "live")
    lines = [
        "Atorvastatin tablet 20mg (per tablet)",
        "Atorvastatin 40 mg tablets per tablet",
        "Atorvastatin tablet 20 mg per capsule",
        "Atorvastatin 20 mg tablet per pack",
        "Atorvastatin 20 mg tablet (per tablet",
        "Atorvastatin 30 mg tablet per tablet",
        "Atorvastatin XR tablet 20 mg per tablet",
    ]
    bill = "\n".join(f"CHARGE|r{i}|{name}|RX{i}|2026-11-20|2|30|60" for i, name in enumerate(lines))
    case, _ = attach(client, new_case(client, sample=False), "invoice", bill)
    result = price_lookup.lookup_prices(case, checked_on=date(2026, 12, 1))
    medicines, = result.matches
    assert medicines.kind == "medicine_reference"
    assert [item.reference_paise for item in medicines.result.findings] == [2572, 3954]
    assert all(item.source_url.endswith("#page=33") for item in medicines.result.findings)
    assert [row.kind for row in result.fallback] == ["medicine_mrp"] * 5


def test_price_lookup_normalises_only_explicit_medicine_pack_counts(client, monkeypatch):
    monkeypatch.setattr(price_lookup, "source_status", lambda *_: "live")
    lines = [
        "Atorvastatin 20 mg tablet per strip of 10 tablets",
        "Atorvastatin 20 mg tablet per pack of 15",
        "Atorvastatin 20 mg tablet per pack",
        "Atorvastatin 20 mg tablet per pack of 10 capsules",
        "Atorvastatin XR 20 mg tablet per pack of 10 tablets",
    ]
    bill = "\n".join(f"CHARGE|p{i}|{name}|RX{i}|2026-11-20|2|200|400" for i, name in enumerate(lines))
    case, _ = attach(client, new_case(client, sample=False), "invoice", bill)
    result = price_lookup.lookup_prices(case, checked_on=date(2026, 12, 1))
    medicines, = result.matches
    assert [item.reference_paise for item in medicines.result.findings] == [25720, 38580]
    assert "2 billed packs of 10 each" in medicines.result.findings[0].detail
    assert [row.row_id for row in result.fallback] == ["p2", "p3", "p4"]
