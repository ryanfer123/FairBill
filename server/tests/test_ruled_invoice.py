from pathlib import Path
import shutil

import pymupdf
import pytest
import numpy as np

from fairbill import documents, ruled_invoice
from test_v1_workflow import client, new_case


@pytest.mark.parametrize("reads, expected", [
    (["", "| = 800.00", "₹800.00"], "800.00"),
    (["| = 800.00", "₹8,800.00", "₹800.00"], None),
    (["$800.00", "€800.00", "₹800.00"], None),
])
def test_payment_footer_requires_matching_independent_reads(monkeypatch, reads, expected):
    results = iter(reads)
    monkeypatch.setattr(ruled_invoice, "read_strip", lambda *args, **kwargs: next(results))
    page = np.full((150, 150), 255, dtype=np.uint8)
    result = ruled_invoice.read_payment_cell(page, [0, 25, 50], [30, 70, 140, 105], 1, 1)
    assert result == expected


def fictional_photo(currency, total, *, merged_subtotal=False):
    columns = [35, 78, 335, 379, 461, 561]
    top, gap = 110, 30
    cells = (
        ("S.No", "Description of Charges", "Qty", f"Rate ({currency})", f"Amount ({currency})"),
        ("1", "Room charges", "1", "@ 140", "700.00"),
        ("2", "Fictional lab panel", "2", "150.00", "300.00"),
        ("3", "Fictional procedure", "1", "", "0.00"),
    )
    bottom = top + gap * len(cells)
    font = Path(__file__).parent.parent / "fairbill" / "fonts" / "FairBillUISans-Semibold.ttf"
    with pymupdf.open() as doc:
        page = doc.new_page(width=590, height=420)
        page.insert_font(fontname="BillFont", fontfile=str(font))
        page.insert_text((35, 77), "Fictional test hospital bill", fontsize=18, fontname="BillFont")
        for x in columns:
            page.draw_line((x, top), (x, bottom), width=1)
        for r in range(len(cells) + 1):
            y = top + gap * r
            page.draw_line((columns[0], y), (columns[-1], y), width=1)
        for row, fields in enumerate(cells):
            for x, field in zip(columns, fields):
                page.insert_text((x + 7, top + gap * row + 21), field, fontsize=12, fontname="BillFont")
        footer = bottom
        if merged_subtotal:
            footer += 30
            page.draw_line((columns[0], footer), (columns[-1], footer), width=1)
            for x in (columns[0], columns[-2], columns[-1]):
                page.draw_line((x, bottom), (x, footer), width=1)
            page.insert_text((377, bottom + 21), "Subtotal", fontsize=12, fontname="BillFont")
            page.insert_text((484, bottom + 21), total, fontsize=12, fontname="BillFont")
        page.insert_text((377, footer + 22), "Gross Total", fontsize=12, fontname="BillFont")
        page.insert_text((484, footer + 22), f"{currency} {total}", fontsize=12, fontname="BillFont")
        page.insert_text((377, footer + 51), "Net Payable", fontsize=12, fontname="BillFont")
        page.insert_text((484, footer + 51), f"{currency} 700.00", fontsize=12, fontname="BillFont")
        return page.get_pixmap().tobytes("jpeg"), top, bottom


