"""Invented records based on published sources. No patient data."""

import pytest

from test_v1_workflow import AUTH, OTHER, client, new_case, operation


def attach(client, case, kind, text, confirm=True):
    case = operation(client, case, "documents/text", kind=kind, text=text)
    doc = case["documents"][-1]
    if confirm:
        case = operation(client, case, f"documents/{doc['id']}/confirm")
    return case, doc["id"]


def pilot(client, case, **payload):
    return client.post(f"/v1/cases/{case['id']}/india-review", json={"revision": case["revision"], **payload})


def tariff(invoice, **extra):
    return {"review": "tariff", "invoice_id": invoice, "edition": "tmh-parel-2026-11-01-v6",
            "confirmed_applicability": True, "category": "C", **extra}


def test_published_prices_are_revision_scoped_and_excluded_from_savings(client):
    text = "\n".join([
        "CHARGE|room|Room bed per day|B001|2026-11-20|2|500|1000",
        "CHARGE|icu|ICU per day|B003|2026-11-22|1|840|840",
        "CHARGE|prior|Room bed per day|B001|2026-10-30|1|500|500",
        "CHARGE|outside|Room bed per day|B001|2026-12-01|2|500|1000",
        "CHARGE|bad-math|Room bed per day|B001|2026-11-22|2|300|850",
        "CHARGE|unknown|Other service|X1|2026-11-22|1|500|500",
        "TOTAL|total|Total billed|4690",
    ])
    case, invoice = attach(client, new_case(client, sample=False), "invoice", text)
    result = pilot(client, case, **tariff(invoice))
    assert result.status_code == 200, result.text
    found = result.json()["findings"]
    assert [(f["billed_paise"], f["reference_paise"], f["difference_paise"]) for f in found] == [
        (100000, 84000, 16000), (84000, 84000, 0),
    ]
    assert found[0]["record"]["line"] == 1 and found[0]["record"]["quote"] == text.splitlines()[0]
    assert found[0]["source_url"].startswith("https://tmc.gov.in/")
    assert pilot(client, case, **tariff(invoice, confirmed_applicability=False)).status_code == 422
    assert pilot(client, case, **tariff(invoice, edition="other")).status_code == 422
    path = f"/v1/cases/{case['id']}"
    assert client.get(path, headers=AUTH).json() == case
    payload = {"revision": case["revision"], **tariff(invoice)}
    assert client.post(path + "/india-review", json=payload, headers=OTHER).status_code == 404
    case = operation(client, case, "investigate")
    assert client.post(path + "/india-review", json=payload).status_code == 409
    assert not any("Published daily rate" in finding["title"] for finding in case["findings"])


def test_assistance_requires_confirmed_invoice_and_handles_hospital_categories(client):
    case, invoice = attach(client, new_case(client, sample=False), "invoice", "TOTAL|total|Total billed|500", confirm=False)
    aid = {"review": "aid", "invoice_id": invoice, "hospital": "tmh-parel", "category": "C"}
    assert pilot(client, case, **aid).status_code == 422
    case = operation(client, case, f"documents/{invoice}/confirm")
    for category, phrase in (("C", "means assessment"), ("NC", "NC category was applied"), ("BP", "scheme desk")):
        response = pilot(client, case, **{**aid, "category": category})
        assert response.status_code == 200
        finding, = response.json()["findings"]
        assert phrase in finding["detail"]
        assert "section 14.2" in finding["citation"]
        assert finding["difference_paise"] is None
    assert pilot(client, case, **{**aid, "hospital": "other"}).status_code == 422
    assert pilot(client, new_case(client), **aid).status_code == 422


@pytest.mark.parametrize("uin", ["NIAHLIP25040V082425", "NIAHLIP25040V102425"])
def test_insurance_requires_selected_policy_version_and_matching_documents(client, uin):
    case, invoice = attach(client, new_case(client, sample=False), "invoice", "TOTAL|a|Total|12300")
    case, policy = attach(client, case, "policy", f"UIN {uin}\nCLAUSE|a|Room category restrictions|3.2")
    case, settlement = attach(client, case, "settlement",
        "DEDUCTION|d|Proportionate deduction for room rent|400|3.2\nDEDUCTION|d2|Copayment|200|7")
    payload = dict(review="insurance", invoice_id=invoice, settlement_id=settlement, policy_id=policy,
                   uin=uin, confirmed_applicability=True)
    result = pilot(client, case, **payload)
    assert result.status_code == 200, result.text
    finding, = result.json()["findings"]
    assert uin in finding["citation"] and "3.2" in finding["citation"]
    assert finding["source_url"].startswith("https://www.newindia.co.in/")
    assert finding["record"]["document_id"] == settlement
    assert finding["reference_paise"] is None and finding["difference_paise"] is None
    other = "NIAHLIP25040V082425" if uin.endswith("102425") else "NIAHLIP25040V102425"
    assert pilot(client, case, **{**payload, "uin": other}).status_code == 422
    assert pilot(client, case, **{**payload, "settlement_id": policy}).status_code == 422
    assert pilot(client, case, **{**payload, "confirmed_applicability": False}).status_code == 422


