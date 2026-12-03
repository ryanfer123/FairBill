import { inspectInvoicePhoto } from './invoice-ocr-choice';

export const maxGuestLines = 15;
export const maxGuestAmount = 1_000_000_000;
export type GuestCharge = { description: string; units: number; amount: number };

const currency = String.raw`(?:₹|INR|Rs\.?)`;
const money = String.raw`(?:${currency}\s*)?(\d{1,9}|\d{1,2}(?:,\d{2}){1,3},\d{3}|\d{1,3}(?:,\d{3}){1,3})(?:\.(\d{1,2}))?`;
const total = new RegExp(String.raw`^(?:grand|gross|invoice|bill)\s+total\s*:?\s*${money}$`, 'i');
const printedCharge = new RegExp(String.raw`^(.+?)\s+(\d{1,4})\s+(?:@?\s*${money}|[-–—])\s+${money}$`, 'i');
const itemHeader = /^(?:(s(?:r|l)?[.\s]*no\.?|serial(?: no\.?)?)\s+)?(?:description(?: of charges)?|particulars|item description|service description)\s+(?:qty\.?|quantity|units)\s+(?:rate|unit price|unit rate)\s+(?:amount|line amount|line total)$/i;
const belowCharges = /^(?:sub\s*total|advance\b|deposit\b|net\s+payable|balance due|discount|(?:[ics]?gst|tax)\b)/i;
const otherCurrency = /[$€£¥]|\b(?:USD|EUR|GBP|AUD|CAD|SGD|AED)\b/i;
const currencyLabel = /^(?:invoice )?currency(?:\s*:\s*|\s+)(.+)$/i;

function paise(whole: string, fraction = '') {
  return Number(whole.replaceAll(',', '')) * 100 + Number(fraction.padEnd(2, '0'));
}

function readPrintedTable(text: string) {
  const rows: GuestCharge[] = [];
  const totals: number[] = [];
  let hasHeader = false;
  let hasSerial = false;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/[|｜│¦]/g, ' ').trim().replace(/\s+/g, ' ');
    const header = itemHeader.exec(line.replace(/\s*\(\s*(?:₹|INR|Rs\.?)\s*\)/gi, ''));
    if (header) {
      hasHeader = true;
      hasSerial = Boolean(header[1]);
      continue;
    }
    const printedTotal = total.exec(line);
    if (printedTotal?.[1]) {
      totals.push(paise(printedTotal[1], printedTotal[2]));
      hasHeader = false;
      continue;
    }
    if (belowCharges.test(line)) {
      hasHeader = false;
      continue;
    }
    if (!hasHeader) continue;
    const descriptionAndValues = hasSerial ? line.replace(/^\d{1,3}\s+/, '') : line;
    const fields = printedCharge.exec(descriptionAndValues);
    if (fields?.[1] && fields[2] && fields[5] && /[A-Za-z\u0900-\u0D7F]/.test(fields[1])) {
      rows.push({ description: fields[1], units: Number(fields[2]), amount: paise(fields[5], fields[6]) });
    }
  }
  return { rows, totals };
}

export function readGuestCharges(text: string | null) {
  if (!text || otherCurrency.test(text)) return undefined;
  const currencyLabels = text.split('\n').flatMap(line => currencyLabel.exec(line.trim())?.[1] ?? []);
  if (currencyLabels.some(value => !/^(?:INR|₹|Rs\.?)$/i.test(value))) return undefined;
  const primary = inspectInvoicePhoto(text);
  const printed = readPrintedTable(text);
  const selected = printed.rows.length > primary.rows.length ? printed : primary;
  if (!selected.rows.length) return undefined;
  if (selected.rows.length > maxGuestLines) {
    throw new Error('This device review can hold up to 15 charges. Enter the lines you want to check.');
  }
  const rows: GuestCharge[] = selected.rows.map(({ description, units, amount }) => {
    if (units < 1 || amount > maxGuestAmount || description.length > 72) {
      throw new Error('One or more charges need to be entered manually.');
    }
    return { description, units, amount };
  });
  const observedTotals = [...new Set([...primary.totals, ...printed.totals])];
  const [firstTotal] = observedTotals;
  const invoiceTotal = observedTotals.length === 1 && firstTotal != null && firstTotal <= maxGuestAmount ? firstTotal : null;
  return { rows, invoiceTotal };
}
