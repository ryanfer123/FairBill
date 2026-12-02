"""Resolve confirmed charges against pinned public prices and confirmed quotes."""

import re
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from hashlib import sha256
from time import monotonic, time
from typing import Literal

import httpx
from pydantic import BaseModel

from .documents import paise
from .india_pilot import (
    TARIFF, TARIFF_VERIFIED_THROUGH, HospitalQuoteInput,
    PilotReview, ReferenceFinding, ReviewInput, compare_hospital_quote,
    compare_parel_rates, record,
)

INDIA = timezone(timedelta(hours=5, minutes=30))
PAREL_HASH = "83028899fe6d37df98ea0931375671d680a2d1309c9801ce5d7f9008098a84ad"
NPPA = "https://nppa.gov.in/storage/uploads/tender/0fd8be342c35d5a46a13b281cadc5e4f.pdf"
NPPA_HASH = "8c974127f5518cf2a31eb1a7ea69fefa4fbb161ea3a58823e9a5d2587bf7897c"
NPPA_FROM = date(2026, 4, 1)
NPPA_VERIFIED_THROUGH = date(2026, 12, 1)
# S.O. 1575(E), selected plain single-ingredient formulations. Paise and PDF page.
MEDICINES = {
    ("amlodipine", "5", "tablet"): (256, 32),
    ("atorvastatin", "10", "tablet"): (509, 33),
    ("atorvastatin", "20", "tablet"): (1286, 33),
    ("atorvastatin", "40", "tablet"): (1977, 33),
    ("atorvastatin", "80", "tablet"): (4156, 33),
    ("cetirizine", "10", "tablet"): (192, 35),
    ("metformin", "500", "tablet"): (207, 43),
    ("omeprazole", "20", "capsule"): (294, 44),
    ("paracetamol", "500", "tablet"): (93, 45),
}
MEDICINE_NAMES = "|".join(sorted({re.escape(name) for name, _, _ in MEDICINES}))
MEDICINE_UNIT = re.compile(
    rf"(?P<name>{MEDICINE_NAMES})\s+(?:"
    r"(?P<strength>\d+)\s*mg\s+(?P<form>tablets?|capsules?)|"
    r"(?P<leading_form>tablets?|capsules?)\s+(?P<trailing_strength>\d+)\s*mg)"
    r"\s+(?:per\s+(?P<unit>tablet|capsule)|\(per\s+(?P<parenthesized_unit>tablet|capsule)\)|"
    r"per\s+(?:strip|pack)\s+of\s+(?P<pack_count>[1-9][0-9]{0,2})"
    r"(?:\s+(?P<pack_form>tablets?|capsules?))?)", re.I,
)
MEDICINE_HINT = re.compile(rf"\b(?:medicine|pharmacy|tablets?|capsules?|syrup|{MEDICINE_NAMES})\b", re.I)
PAREL_HEADER = re.compile(r"\btata memorial (?:hospital|cent(?:re|er))\s*[,–-]?\s+parel\b", re.I)
PAREL_CONFLICT = re.compile(r"\b(?:actrec|kharghar|navi mumbai)\b", re.I)
CATEGORY = re.compile(r"^\s*(?:(?:patient|billing)\s+)?category\s*[:=-]?\s*(NC|C|B|A|D|FN)\b", re.I | re.M)
QUOTE_DATE = re.compile(r"^\s*service date\s*[:=-]\s*(\d{4}-\d{2}-\d{2})\s*$", re.I | re.M)
QUOTE_LINE = re.compile(
    r"(?P<code>[A-Za-z0-9_-]{1,40})\s+(?P<description>[^₹\n]{1,120})\s+(?:INR|Rs\.?|₹)\s*"
    r"(?P<price>(?:\d{1,3}(?:,\d{2,3})+|\d{1,11})(?:\.\d{1,2})?)\s+per\s+(?:service|unit)\s*$", re.I,
)


class PriceLookupInput(ReviewInput):
    pass


class PriceMatch(BaseModel):
    kind: Literal["tariff", "tariff_snapshot", "medicine_reference", "hospital_quote"]
    result: PilotReview


class PriceFallback(BaseModel):
    invoice_id: str
    row_id: str
    kind: Literal["hospital_quote", "medicine_mrp"]