@pytest.mark.skipif(not shutil.which("tesseract"), reason="Tesseract is needed for ruled table OCR")
@pytest.mark.parametrize("device", [None, "S.No Description of Charges Qty Rate (?) Amount (?)"])
def test_photo_rereads_cell_geometry_and_preserves_printed_amounts(client, monkeypatch, device):
    image, top, bottom = fictional_photo("INR", "1,000.00")
    # The ordinary read locates the table but OCR confuses dividers and the rupee sign.
    monkeypatch.setattr(documents, "extract_image_lines", lambda _: [
        dict(raw_text="S.No | Description of Charges | ty | Rate (@) | Amount (?)", bbox=[35, top + 2, 561, top + 26], confidence=48, source="ocr"),
        dict(raw_text="1 | Room charges | 1 @140 | 700.00", bbox=[35, top + 34, 561, top + 56], confidence=47, source="ocr"),
        dict(raw_text="Gross Total | % 1,000.00", bbox=[375, bottom + 8, 560, bottom + 25], confidence=60, source="ocr"),
        dict(raw_text="Net Payable 700.00", bbox=[375, bottom + 39, 560, bottom + 54], confidence=60, source="ocr"),
    ])
    case = new_case(client, sample=False)
    fields = {"kind": "invoice", "revision": case["revision"]}
    if device:
        fields["device_ocr_text"] = device
    response = client.post(f"/v1/cases/{case['id']}/documents/file", data=fields,
                           files={"file": ("fictional.jpg", image, "image/jpeg")})
    assert response.status_code == 200, response.text
    result, = response.json()["documents"]
    rows = [row for row in result["rows"] if row["type"] in {"charge", "invoice_total"}]
    assert not result["confirmed"]
    assert [(r["units"], r["unit_price"], r["amount"]) for r in rows[:-1]] == [
        (1, 14000, 70000), (2, 15000, 30000), (1, None, 0),
    ]
    assert (rows[-1]["type"], rows[-1]["amount"]) == ("invoice_total", 100000)
    assert "Read the table by column" in result["notes"][0]
    assert all(r["bbox"] for r in result["extracted_lines"])


@pytest.mark.skipif(not shutil.which("tesseract"), reason="Tesseract is needed for ruled table OCR")
@pytest.mark.parametrize("currency,total", [("USD", "1,000.00"), ("INR", "9,000.00")])
def test_photo_retry_rejects_foreign_currency_or_an_unreconciled_read(monkeypatch, currency, total):
    image, top, bottom = fictional_photo(currency, total)
    monkeypatch.setattr(documents, "extract_image_lines", lambda _: [
        dict(raw_text="S.No | Description of Charges | ty | Rate (?) | Amount (?)", bbox=[35, top + 2, 561, top + 26], confidence=48, source="ocr"),
        dict(raw_text="1 | Room charges | 1 @140 | 700.00", bbox=[35, top + 34, 561, top + 56], confidence=47, source="ocr"),
        dict(raw_text=f"Gross Total {currency} {total}", bbox=[375, bottom + 8, 560, bottom + 25], confidence=60, source="ocr"),
    ])
    result = documents.make_document("photo", "invoice", image, versioned=True)
    assert not result["rows"]


@pytest.mark.skipif(not shutil.which("tesseract"), reason="Tesseract is needed for ruled table OCR")
@pytest.mark.parametrize("currency,header_mark", [("₹", "?"), ("₹", "€"), ("$", "?"), ("€", "?")])
def test_ruled_photo_with_a_merged_subtotal_and_ambiguous_footer(monkeypatch, currency, header_mark):
    image, top, bottom = fictional_photo(currency, "1,000.00", merged_subtotal=True)
    # OCR omitted the subtotal line and read the Rupee mark as noise on the gross row and a Euro on another row.
    monkeypatch.setattr(documents, "extract_image_lines", lambda _: [
        dict(raw_text=f"S.No | Description of Charges | ty | Rate (?) | Amount ({header_mark})", bbox=[35, top + 2, 561, top + 26], confidence=48, source="ocr"),
        dict(raw_text="1 | Room charges | 1 @140 | 700.00", bbox=[35, top + 34, 561, top + 56], confidence=47, source="ocr"),
        dict(raw_text="Gross Total = 1,000.00", bbox=[375, bottom + 42, 560, bottom + 59], confidence=55, source="ocr"),
        dict(raw_text="Net Payable € 700.00", bbox=[375, bottom + 69, 560, bottom + 85], confidence=55, source="ocr"),
    ])
    result = documents.make_document("photo", "invoice", image, versioned=True)
    assert not result["confirmed"]
    if currency == "₹":
        assert [(r["type"], r["amount"]) for r in result["rows"] if r["type"] in {"charge", "invoice_total"}] == [
            ("charge", 70000), ("charge", 30000), ("charge", 0), ("invoice_total", 100000),
        ]
        assert result["rows"][2]["unit_price"] is None
    else:
        assert not result["rows"]
