"""Narrow, source-backed review of patient-confirmed records. Money is in paise."""

import re
from datetime import date, timedelta
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from .documents import excerpt, paise

TARIFF_FROM = date(2026, 11, 1)
TARIFF_VERIFIED_THROUGH = date(2026, 12, 1)
TARIFF = "https://tmc.gov.in/assets/PDF/SoC.pdf"
MEDICINE_SOURCE = "https://nppa.gov.in/en/pharma_sahi_daam"
BOOKLET = "https://tmc.gov.in/event/upload/12112025_5/TMH_Brochure_%20patient%20booklet.pdf"
POLICY_BASE = "https://www.newindia.co.in/assets/docs/know-more/health/new-india-mediclaim-policy/"
POLICIES = {
    "NIAHLIP25040V082425": POLICY_BASE + "Policy%20Clause%20New%20India%20mediclaim%20%20.pdf",
    "NIAHLIP25040V102425": POLICY_BASE + "PolicyClause_%20NewIndiaMediclaimPolicy.pdf",
}
CATEGORIES = ("NC", "C", "B", "A", "D", "FN")
QUOTE_CAMPUSES = frozenset({
    "nims", "osmania", "gandhi", "mnj", "niloufer",
    "kidwai", "bowring", "jayadeva", "kc-general", "esi-rajajinagar",
    "tata-parel", "kem", "jj", "gt", "st-george", "actrec",
    "rgggh", "stanley", "kilpauk", "omandurar", "kasturba",
    "aiims-rpc", "safdarjung", "ssk", "lok-nayak", "ddu",
})
QUOTE_AMOUNTS = re.compile(r"(?<![\w.,/+:\-])(?:\d{1,3}(?:,\d{2,3})+|\d{1,11})(?:\.\d{1,2})?(?![\w.,/+:\-])")
PAREL_RATES = {
    "A001": ("registration", (10, 100, 500, 500, 500, 750)),
    "A002": ("card reissue", (180, 180, 180, 180, 180, 180)),
    "A003": ("report", (5, 5, 5, 5, 5, 5)),
    "A100": ("bill copy", (30, 30, 30, 30, 30, 30)),
    "B001": ("day", (50, 420, 4200, 8200, 10000, 8200)),
    "B003": ("day", (90, 840, 4200, 7000, 8200, 7000)),
}
# Version 6 has separate fees for surgery, theatre use and anesthesia. Compare
# the exact service code and edition, never a treatment package or inferred grade.
# A dash in the published category is represented by None.
PAREL_PROCEDURES = {
    "N101": ("Anesthesia fees · Grade I", (None, None, 5605, 7010, 10955, 8760), 36),
    "N102": ("Anesthesia fees · Grade II", (None, None, 10355, 12950, 20230, 16190), 36),
    "N108": ("Anesthesia · laser or sub-major surgery", (None, None, 2390, 2990, 4670, 3730), 36),
    "N113": ("Anesthesia · scopies or minor surgeries", (None, None, 1200, 1500, 2340, 1870), 36),
    "N117": ("Lumbar puncture", (25, 215, 1080, 1355, 2110, 1690), 36),
    "O126": ("Minor theatre service without general anesthesia", (85, 840, 4200, 5255, 8220, 6575), 39),
    "O127": ("Minor theatre service with general anesthesia", (120, 1200, 6000, 7500, 11710, 9370), 39),
    "O151": ("Minor theatre surgery charge", (None, None, 2400, 3000, 4690, 3755), 39),
    "O161": ("Grade I surgery", (None, None, 12000, 15000, 23450, 18755), 39),
    "O162": ("Grade II surgery", (None, None, 24000, 30000, 46870, 37500), 39),
    "O163": ("Grade III surgery", (None, None, 42000, 52500, 82030, 65630), 39),
    "O164": ("Grade IV surgery", (None, None, 60000, 75000, 117190, 93755), 39),
    "O165": ("Grade V surgery", (None, None, 84000, 105000, 164075, 131255), 39),
    "O167": ("Grade VI surgery", (None, None, 108000, 135000, 210950, 168755), 39),
    "O179": ("Minor ophthalmic surgery", (None, None, 6000, 7500, 10800, 9000), 39),
    "O180": ("Major ophthalmic surgery", (None, None, 36000, 45000, 72000, 54000), 39),
    "O181": ("Type I robotic surgery two-arm setup", (90000, 90000, 90000, 90000, 90000, 90000), 39),
}
DocumentID = Annotated[str, Field(min_length=1, max_length=80)]
Category = Literal["NC", "C", "B", "A", "D", "FN"]


class ReviewInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revision: int = Field(strict=True, ge=1)


class TariffInput(ReviewInput):
    review: Literal["tariff"]
    invoice_id: DocumentID
    category: Category
    edition: Literal["tmh-parel-2026-11-01-v6"]
    confirmed_applicability: Literal[True]