class PriceLookup(BaseModel):
    revision: int
    matches: list[PriceMatch]
    fallback: list[PriceFallback]
    source_unavailable: bool


class SourceUnavailable(Exception):
    pass


@lru_cache(maxsize=12)
def verify_source(url: str, expected: str, hour: int):
    # Fixed public PDF URLs, never derived from a patient's record.
    deadline = monotonic() + 5
    digest = sha256()
    size = 0
    with httpx.Client(timeout=3, follow_redirects=False, trust_env=False) as client:
        with client.stream("GET", url, headers={"Accept-Encoding": "identity"}) as response:
            response.raise_for_status()
            for chunk in response.iter_raw(32768):
                if size == 0 and not chunk.startswith(b"%PDF-"):
                    raise SourceUnavailable("No PDF returned.")
                size += len(chunk)
                if size > 2_000_000:
                    raise ValueError("Source exceeded its size limit.")
                if monotonic() > deadline:
                    raise SourceUnavailable("The download timed out.")
                digest.update(chunk)
    if not size:
        raise SourceUnavailable("No PDF returned.")
    if digest.hexdigest() != expected:
        raise ValueError("Source has changed.")


def source_status(url, expected):
    try:
        verify_source(url, expected, int(time()) // 3600)
        return "live"
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code in {403, 408, 429} or exc.response.status_code >= 500:
            return "unreachable"
        return "changed"
    except (httpx.TransportError, SourceUnavailable):
        return "unreachable"
    except (httpx.HTTPError, ValueError):
        return "changed"


def header(document):
    return "\n".join(document["pages"][0].splitlines()[:18])[:1600] if document["pages"] else ""


def parel(text):
    return bool(PAREL_HEADER.search(text) and not PAREL_CONFLICT.search(text))


def precise_charge(row):
    return (row["type"] == "charge" and row["received"] is not False and row["units"] and
            row["unit_price"] is not None and row["units"] * row["unit_price"] == row["amount"])


def name_words(value):
    return tuple(re.findall(r"[a-z0-9]+", value.lower()))


def medicine_key(description):
    match = MEDICINE_UNIT.fullmatch(description.strip())
    if not match:
        return None
    form = (match["form"] or match["leading_form"]).lower().removesuffix("s")
    unit = match["unit"] or match["parenthesized_unit"] or match["pack_form"]
    if unit and form != unit.lower().removesuffix("s"):
        return None
    return (match["name"].lower(), match["strength"] or match["trailing_strength"], form), int(match["pack_count"] or 1)


def medicine_reference(invoice, row, key, units_per_pack):
    name, strength, unit = key
    rate, page = MEDICINES[name, strength, unit]
    expected = rate * row["units"] * units_per_pack
    matching = f" The comparison uses {row['units']} billed packs of {units_per_pack} each." if units_per_pack > 1 else ""
    return ReferenceFinding(
        title=f"{name.capitalize()} {strength} mg {unit}",
        detail="NPPA's published formulation ceiling excludes applicable GST." + matching +
               " Check the printed pack price and any applicable tax before drawing a conclusion.",
        citation=f"NPPA · S.O. 1575(E) · effective 1 April 2026 · PDF p. {page}",
        source_url=f"{NPPA}#page={page}", record=record(invoice, row),
        billed_paise=row["amount"], reference_paise=expected, difference_paise=row["amount"] - expected,
    )


def confirmed_quotes(case):
    quotes = defaultdict(list)
    for quote in case["documents"]:
        if quote["kind"] != "service_record" or not quote["confirmed"]:
            continue
        text = header(quote)
        dates = QUOTE_DATE.findall(text)
        if (not parel(text) or not re.search(r"\b(?:quote|quotation|estimate)\b", text, re.I) or len(dates) != 1):
            continue
        for page, source in enumerate(quote["pages"], 1):
            for number, line in enumerate(source.splitlines(), 1):
                match = QUOTE_LINE.fullmatch(line.strip())
                if match:
                    amount = paise(match["price"])
                    if amount is not None and 0 < amount <= 100_000_000:
                        key = (dates[0], match["code"].upper(), name_words(match["description"]))
                        quotes[key].append((quote["id"], page, number, amount))
    return quotes


def from_confirmed_quote(case, invoice, row, quotes):
    candidates = quotes.get((row["service_date"], row["code"].upper(), name_words(row["description"])), [])
    if len(candidates) != 1:
        return None
    quote_id, page, line, amount = candidates[0]
    finding, = compare_hospital_quote(case, invoice, HospitalQuoteInput(
        review="hospital_quote", revision=case["revision"], campus="tata-parel",
        invoice_id=invoice["id"], row_id=row["id"], quote_id=quote_id,
        quote_page=page, quote_line=line, quote_unit_paise=amount, confirmed_applicability=True,
    ))
    return finding.model_copy(update={
        "detail": "The campus, service date, code and a single stated unit price matched a confirmed quote. "
                  "Check that the billed service and quote include the same items.",
        "citation": "Matched to a confirmed hospital quote",
    })


def lookup_prices(case, checked_on=None):
    today = checked_on or datetime.now(INDIA).date()
    groups = {"tariff": [], "tariff_snapshot": [], "medicine_reference": [], "hospital_quote": []}
    fallback = []
    unavailable = False
    tariff_status = medicine_status = None
    quotes = confirmed_quotes(case)
    for invoice in case["documents"]:
        if invoice["kind"] != "invoice" or not invoice["confirmed"]:
            continue
        bill_header = header(invoice)
        is_parel = parel(bill_header)
        categories = set(CATEGORY.findall(bill_header.upper()))
        tariff = {}
        tariff_group = "tariff"
        if is_parel and len(categories) == 1:
            # Find eligible rows before contacting an official source.
            category = next(iter(categories))
            potential = compare_parel_rates(invoice, category, today)
            if potential and tariff_status is None:
                tariff_status = source_status(TARIFF, PAREL_HASH)
            if potential and tariff_status == "live":
                tariff = {(item.record.page, item.record.line): item for item in potential}
            elif potential and tariff_status == "unreachable":
                checked = compare_parel_rates(invoice, category, min(today, TARIFF_VERIFIED_THROUGH))
                tariff = {(item.record.page, item.record.line): item for item in checked}
                tariff_group = "tariff_snapshot"
                unavailable = unavailable or len(checked) != len(potential)
            elif potential:
                unavailable = True

        locations = Counter((row["page"], row["line"]) for row in invoice["rows"] if row["type"] == "charge")
        for row in invoice["rows"]:
            if not precise_charge(row):
                continue
            found = tariff.get((row["page"], row["line"]))
            if found and locations[row["page"], row["line"]] == 1:
                groups[tariff_group].append(found)
                continue
            if MEDICINE_HINT.search(row["description"]):
                medicine = medicine_key(row["description"])
                if (medicine is not None and medicine[0] in MEDICINES and row["service_date"]
                        and NPPA_FROM <= date.fromisoformat(row["service_date"]) <= min(today, NPPA_VERIFIED_THROUGH)):
                    if medicine_status is None:
                        medicine_status = source_status(NPPA, NPPA_HASH)
                    if medicine_status == "live":
                        groups["medicine_reference"].append(medicine_reference(invoice, row, *medicine))
                        continue
                    unavailable = True
                fallback.append(PriceFallback(invoice_id=invoice["id"], row_id=row["id"], kind="medicine_mrp"))
                continue
            quote = from_confirmed_quote(case, invoice, row, quotes) if is_parel else None
            if quote:
                groups["hospital_quote"].append(quote)
            else:
                fallback.append(PriceFallback(invoice_id=invoice["id"], row_id=row["id"], kind="hospital_quote"))

    notes = {
        "tariff": "Matched the confirmed bill to the official hospital tariff.",
        "tariff_snapshot": "Using the published Parel tariff verified on 1 December 2026.",
        "medicine_reference": "Government ceiling before GST. A gap alone does not establish an overcharge.",
        "hospital_quote": "Matched a confirmed quote where the campus, service date and code agreed.",
    }
    return PriceLookup(
        revision=case["revision"],
        matches=[PriceMatch(kind=kind, result=PilotReview(revision=case["revision"], findings=items, note=notes[kind]))
                 for kind, items in groups.items() if items],
        fallback=fallback, source_unavailable=unavailable,
    )
