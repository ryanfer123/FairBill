"""Retry reading simple ruled invoice tables with each column isolated."""
import math
import os
import re
import subprocess
from xml.etree import ElementTree

import cv2
import numpy as np
import pymupdf

from .document_media import HOCR_BOX, enhanced_pixmap

DESCRIPTION_HEADER = re.compile(r"\b(?:description(?: of charges)?|particulars)\b", re.I)
END_OF_ITEMS = re.compile(r"^\s*(?:sub\s*total|gross total|grand total|bill total|invoice total)\b", re.I)
TOTAL_LABEL = re.compile(r"\s*((?:gross|grand|invoice|bill)\s+total)\b", re.I)
TOTAL_WITH_CURRENCY = re.compile(r"(₹|INR\b|Rs\.?\s)\s*([0-9][0-9,]*\.[0-9]{2})\b", re.I)
CURRENCY_DECLARATION = re.compile(r"\s*(?:invoice\s+)?currency\s*:\s*(.+)", re.I)
CELL = re.compile(r"\s*[|\[\]]*\s*(?:@\s*)?([0-9]{1,11}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)\s*[|\[\]]*\s*")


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
    if not 4 <= len(rows) <= 27:
        return None
    gaps = np.diff(rows)
    median = float(np.median(gaps))
    if min(gaps) < max(8, median * 0.55) or max(gaps) > median * 1.55:
        return None
    return columns, rows, dict(peaks), first, last


def read_strip(image, language="eng", psm="6", format="hocr"):
    success, png = cv2.imencode(".png", image)
    if not success:
        return ""
    try:
        result = subprocess.run(["tesseract", "stdin", "stdout", "-l", language, "--psm", psm, format],
                                input=png.tobytes(), capture_output=True, check=True, timeout=6,
                                env={**os.environ, "OMP_THREAD_LIMIT": "1"})
    except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
        return ""
    return result.stdout.decode("utf-8", errors="replace")


def cells_from_grid(gray, columns, rows, slopes, first, last):
    # Put non-adjacent cells into separate bands so OCR cannot join a quantity to a neighbouring amount.
    scale = min(3, max(1, 45 // max(1, int(np.median(np.diff(rows)))) + 1))
    stride = max(np.diff(rows)) * scale + 22
    width = (max(np.diff(columns[1:])) + 20) * scale + 24
    count = len(rows) - 2
    height = stride * (4 * count + 1)
    if height * width > 8_000_000:
        return None
    sheet = np.full((height, width), 255, dtype=np.uint8)
    for col in range(1, 5):
        start_x, end_x = columns[col:col + 2]
        for index, (top, bottom) in enumerate(zip(rows[1:], rows[2:])):
            position = (top + bottom - first - last) / (last - first)
            left = round(start_x + position * slopes[start_x])
            right = round(end_x + position * slopes[end_x])
            crop = gray[top + 4:bottom - 4, left + 3:right - 3]
            if not crop.size:
                return None
            slot = (col - 1) * count + index
            crop = cv2.resize(crop, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
            y = slot * stride + 8
            sheet[y:y + crop.shape[0], 12:12 + crop.shape[1]] = crop
    markup = read_strip(sheet)
    if not markup:
        return None
    slots = [[] for _ in range(4 * count)]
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
    return [[" ".join(value for _, value in sorted(slots[col * count + row])) for col in range(4)]
            for row in range(count)]


def ruled_invoice(pixmap, observed):
    header_index = next((i for i, line in enumerate(observed) if line["bbox"] and
                         DESCRIPTION_HEADER.search(line["raw_text"]) and
                         re.search(r"\b(?:rate|unit price)\b", line["raw_text"], re.I) and
                         re.search(r"\bamount\b", line["raw_text"], re.I)), None)
    if header_index is None:
        return None
    end_index = next((i for i in range(header_index + 2, len(observed)) if observed[i]["bbox"] and
                      END_OF_ITEMS.match(observed[i]["raw_text"])), None)
    if end_index is None:
        return None
    total_index = next((i for i in range(end_index, min(end_index + 6, len(observed))) if observed[i]["bbox"] and
                        TOTAL_LABEL.match(observed[i]["raw_text"])), None)
    if total_index is None:
        return None
    for line in observed:
        text = line["raw_text"]
        declared = CURRENCY_DECLARATION.fullmatch(text)
        if ((declared and not re.fullmatch(r"₹|INR|Rs\.?", declared[1], re.I))
                or re.search(r"[$€£¥]|\b(?:USD|GBP|EUR|AED|CAD|AUD|SGD|JPY)\b", text, re.I)):
            return None
    image = enhanced_pixmap(pixmap)
    limit = min(1, 1200 / max(image.width, image.height))
    if limit < 1:
        image = pymupdf.Pixmap(image, max(1, round(image.width * limit)), max(1, round(image.height * limit)))
    gray = np.frombuffer(image.samples, np.uint8).reshape(image.height, image.width)
    x_scale, y_scale = image.width / pixmap.width, image.height / pixmap.height
    top = round(observed[header_index]["bbox"][1] * y_scale)
    bottom = round(observed[end_index]["bbox"][1] * y_scale)
    grid = table_grid(gray, top, bottom)
    if not grid:
        return None
    columns, rows, *_ = grid
    total_line = observed[total_index]
    x0, y0, x1, y1 = total_line["bbox"]
    region = gray[max(0, round(y0 * y_scale) - 3):round(y1 * y_scale) + 3,
                  max(columns[-2] + 7, round(x0 * x_scale)):round(x1 * x_scale) + 9]
    if not region.size:
        return None
    enlarged = cv2.resize(region, None, fx=3, fy=3, interpolation=cv2.INTER_CUBIC)
    enlarged = cv2.copyMakeBorder(enlarged, 12, 12, 12, 12, cv2.BORDER_CONSTANT, value=255)
    match = next((match for language in ("eng+hin", "hin")
                  if (match := TOTAL_WITH_CURRENCY.search(read_strip(enlarged, language, "7", "txt")))), None)
    if not match:
        return None
    cells = cells_from_grid(gray, *grid)
    if not cells:
        return None
    def record(text, y0, y1):
        return dict(raw_text=text, bbox=[math.floor(columns[0] / x_scale), math.floor(y0 / y_scale),
                    math.ceil(columns[-1] / x_scale), math.ceil(y1 / y_scale)], source="ocr", confidence=None)
    result = [record("Description | Qty | Rate (₹) | Amount (₹)", *rows[:2])]
    for (description, quantity, rate, amount), top, bottom in zip(cells, rows[1:], rows[2:]):
        unit = CELL.fullmatch(quantity)
        printed_rate = CELL.fullmatch(rate)
        billed = CELL.fullmatch(amount)
        if not (re.search(r"[A-Za-z]", description) and unit and billed and
                (printed_rate or rate.strip() in {"", "-", "–", "—"})):
            return None
        result.append(record(f"{description} | {unit[1]} | {printed_rate[1] if printed_rate else '—'} | {billed[1]}", top, bottom))
    label = TOTAL_LABEL.match(total_line["raw_text"])[1]
    result.append({**total_line, "raw_text": f"{label} {match[0]}"})
    return [*observed[:header_index], *result, *observed[total_index + 1:]]