class AidInput(ReviewInput):
    review: Literal["aid"]
    invoice_id: DocumentID
    hospital: Literal["tmh-parel"]
    category: Category | Literal["BP", "F"]


class InsuranceInput(ReviewInput):
    review: Literal["insurance"]
    invoice_id: DocumentID
    settlement_id: DocumentID
    policy_id: DocumentID
    uin: Literal["NIAHLIP25040V082425", "NIAHLIP25040V102425"]
    confirmed_applicability: Literal[True]


class MedicineInput(ReviewInput):
    review: Literal["medicine_mrp"]
    invoice_id: DocumentID
    row_id: DocumentID
    pack_mrp_paise: int = Field(strict=True, ge=1, le=100_000_000)
    pack_units: int = Field(strict=True, ge=1, le=10000)
    confirmed_applicability: Literal[True]


class HospitalQuoteInput(ReviewInput):
    review: Literal["hospital_quote"]
    campus: Annotated[str, Field(min_length=1, max_length=40)]
    invoice_id: DocumentID
    row_id: DocumentID
    quote_id: DocumentID
    quote_page: int = Field(strict=True, ge=1, le=20)
    quote_line: int = Field(strict=True, ge=1, le=20_000)
    quote_unit_paise: int = Field(strict=True, ge=1, le=100_000_000)
    confirmed_applicability: Literal[True]


PilotInput = Annotated[TariffInput | AidInput | InsuranceInput | MedicineInput | HospitalQuoteInput, Field(discriminator="review")]


class RecordLine(BaseModel):
    document_id: str
    page: int
    line: int
    quote: str


class ReferenceFinding(BaseModel):
    title: str
    detail: str
    source_url: str | None = None
    citation: str
    record: RecordLine | None = None
    reference_record: RecordLine | None = None
    billed_paise: int | None = None
    reference_paise: int | None = None
    difference_paise: int | None = None


class PilotReview(BaseModel):
    revision: int
    findings: list[ReferenceFinding]
    note: str


def confirmed_document(case, ident, kind):
    doc = next((d for d in case["documents"] if d["id"] == ident and d["kind"] == kind), None)
    if doc is None or not doc["confirmed"]:
        raise ValueError(f"Choose a confirmed {kind} document.")
    return doc


def record(doc, row):
    return RecordLine(document_id=doc["id"], page=row["page"], line=row["line"], quote=excerpt(doc, row))


def compare_parel_rates(invoice, category, verified_through=TARIFF_VERIFIED_THROUGH):
    findings = []
    for row in invoice["rows"]:
        code = row["code"].upper()
        if (
            row["type"] != "charge" or (code not in PAREL_RATES and code not in PAREL_PROCEDURES)
            or not row["service_date"]
            or row["units"] is None or row["unit_price"] is None or row["received"] is False
            or row["amount"] != row["units"] * row["unit_price"]
        ):
            continue
        start = date.fromisoformat(row["service_date"])
        procedure = PAREL_PROCEDURES.get(code)
        if procedure:
            name, amounts, page = procedure
            unit = "service"
        else:
            unit, amounts = PAREL_RATES[code]
            name = "Published daily rate" if unit == "day" else "Published charge"
            page = 1
        units = row["units"]
        if not TARIFF_FROM <= start <= verified_through:
            continue
        if unit == "day" and units > (verified_through - start + timedelta(days=1)).days:
            continue
        if unit in ("registration", "card reissue", "service") and units != 1:
            continue
        unit_rate = amounts[CATEGORIES.index(category)]
        if unit_rate is None:
            continue
        expected = unit_rate * 100 * units
        delta = row["amount"] - expected
        findings.append(ReferenceFinding(
            title=f"{code} · {name}",
            detail=f"Category {category} · ₹{unit_rate:,} per {unit} × {units}. "
                   "Ask billing to explain any difference before requesting an adjustment.",
            source_url=f"{TARIFF}#page={page}", citation=f"Tata Memorial Centre, Parel · 2024–27 v6 · p. {page} · {code} · {category}",
            record=record(invoice, row), billed_paise=row["amount"], reference_paise=expected,
            difference_paise=delta,
        ))
    return findings


def priced_charge(invoice, row_id):
    row = next((item for item in invoice["rows"] if item["id"] == row_id and item["type"] == "charge"), None)
    if (row is None or row["received"] is False or not row["units"] or row["unit_price"] is None
            or row["units"] * row["unit_price"] != row["amount"]):
        raise ValueError("Choose one confirmed charge with matching quantity, unit price, and line total.")
    return row


