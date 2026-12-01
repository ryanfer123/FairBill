import { useFairBillTheme } from './theme';
import { useState } from 'react';
import { Linking, ScrollView, Text, View } from 'react-native';
import { Checkbox, Chip } from 'react-native-paper';
import { money, parseRupees, request, type Case, type Document, type Kind } from './api';
import type { components } from './generated/fairbill-v1';
import { supportedPolicyVersions, type PolicyVersion } from './source-suggestions';
import { Button, Card, CurrencyText, Input, Message, SectionHeader, Sheet } from './ui';

type Review = 'tariff' | 'aid' | 'insurance' | 'medicine_mrp';
type Category = 'NC' | 'C' | 'B' | 'A' | 'D' | 'FN' | 'F' | 'BP';
type Result = components['schemas']['PilotReview'];
const categories: Category[] = ['NC', 'C', 'B', 'A', 'D', 'FN'];
const medicineLookup = 'https://nppa.gov.in/en/pharma_sahi_daam';

function DocumentChoice({ choices, kind, value, setValue, busy }:
  { choices: Document[]; kind: Kind; value: string; setValue: (value: string) => void; busy: boolean }) {
  const { ui } = useFairBillTheme();
  if (!choices.length) return <Text style={ui.small}>Add and confirm a {kind} document first.</Text>;
  if (choices.length === 1) return null;
  return <View style={ui.stack}>
    <Text style={ui.label}>Choose the {kind} document</Text>
    {choices.map((doc, index) => <Chip key={doc.id} disabled={busy} selected={value === doc.id} onPress={() => setValue(doc.id)}
      accessibilityState={{ selected: value === doc.id }}>{`${kind} ${index + 1} · ${doc.pages.length} page(s)`}</Chip>)}
  </View>;
}

