// Compare the observed money columns before choosing which transcription to review.
const amount = String.raw`(?:₹\s*|(?:INR|Rs\.?)\s+)?(\d{1,9}|\d{1,3}(?:,\d{3}){1,2}|\d{1,2}(?:,\d{2}){1,3},\d{3})(?:\.(\d{1,2}))?`;
const rowPattern = new RegExp(String.raw`^(\S.*?)\s+(\d{1,4})\s+(${amount})\s+(${amount})$`, 'i');
const totalPattern = new RegExp(String.raw`^(?:grand total|invoice total|bill total|total bill amount|total)\s*:?\s*(${amount})$`, 'i');
const summary = /^(?:sub\s*total|discount|(?:[ics]?gst|tax)\b|(?:balance|amount|net)\s+(?:due|payable)|(?:advance|deposit)\b)/i;
const printedCurrency = /^(?:invoice )?currency(?:\s*:\s*|\s+)(\S.*?)$/i;
const rupeeMark = /^(?:₹|INR\b|Rs\.?(?![a-z]))/i;
const otherHeader = /^((?:item |service )?description|(?:item )?particulars)\s+(qty\.?|quantity|units)\s+(rate|unit (?:rate|price)|price per unit)\s+(line (?:amount|total)|amount)$/i;

function matchCharge(line: string) {
  const fields = rowPattern.exec(line);
  return fields?.[1] && /[A-Za-z\u0900-\u0D7F]/.test(fields[1]) ? fields : null;
}

export function preserveInvoiceColumns(text: string) {
  let inTable = false;
  return text.split('\n').map(raw => {
    const line = raw.trim();
    const currency = printedCurrency.exec(line);
    if (currency?.[1] && /^(?:₹|INR|Rs\.?)$/i.test(currency[1])) return `Currency: ${currency[1]}`;
    if (/[|｜│¦]/.test(line)) {
      inTable = false;
      return raw;
    }
    const header = otherHeader.exec(line);
    if (header) {
      inTable = true;
      return header.slice(1).join(' | ');
    }
    if (totalPattern.test(line) || summary.test(line)) inTable = false;
    const fields = inTable ? matchCharge(line) : null;
    return fields ? [fields[1], fields[2], fields[3], fields[6]].join(' | ') : raw;
  }).join('\n');
}

function paise(rupees: string, fraction = '') {
  return Number(rupees.replaceAll(',', '')) * 100 + Number(fraction.padEnd(2, '0'));
}

export function inspectInvoicePhoto(text: string | null) {
  const rows: { description: string; units: number; unitPrice: number; amount: number }[] = [];
  const totals: number[] = [];
  const lines = (text ?? '').split('\n');
  const currencies = lines.flatMap(line => printedCurrency.exec(line.trim())?.[1] ?? []);
  if (currencies.some(label => !/^(?:₹|INR|Rs\.?)$/i.test(label))) {
    return { rows, totals, reconciled: false };
  }
  const hasCurrency = currencies.length > 0;
  let hasHeader = false;
  let sum = 0;
  for (const raw of lines) {
    const line = raw.replace(/[|｜│¦]/g, ' ').trim().replace(/\s+/g, ' ');
    if (otherHeader.test(line)) {
      hasHeader = true;
      continue;
    }
    const total = totalPattern.exec(line);
    if (total?.[1] && total[2]) {
      if (hasCurrency || rupeeMark.test(total[1])) totals.push(paise(total[2], total[3]));
      continue;
    }
    if (!hasHeader || totals.length || summary.test(line)) continue;
    const row = matchCharge(line);
    if (row?.[1] && row[2] && row[3] && row[4] && row[6] && row[7]) {
      if (!hasCurrency && (!rupeeMark.test(row[3]) || !rupeeMark.test(row[6]))) continue;
      const rate = paise(row[4], row[5]);
      const listed = paise(row[7], row[8]);
      rows.push({ description: row[1], units: Number(row[2]), unitPrice: rate, amount: listed });
      sum += listed;
    }
  }
  return { rows, totals, reconciled: rows.length > 0 && totals.length === 1 && totals[0] === sum };
}

export function needsDetailedInvoiceRead(standard: string | null) {
  return !inspectInvoicePhoto(standard).reconciled;
}

export function chooseInvoiceText(standard: string | null, proposed: string | null) {
  if (!proposed) return standard;
  const original = inspectInvoicePhoto(standard);
  const candidate = inspectInvoicePhoto(proposed);
  const signature = (row: typeof original.rows[number]) =>
    JSON.stringify([row.description.toLowerCase(), row.units, row.unitPrice, row.amount]);
  if (candidate.rows.length <= original.rows.length) return standard;
  if (original.totals.length && candidate.totals.join() !== original.totals.join()) return standard;
  const candidates = candidate.rows.map(signature);
  let previous = -1;
  for (const row of original.rows) {
    previous = candidates.indexOf(signature(row), previous + 1);
    if (previous === -1) return standard;
  }
  return candidate.reconciled ? proposed : standard;
}
