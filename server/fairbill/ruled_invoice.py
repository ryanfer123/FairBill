"""Retry reading simple ruled invoice tables with each column isolated."""
from functools import lru_cache
import math
import os
from pathlib import Path
import re
import subprocess
from xml.etree import ElementTree

import cv2
import numpy as np
import pymupdf

from .document_media import HOCR_BOX, enhanced_pixmap
from .documents import PAYMENT_LABEL as PAYABLE_LABEL, invoice_money

DESCRIPTION_HEADER = re.compile(r"\b(?:description(?: of charges)?|particulars)\b", re.I)
TOTAL_LABEL = re.compile(r"\s*((?:gross|grand|invoice|bill)\s+total)\b", re.I)
PAYMENT_LABEL = re.compile(r"\s*(?:(?:advance|deposit)\s+(?:paid|received)|(?:net|balance|amount)\s+(?:due|payable))\b", re.I)
TOTAL_WITH_CURRENCY = re.compile(r"(₹|INR\b|Rs\.?\s)\s*([0-9][0-9,]*\.[0-9]{2})\b", re.I)
TOTAL_DIGITS = re.compile(r"(?<![\d,.])[0-9][0-9,]*\.[0-9]{2}(?![\d,.])")
CURRENCY_DECLARATION = re.compile(r"\s*(?:invoice\s+)?currency\s*:\s*(.+)", re.I)
CELL = re.compile(r"\s*[|\[\]]*\s*(?:@\s*)?([0-9]{1,11}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)\s*[|\[\]]*\s*")
QUANTITY_CELL = re.compile(r"[0-9]{1,4}")
BLANK_RATE = {"", "-", "–", "—"}


def projections(ink, axis, minimum, radius):
    # Compensate for small residual slopes without mixing neighbouring cells.
    span, length = ink.shape if axis == 0 else ink.T.shape
    pixels = (ink if axis == 0 else ink.T) > 0
    columns = np.arange(length)
    locations = np.arange(span)[:, None]
    scores = np.zeros(span)
    slopes = np.zeros(span, dtype=int)
    for slope in range(-radius, radius + 1):
        offsets = np.rint(np.linspace(-slope, slope, length)).astype(int)
        positions = np.clip(locations + offsets, 0, span - 1)
        coverage = pixels[positions, columns].mean(axis=1)
        better = coverage > scores
        slopes[better] = slope
        scores[better] = coverage[better]
    candidates = np.flatnonzero(scores >= minimum)
    groups = np.split(candidates, np.flatnonzero(np.diff(candidates) > 3) + 1)
    peaks = [int(group[np.argmax(scores[group])]) for group in groups if group.size]
    return [(index, int(slopes[index])) for index in peaks]