export function IndiaReview({ data, initial, initialUin, priceChecks = false, onClose }:
  { data: Case; initial: Review; initialUin?: PolicyVersion; priceChecks?: boolean; onClose: () => void }) {
  const { ui } = useFairBillTheme();
  const [mode, setMode] = useState<Review>(initial);
  const [category, setCategory] = useState<Category>();
  const [uin, setUin] = useState(initialUin);
  const [selected, setSelected] = useState<Partial<Record<Kind, string>>>({});
  const [confirmed, setConfirmed] = useState(false);
  const [rowId, setRowId] = useState('');
  const [chargeSearch, setChargeSearch] = useState('');
  const [packPrice, setPackPrice] = useState('');
  const [packUnits, setPackUnits] = useState('');
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const choices = (kind: Kind) => data.documents.filter((doc) => doc.confirmed && doc.kind === kind);
  const id = (kind: Kind) => selected[kind] ?? (choices(kind).length === 1 ? choices(kind)[0]?.id : undefined);
  const invoice = id('invoice');
  const policy = id('policy');
  const settlement = id('settlement');
  const clear = () => { setResult(undefined); setError(''); };
  const medicine = mode === 'medicine_mrp';
  const medicineRows = choices('invoice').find(document => document.id === invoice)?.rows.filter(row =>
    row.type === 'charge' && row.received !== false && row.units != null && row.unit_price != null &&
    row.amount === row.units * row.unit_price) ?? [];
  const matching = medicineRows.filter(row => row.description.toLowerCase().includes(chargeSearch.trim().toLowerCase()));
  const medicineRow = medicineRows.find(row => row.id === rowId);
  let mrp: number | null = null;
  try { mrp = parseRupees(packPrice); } catch { /* Let the patient finish editing. */ }
  const units = /^\d{1,5}$/.test(packUnits.trim()) ? Number(packUnits) : 0;
  const allowed = !!invoice && (mode === 'insurance' ? !!(policy && settlement && uin && confirmed)
    : medicine ? !!(priceChecks && medicineRow && mrp && mrp <= 100_000_000 && units > 0 && units <= 10_000 && confirmed)
    : !!(category && (mode === 'aid' || confirmed)));

  async function run() {
    if (!allowed || busy) return;
    clear();
    setBusy(true);
    const common = { review: mode, invoice_id: invoice, revision: data.revision };
    const payload = mode === 'insurance' ? {
      ...common, policy_id: policy, settlement_id: settlement,
      uin, confirmed_applicability: confirmed,
    } : mode === 'tariff' ? {
      ...common, category, edition: 'tmh-parel-2026-11-01-v6', confirmed_applicability: confirmed,
    } : medicine ? { ...common, row_id: rowId, pack_mrp_paise: mrp, pack_units: units, confirmed_applicability: confirmed }
      : { ...common, category, hospital: 'tmh-parel' };
    try {
      setResult(await request<Result>(`/cases/${data.id}/india-review`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      }));
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  const modes = [{ id: 'tariff', label: 'Published rates' }, { id: 'aid', label: 'Financial assistance' },
    { id: 'insurance', label: 'Insurance deductions' }, ...(priceChecks ? [{ id: 'medicine_mrp', label: 'Medicine pack price' } as const] : [])] as const;
  return <Sheet title="India source review" onClose={() => { if (!busy) onClose(); }}>
    <ScrollView contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
      <View style={ui.stack}>{modes.map((item) => <Chip key={item.id} selected={mode === item.id} disabled={busy}
        accessibilityState={{ selected: mode === item.id }} onPress={() => { setMode(item.id); setCategory(undefined); setConfirmed(false); clear(); }}>{item.label}</Chip>)}</View>
      <Card>
        <SectionHeader>{medicine ? 'Compare a medicine charge' : mode === 'insurance' ? 'New India Mediclaim' : 'Tata Memorial Hospital, Parel'}</SectionHeader>
        <DocumentChoice choices={choices('invoice')} kind="invoice" busy={busy} value={invoice ?? ''} setValue={(value) => {
          setSelected({ ...selected, invoice: value }); setRowId(''); setConfirmed(false); clear();
        }} />
        {medicine ? <>
          <Text style={ui.body}>Choose one medicine line and use the price printed on the matching pack or strip.</Text>
          <Button label="Open NPPA medicine price lookup" icon="external-link" tone="ghost" disabled={busy}
            onPress={() => void Linking.openURL(medicineLookup).catch(() => setError('Could not open the official lookup.'))} />
          {medicineRow ? <>
            <Text style={ui.label}>{medicineRow.description}</Text>
            <CurrencyText style={ui.small}>{`${medicineRow.units} billed units · ${money(medicineRow.amount)}`}</CurrencyText>
            <Button label="Choose a different charge" tone="ghost" disabled={busy}
              onPress={() => { setRowId(''); setConfirmed(false); clear(); }} />
          </> : <>
            <Input label="Find the medicine line" value={chargeSearch} onChangeText={setChargeSearch} editable={!busy} />
            {matching.slice(0, 10).map(row => <Button key={row.id} label={`${row.description} · line ${row.line}`} tone="light" disabled={busy}
              onPress={() => { setRowId(row.id); setConfirmed(false); clear(); }} />)}
            {matching.length > 10 && <Text style={ui.small}>Use the medicine name to narrow the list.</Text>}
            {!matching.length && <Text style={ui.small}>A matching charge needs confirmed quantity, unit price, and line total.</Text>}
          </>}
          <Input label="Printed pack price in ₹" value={packPrice} keyboardType="decimal-pad" maxLength={16} editable={!busy}
            onChangeText={value => { setPackPrice(value); setConfirmed(false); clear(); }} />
          <Input label="Units in that pack" value={packUnits} keyboardType="number-pad" maxLength={5} editable={!busy}
            onChangeText={value => { setPackUnits(value); setConfirmed(false); clear(); }} />
          <Text style={ui.small}>For a strip with 10 tablets billed per tablet, enter 10. If the bill is per full pack, enter 1.</Text>
        </> : mode !== 'insurance' ? <>
          <Text style={ui.body}>{mode === 'tariff' ? 'Select the category printed on the bill. FairBill compares the confirmed lines that match a supported Parel tariff code and service date.'
            : 'Select the category shown on your Tata Memorial Hospital bill for guidance from the patient booklet.'}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{(mode === 'aid' ? [...categories, 'BP', 'F'] as Category[] : categories).map((item) => <Chip key={item}
            selected={category === item} disabled={busy} accessibilityState={{ selected: category === item }}
            onPress={() => { setCategory(item); setConfirmed(false); clear(); }}>{item}</Chip>)}</View>
        </> : <>
          <Text style={ui.body}>Choose the UIN printed on the issued policy. This review flags room-related deduction questions under clause 3.2.</Text>
          {supportedPolicyVersions.map((item) => <Chip key={item} selected={uin === item} disabled={busy}
            onPress={() => { setUin(item); setConfirmed(false); clear(); }}>{item}</Chip>)}
          {(['policy', 'settlement'] as const).map((kind) => <DocumentChoice key={kind} choices={choices(kind)} kind={kind} busy={busy}
            value={id(kind) ?? ''} setValue={(value) => { setSelected({ ...selected, [kind]: value }); setConfirmed(false); clear(); }} />)}
        </>}
        {mode !== 'aid' && <Checkbox.Item status={confirmed ? 'checked' : 'unchecked'} disabled={busy}
          label={medicine ? 'The brand, strength, form and units match the original medicine packaging. This is a medicine-only charge.'
            : mode === 'tariff'
            ? 'I checked the Parel campus, category, dates, and billed units. This published tariff applies.'
            : 'The policy dates and UIN match this bill and settlement. I checked the schedule and endorsements for changes to this clause.'}
          onPress={() => { setConfirmed(!confirmed); clear(); }} />}
        <Button label={medicine ? 'Compare prices' : 'Review sources'} icon="search" disabled={!allowed} busy={busy} onPress={() => void run()} />
      </Card>
      {error ? <Message text={error} /> : null}
      {result?.revision === data.revision && <>
        <Text style={ui.body}>{result.note}</Text>
        {result.findings.map((finding, i) => <Card key={`${finding.citation}-${i}`}>
          <SectionHeader>{finding.title}</SectionHeader>
          <Text style={ui.body}>{finding.detail}</Text>
          {finding.difference_paise != null && finding.billed_paise != null && finding.reference_paise != null && <>
            <CurrencyText style={ui.body}>{`Billed ${money(finding.billed_paise)} · ${medicine ? 'Printed price for billed units' : 'Published'} ${money(finding.reference_paise)}`}</CurrencyText>
            <CurrencyText style={ui.label}>{finding.difference_paise === 0 ? 'The amounts match'
              : `${money(Math.abs(finding.difference_paise))} ${finding.difference_paise > 0 ? 'above' : 'below'} the reference price`}</CurrencyText>
          </>}
          {finding.record && <Text selectable style={ui.small}>{`Page ${finding.record.page}, line ${finding.record.line}\n${finding.record.quote}`}</Text>}
          <Text style={ui.small}>{finding.citation}</Text>
          <Button label="Open official source" icon="external-link" tone="ghost"
            onPress={() => void Linking.openURL(finding.source_url).catch(() => setError('Could not open the source.'))} />
        </Card>)}
      </>}
    </ScrollView>
  </Sheet>;
}