def compare_medicine_mrp(invoice, data: MedicineInput):
    row = priced_charge(invoice, data.row_id)
    # Round the prorated reference up to avoid raising a difference due to
    # rounding a fractional paise. The input is the user's own printed pack.
    units = row["units"]
    expected = (data.pack_mrp_paise * units + data.pack_units - 1) // data.pack_units
    return [ReferenceFinding(
        title="Printed medicine MRP comparison",
        detail=f"Compared {units} billed units with the price you confirmed for a pack of {data.pack_units}. "
               "Ask the pharmacy to explain any difference for the same product and pack.",
        source_url=MEDICINE_SOURCE,
        citation="Patient-confirmed pack label · NPPA Pharma Sahi Daam for official price lookup",
        record=record(invoice, row), billed_paise=row["amount"],
        reference_paise=expected, difference_paise=row["amount"] - expected,
    )]


def compare_hospital_quote(case, invoice, data: HospitalQuoteInput):
    if data.campus not in QUOTE_CAMPUSES:
        raise ValueError("Choose a treatment campus from the hospital directory.")
    row = priced_charge(invoice, data.row_id)
    quote = confirmed_document(case, data.quote_id, "service_record")
    pages = quote["pages"]
    lines = pages[data.quote_page - 1].splitlines() if data.quote_page <= len(pages) else []
    if data.quote_line > len(lines):
        raise ValueError("Choose a page and line that are visible in the confirmed quote.")
    point = {"page": data.quote_page, "line": data.quote_line}
    source = excerpt(quote, point)
    amounts = re.sub(r"(?i)\b(?:INR|Rs\.?)\s*(?=\d)|₹", " ", source)
    if not any(paise(value) == data.quote_unit_paise for value in QUOTE_AMOUNTS.findall(amounts)):
        raise ValueError("The entered price was not found on that quote line. Check the source before comparing.")
    expected = row["units"] * data.quote_unit_paise
    return [ReferenceFinding(
        title="Hospital quote comparison",
        detail=f"Compared {row['units']} billed units at the unit price selected on the written quote. "
               "Ask the billing office to explain any difference for the same service and inclusions.",
        citation="Hospital quote supplied and matched by you",
        record=record(invoice, row), reference_record=record(quote, point),
        billed_paise=row["amount"], reference_paise=expected, difference_paise=row["amount"] - expected,
    )]


def insurance_guidance(settlement, uin):
    return [
        ReferenceFinding(
            title="Ask how the room-related deduction was calculated",
            detail="Clause 3.2 limits proportionate deductions to qualifying associated medical expenses. "
                   "Ask which lines had differential room-category billing and whether excluded diagnostics, "
                   "devices, pharmacy or consumables were included in the calculation.",
            source_url=POLICIES[uin], citation=f"New India Mediclaim · {uin} · clause 3.2",
            record=record(settlement, row),
        )
        for row in settlement["rows"]
        if row["type"] == "deduction"
        and re.search(r"\b(?:proportionate|proportional|room\s+rent)\b", row["description"], re.IGNORECASE)
    ]


def review_case(case, data: PilotInput):
    invoice = confirmed_document(case, data.invoice_id, "invoice")
    if isinstance(data, TariffInput):
        findings = compare_parel_rates(invoice, data.category)
        note = "Ask billing about any difference between the confirmed charge and the published rate."
        if not findings:
            note = ("No confirmed line matched the supported Parel codes and service dates. "
                    "Check the code, date, quantity and unit rate on the original bill.")
    elif isinstance(data, MedicineInput):
        findings = compare_medicine_mrp(invoice, data)
        note = ("This compares the confirmed charge with the printed pack price you entered. "
                "It does not determine reimbursement or the amount owed.")
    elif isinstance(data, HospitalQuoteInput):
        findings = compare_hospital_quote(case, invoice, data)
        note = "The comparison is based on the quote you confirmed for this campus, service and billing category."
    elif isinstance(data, AidInput):
        guidance = {
            "NC": "Ask the hospital whether the NC category was applied to this bill.",
            "C": "If subsidised charges are still unaffordable, ask Medical Social Work about an NC means assessment.",
            "BP": "Ask the hospital scheme desk which treatment is covered and how the scheme appears on the bill.",
        }
        findings = [ReferenceFinding(
            title="Ask about hospital financial assistance",
            detail=guidance.get(data.category, "Ask Medical Social Work which support options apply to your category."),
            source_url=BOOKLET, citation="Tata Memorial Hospital patient booklet · section 14.2",
        )]
        note = "The hospital determines the category after reviewing the patient's circumstances."
    else:
        policy = confirmed_document(case, data.policy_id, "policy")
        if not any(re.search(rf"\b{data.uin}\b", page, re.IGNORECASE) for page in policy["pages"]):
            raise ValueError("The confirmed policy must show the supported UIN.")
        settlement = confirmed_document(case, data.settlement_id, "settlement")
        findings = insurance_guidance(settlement, data.uin)
        note = ("This review identifies questions for the insurer. Check the issued schedule and endorsements "
                "before interpreting the policy. If no questions appear, check how the insurer described each deduction.")
    return PilotReview(revision=case["revision"], findings=findings, note=note)