def table_grid(gray, top, bottom):
    width = gray.shape[1]
    first = max(0, top - max(4, width // 65))
    last = min(gray.shape[0], bottom + max(2, width // 120))
    if not 55 <= last - first <= width:
        return None
    region = gray[first:last]
    ink = cv2.adaptiveThreshold(region, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 21, 9)
    peaks = projections(ink, 1, 0.48, min(8, max(3, (last - first) // 45)))
    vertical = [index for index, _ in peaks]
    if not 6 <= len(vertical) <= 11:
        return None
    # A serial, description, quantity, rate and amount table has one wide text column.
    candidates = [cols for i in range(len(vertical) - 5) if (cols := vertical[i:i + 6])
                  and cols[-1] - cols[0] >= width * 0.55
                  and (cols[2] - cols[1]) >= (cols[-1] - cols[0]) * 0.30
                  and max(cols[1] - cols[0], cols[3] - cols[2]) <= (cols[-1] - cols[0]) * 0.15
                  and min(np.diff(cols)) >= width * 0.025]
    if len(candidates) != 1:
        return None
    columns, = candidates
    horizontal = projections(ink[:, columns[0]:columns[-1]], 0, 0.57, min(9, max(3, width // 95)))
    rows = [first + y for y, _ in horizontal if top - width // 45 <= first + y <= bottom + width // 120]
    slopes = dict(peaks)

    def has_item_dividers(upper, lower):
        y = np.arange(upper + 2, lower - 2)
        if not y.size:
            return False
        position = (2 * y - first - last) / (last - first)
        return all(np.any(ink[y[:, None] - first, np.rint(column + position * slopes[column]).astype(int)[:, None]
                              + np.arange(-2, 3)] > 0, axis=1).mean() >= 0.55 for column in columns[1:3])

    # A subtotal band can have a full-width horizontal rule but merges the item cells.
    while len(rows) > 3 and not has_item_dividers(*rows[-2:]):
        rows.pop()
    if not 4 <= len(rows) <= 27:
        return None
    gaps = np.diff(rows)
    median = float(np.median(gaps))
    if min(gaps) < max(8, median * 0.55) or max(gaps) > median * 1.55:
        return None
    return columns, rows, slopes, first, last


def read_strip(image, language="eng", psm="6", format="hocr", timeout=6):
    success, png = cv2.imencode(".png", image)
    if not success:
        return ""
    try:
        result = subprocess.run(["tesseract", "stdin", "stdout", "-l", language, "--psm", psm, format],
                                input=png.tobytes(), capture_output=True, check=True, timeout=timeout,
                                env={**os.environ, "OMP_THREAD_LIMIT": "1"})
    except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
        return ""
    return result.stdout.decode("utf-8", errors="replace")


def grid_cell(gray, grid, column, row):
    columns, rows, slopes, first, last = grid
    top, bottom = rows[row + 1:row + 3]
    position = (top + bottom - first - last) / (last - first)
    left, right = [round(x + position * slopes[x]) for x in columns[column:column + 2]]
    margin = max(2, min(4, round((bottom - top) / 10))) if column == 1 else 4
    return gray[top + margin:bottom - margin, left + 3:right - 3]


def enlarge(crop, scale):
    image = cv2.resize(crop, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
    return cv2.copyMakeBorder(image, 12, 12, 12, 12, cv2.BORDER_CONSTANT, value=255)


def normalize_glyph(mask):
    x, y, width, height = cv2.boundingRect(mask)
    return cv2.resize(mask[y:y + height, x:x + width], (24, 32), interpolation=cv2.INTER_AREA) / 255


@lru_cache(maxsize=1)
def currency_templates():
    # Compare with foreign marks and digits so an unidentified character is not treated as a rupee.
    font = pymupdf.Font(fontfile=str(Path(__file__).parent / "fonts" / "FairBillUISans-Semibold.ttf"))
    templates = {}
    for char in "₹$€£¥R=0123456789":
        with pymupdf.open() as canvas:
            page = canvas.new_page(width=48, height=56)
            if char == "₹":
                page.insert_font(fontname="BillFont", fontbuffer=font.buffer)
            page.insert_text((8, 38), char, fontsize=34, fontname="BillFont" if char == "₹" else "helv")
            image = page.get_pixmap(colorspace=pymupdf.csGRAY)
            gray = np.frombuffer(image.samples, np.uint8).reshape(image.height, image.width)
            templates[char] = normalize_glyph(np.where(gray < 155, 255, 0).astype(np.uint8))
    return templates


def has_rupee_glyph(region):
    mask = cv2.threshold(region, 0, 255, cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU)[1]
    _, labels, stats, _ = cv2.connectedComponentsWithStats(mask)
    component = next((index for index in np.argsort(stats[:, cv2.CC_STAT_LEFT])
                      if index and (x := stats[index, cv2.CC_STAT_LEFT]) > 0
                      and (height := stats[index, cv2.CC_STAT_HEIGHT]) >= max(7, region.shape[0] * .38)
                      and .4 * height <= stats[index, cv2.CC_STAT_WIDTH] <= 1.2 * height
                      and x < region.shape[1] * .63), None)
    if component is None:
        return False
    sample = normalize_glyph(np.where(labels == component, 255, 0).astype(np.uint8))
    scores = {mark: np.mean((sample - reference) ** 2) for mark, reference in currency_templates().items()}
    rupee = scores.pop("₹")
    return rupee <= .24 and min(scores.values()) - rupee >= .075


def read_printed_total(gray, columns, box, x_scale, y_scale, symbol_conflict):
    x0, y0, x1, y1 = box
    top, bottom = round(y0 * y_scale), round(y1 * y_scale)
    left = max(columns[-2] + 7, round(x0 * x_scale))
    right = round(x1 * x_scale)
    region = gray[max(0, top - 3):bottom + 3, left:right + 9]
    if not region.size:
        return None
    if not symbol_conflict:
        enlarged = enlarge(region, 3)
        for language in ("eng+hin", "hin"):
            match = TOTAL_WITH_CURRENCY.search(read_strip(enlarged, language, "7", "txt"))
            if match:
                return match[2]
    # An OCR line can include the lower rule. Isolate the printed digits and require independent glyph evidence.
    tighter = gray[max(0, top - 1):bottom - max(2, (bottom - top) // 4), left:right]
    if not tighter.size or not has_rupee_glyph(tighter):
        return None
    totals = TOTAL_DIGITS.findall(read_strip(enlarge(tighter, 4), "eng+hin", "7", "txt", timeout=2))
    return totals[0] if len(totals) == 1 else None


def read_payment_cell(gray, columns, box, x_scale, y_scale):
    _, y0, x1, y1 = box
    top, bottom = round(y0 * y_scale), round(y1 * y_scale)
    right = round(x1 * x_scale) + 4
    previous = None
    # A third crop can recover a missed read, but any two valid readings that disagree require review.
    for padding, above, below in ((2, 1, 1), (12, 1, 1), (20, 2, 3)):
        crop = gray[max(0, top - above):bottom + below, columns[-2] + padding:right]
        if not crop.size:
            continue
        text = read_strip(enlarge(crop, 4), "eng+hin", "7", "txt", timeout=3).strip()
        match = re.fullmatch(r"[\s|\[\]%=₹]*(?:(?:INR|Rs\.?)\s*)?([0-9][0-9,]*\.[0-9]{2})[\s|\[\]]*", text, re.I)
        if not match:
            continue
        try:
            amount = invoice_money(match[1], True)
        except ValueError:
            continue
        if previous is not None:
            return match[1] if previous == amount else None
        previous = amount
    return None


def read_grid_columns(gray, grid, selected, scale):
    columns, rows, *_ = grid
    # Separate non-adjacent cells so OCR cannot join a quantity to a neighbouring amount.
    stride = max(np.diff(rows)) * scale + 22
    width = (max(columns[i + 1] - columns[i] for i in selected) + 20) * scale + 24
    count = len(rows) - 2
    height = stride * (len(selected) * count + 1)
    if height * width > 8_000_000:
        return None
    sheet = np.full((height, width), 255, dtype=np.uint8)
    for band, col in enumerate(selected):
        for index in range(count):
            crop = grid_cell(gray, grid, col, index)
            if not crop.size:
                return None
            slot = band * count + index
            crop = cv2.resize(crop, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
            y = slot * stride + 8
            sheet[y:y + crop.shape[0], 12:12 + crop.shape[1]] = crop
    markup = read_strip(sheet)
    if not markup:
        return None
    slots = [[] for _ in range(len(selected) * count)]
    try:
        root = ElementTree.fromstring(markup)
    except ElementTree.ParseError:
        return None
    for word in root.iter():
        if word.get("class") != "ocrx_word" or not (box := HOCR_BOX.search(word.get("title", ""))):
            continue
        left, top, _, bottom = map(int, box.groups())
        slot = (top + bottom) // (2 * stride)
        if slot < len(slots):
            slots[slot].append((left, "".join(word.itertext()).strip()))
    return [[" ".join(value for _, value in sorted(slots[col * count + row])) for col in range(len(selected))]
            for row in range(count)]


def cells_from_grid(gray, *grid):
    gap = max(1, int(np.median(np.diff(grid[1]))))
    # Short description cells need more resolution for descenders than the numeric columns do.
    descriptions = read_grid_columns(gray, grid, (1,), min(5, 80 // gap + 1))
    numbers = read_grid_columns(gray, grid, (2, 3, 4), min(3, 45 // gap + 1))
    if descriptions and numbers:
        return [description + numeric for description, numeric in zip(descriptions, numbers, strict=True)]


def ruled_invoice(pixmap, observed):
    header_index = next((i for i, line in enumerate(observed) if line["bbox"] and
                         DESCRIPTION_HEADER.search(line["raw_text"]) and
                         re.search(r"\b(?:rate|unit price)\b", line["raw_text"], re.I) and
                         re.search(r"\bamount\b", line["raw_text"], re.I)), None)
    if header_index is None:
        return None
    total_index = next((i for i in range(header_index + 2, len(observed)) if observed[i]["bbox"] and
                        TOTAL_LABEL.match(observed[i]["raw_text"])), None)
    if total_index is None:
        return None
    symbol_conflict = False
    for line in observed:
        text = line["raw_text"]
        declared = CURRENCY_DECLARATION.fullmatch(text)
        if ((declared and not re.fullmatch(r"₹|INR|Rs\.?", declared[1], re.I))
                or re.search(r"\b(?:USD|GBP|EUR|AED|CAD|AUD|SGD|JPY)\b", text, re.I)):
            return None
        # The payment footer is outside the charge table. Its symbols are often misread,
        # so use the gross-total cell itself to establish currency for the itemised charges.
        symbol_conflict |= not PAYMENT_LABEL.match(text) and bool(re.search(r"[$€£¥]", text))
    image = enhanced_pixmap(pixmap)
    limit = min(1, 1200 / max(image.width, image.height))
    if limit < 1:
        image = pymupdf.Pixmap(image, max(1, round(image.width * limit)), max(1, round(image.height * limit)))
    gray = np.frombuffer(image.samples, np.uint8).reshape(image.height, image.width)
    x_scale, y_scale = image.width / pixmap.width, image.height / pixmap.height
    top = round(observed[header_index]["bbox"][1] * y_scale)
    bottom = round(observed[total_index]["bbox"][1] * y_scale)
    grid = table_grid(gray, top, bottom)
    if not grid:
        return None
    columns, rows, *_ = grid
    total_line = observed[total_index]
    total = read_printed_total(gray, columns, total_line["bbox"], x_scale, y_scale, symbol_conflict)
    if not total:
        return None
    cells = cells_from_grid(gray, *grid)
    if not cells:
        return None
    def record(text, y0, y1):
        return dict(raw_text=text, bbox=[math.floor(columns[0] / x_scale), math.floor(y0 / y_scale),
                    math.ceil(columns[-1] / x_scale), math.ceil(y1 / y_scale)], source="ocr", confidence=None)
    result = [record("Description | Qty | Rate (₹) | Amount (₹)", *rows[:2])]
    remaining_retries = 4
    for index, ((description, quantity, rate, amount), top, bottom) in enumerate(zip(cells, rows[1:], rows[2:])):
        if not re.search(r"[A-Za-z]", description):
            return None
        values = []
        for column, text in enumerate((quantity, rate, amount), 2):
            pattern = QUANTITY_CELL if column == 2 else CELL
            match = pattern.fullmatch(text)
            if not match and (column != 3 or text.strip() not in BLANK_RATE) and remaining_retries:
                remaining_retries -= 1
                crop = grid_cell(gray, grid, column, index)
                match = pattern.fullmatch(read_strip(enlarge(crop, 5), "eng", "7", "txt", timeout=1).strip())
            if not match and (column != 3 or text.strip() not in BLANK_RATE):
                return None
            values.append(match[0 if column == 2 else 1] if match else "—")
        result.append(record(f"{description} | {' | '.join(values)}", top, bottom))
    label = TOTAL_LABEL.match(total_line["raw_text"])[1]
    result.append({**total_line, "raw_text": f"{label} ₹{total}"})
    footer = observed[total_index + 1:]
    payment_lines = {index: label for index, line in enumerate(footer[:6])
                     if line["bbox"] and (label := PAYABLE_LABEL.match(line["raw_text"]))}
    paired = sorted(label.lastgroup for label in payment_lines.values()) == ["advance", "net"]
    for index, line in enumerate(footer):
        payment = payment_lines.get(index)
        if payment:
            amount = read_payment_cell(gray, columns, line["bbox"], x_scale, y_scale) if paired else None
            # Mask a weak footer read from the parser while retaining it as source text when unambiguous.
            if amount:
                line = {**line, "raw_text": f"{payment[0].strip()} ₹{amount}"}
            else:
                line = {**line, "raw_text": f"Unverified payment line: {line['raw_text']}"}
        result.append(line)
    return [*observed[:header_index], *result]