def test_synthetic_itemised_pdf_requires_confirmation_before_comparison(client):
    import pymupdf

    case = new_case(client, sample=False)
    with pymupdf.open() as pdf:
        page = pdf.new_page()
        page.insert_text((72, 72), "Synthetic test invoice - Tata Memorial Hospital, Parel")
        page.insert_text((72, 96), "Category C  |  Service date 20/11/2026")
        page.insert_text((72, 126), "Code      Description                 Days    Rate INR    Amount INR")
        page.insert_text((72, 148), "B001      Room / bed tariff              2        500.00       1,000.00")
        upload = client.post(f"/v1/cases/{case['id']}/documents/file",
            data={"kind": "invoice", "revision": case["revision"]},
            files={"file": ("synthetic-invoice.pdf", pdf.tobytes(), "application/pdf")})
    assert upload.status_code == 200, upload.text
    case = upload.json()
    doc = case["documents"][-1]
    assert not doc["rows"] and not doc["confirmed"]
    assert pilot(client, case, **tariff(doc["id"])).status_code == 422
    number, source = next((i, line) for i, line in enumerate(doc["pages"][0].splitlines(), 1) if "B001" in line)
    case = operation(client, case, f"documents/{doc['id']}/confirm", rows=[{
        "id": "room", "type": "charge", "page": 1, "line": number, "description": "Room / bed tariff",
        "code": "B001", "service_date": "2026-11-20", "units": 2, "unit_price": 50000, "amount": 100000,
    }])
    response = pilot(client, case, **tariff(doc["id"]))
    assert response.status_code == 200, response.text
    finding, = response.json()["findings"]
    assert finding["record"]["quote"] == source.strip()
    assert finding["difference_paise"] == 16000


def test_parel_registration_and_printing_use_their_own_units(client):
    text = "\n".join((
        "CHARGE|reg|Registration|A001|2026-11-30|1|130|130",
        "CHARGE|reports|Report printing|A003|2026-11-30|3|8|24",
        "CHARGE|copies|Bill copies|A100|2026-11-29|2|30|60",
        "CHARGE|reissue|Card reissue|A002|2026-11-29|1|200|200",
        "CHARGE|multi-reg|Unclear registrations|A001|2026-11-29|2|100|200",
        "CHARGE|multi-reissue|Unclear reissues|A002|2026-11-29|2|180|360",
        "CHARGE|net|Net ICU charge|B003|2026-11-28|1||800",
        "CHARGE|beyond|Report printing|A003|2026-12-02|1|10|10",
    ))
    case, invoice = attach(client, new_case(client, sample=False), "invoice", text)
    response = pilot(client, case, **tariff(invoice))
    assert response.status_code == 200
    matches = response.json()["findings"]
    assert [item["reference_paise"] for item in matches] == [10000, 1500, 6000, 18000]
    assert [item["difference_paise"] for item in matches] == [3000, 900, 0, 2000]
    assert all(item["source_url"].endswith("#page=1") for item in matches)
    assert [item["record"]["quote"] for item in matches] == text.splitlines()[:4]


def test_surgery_and_procedure_comparison_uses_published_page_and_category(client):
    text = "\n".join((
        "CHARGE|surgery|Grade I surgery|O161|2026-12-01|1|15000|15000",
        "CHARGE|procedure|Lumbar puncture|N117|2026-12-01|1|1200|1200",
        "CHARGE|package|Unverified multi-service package|O161|2026-12-01|2|15000|30000",
        "CHARGE|future|Grade I surgery|O161|2026-12-02|1|15000|15000",
    ))
    case, invoice = attach(client, new_case(client, sample=False), "invoice", text)
    response = pilot(client, case, **tariff(invoice, category="B"))
    assert response.status_code == 200, response.text
    surgery, procedure = response.json()["findings"]
    assert surgery["difference_paise"] == 300_000
    assert surgery["source_url"].endswith("#page=39")
    assert procedure["difference_paise"] == 12_000
    assert procedure["source_url"].endswith("#page=36")
    assert [finding["record"]["line"] for finding in (surgery, procedure)] == [1, 2]
    response = pilot(client, case, **tariff(invoice, category="C"))
    assert [f["record"]["line"] for f in response.json()["findings"]] == [2]


def test_medicine_pack_comparison_checks_only_user_matched_confirmed_line(client):
    text = "CHARGE|tab|Fictional medicine 500 mg tablets|MED01|2026-11-30|3|20|60\nTOTAL|total|Total billed|60"
    case, invoice = attach(client, new_case(client, sample=False), "invoice", text, confirm=False)
    charge, total = case["documents"][-1]["rows"]
    payload = dict(review="medicine_mrp", invoice_id=invoice, row_id=charge["id"],
                   pack_mrp_paise=10001, pack_units=10, confirmed_applicability=True)
    assert pilot(client, case, **payload).status_code == 422
    case = operation(client, case, f"documents/{invoice}/confirm")
    result = pilot(client, case, **payload)
    assert result.status_code == 200, result.text
    finding, = result.json()["findings"]
    assert (finding["billed_paise"], finding["reference_paise"], finding["difference_paise"]) == (6000, 3001, 2999)
    assert finding["record"]["quote"] == text.splitlines()[0]
    assert "Patient-confirmed pack label" in finding["citation"]
    assert finding["source_url"].startswith("https://nppa.gov.in/")
    for wrong in ({"row_id": total["id"]}, {"confirmed_applicability": False}, {"pack_units": 0},
                  {"pack_mrp_paise": "10001"}):
        assert pilot(client, case, **{**payload, **wrong}).status_code == 422
    response = client.post(f"/v1/cases/{case['id']}/india-review", json={**payload, "revision": case["revision"]}, headers=OTHER)
    assert response.status_code == 404


def test_missing_itemisation_requests_charge_breakdown_without_a_savings_claim(client):
    case, _ = attach(client, new_case(client, sample=False), "invoice", "TOTAL|total|Total billed|15000")
    case = operation(client, case, "investigate")
    item, = case["findings"]
    assert item["check"] == "missing_itemisation"
    assert item["amount"] is None and not item["adjustment"]
    assert item["evidence"][0]["quote"] == "TOTAL|total|Total billed|15000"


def test_written_quotes_work_at_all_directory_campuses_without_reusing_a_tariff(client):
    from fairbill.india_pilot import QUOTE_CAMPUSES

    billed = "CHARGE|procedure|Fictional procedure|PROC1|2026-12-01|2|1500|3000"
    case, invoice = attach(client, new_case(client, sample=False), "invoice", billed)
    charge, = case["documents"][-1]["rows"]
    quote_line = "PROC1 Fictional procedure — Rs.1,100.50 per service"
    case, quote = attach(client, case, "service_record", "Fictional hospital estimate\n" + quote_line, confirm=False)
    assert case["documents"][-1]["rows"] == []
    payload = dict(review="hospital_quote", campus="actrec", invoice_id=invoice, row_id=charge["id"], quote_id=quote,
                   quote_page=1, quote_line=2, quote_unit_paise=110050, confirmed_applicability=True)
    assert pilot(client, case, **payload).status_code == 422
    assert client.post(f"/v1/cases/{case['id']}/documents/{quote}/confirm",
        json={"revision": case["revision"], "rows": []}).status_code == 422
    assert client.post(f"/v1/cases/{case['id']}/documents/{invoice}/confirm",
        json={"revision": case["revision"], "rows": [], "confirm_quote_text": True}).status_code == 422
    case = operation(client, case, f"documents/{quote}/confirm", rows=[], confirm_quote_text=True)
    assert len(QUOTE_CAMPUSES) == 26
    for campus in sorted(QUOTE_CAMPUSES):
        response = pilot(client, case, **{**payload, "campus": campus})
        assert response.status_code == 200, (campus, response.text)
        result, = response.json()["findings"]
        assert (result["billed_paise"], result["reference_paise"], result["difference_paise"]) == (300000, 220100, 79900)
        assert result["source_url"] is None
        assert result["record"]["quote"] == billed
        assert result["reference_record"] == {"document_id": quote, "page": 1, "line": 2, "quote": quote_line}
    for changes in [{"campus": "unlisted"}, {"quote_line": 1}, {"quote_page": 2},
                    {"quote_unit_paise": 77000}, {"confirmed_applicability": False}, {"quote_id": invoice}]:
        assert pilot(client, case, **{**payload, **changes}).status_code == 422
    assert not operation(client, case, "investigate")["findings"]
