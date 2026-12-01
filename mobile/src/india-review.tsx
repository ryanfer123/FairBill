import { radius, themedStyles, useFairBillTheme } from './theme';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Checkbox, Chip } from 'react-native-paper';
import { KINDS, money, parseRupees, request, type Case, type Document, type Kind } from './api';
import type { components } from './generated/fairbill-v1';
import { supportedPolicyVersions, type PolicyVersion, type TreatmentSelection } from './source-suggestions';
import { Button, Card, CurrencyText, Input, Message, SectionHeader, Sheet } from './ui';
import { CityChoices } from './city-choices';
import { HospitalChoices } from './hospital-choices';
import { hospitalDirectory } from './india-coverage';
import { readCity, type City } from './india-cities';
import { accountUser } from './cloud-auth';
import { PriceComparisonChart } from './price-comparison-chart';
import { ReviewArt } from './review-art';
import { Disclosure } from './disclosure';
import { AppIcon } from './icons';
import { useAdvancedReview } from './review-display';

type ManualPriceMode = 'tariff' | 'medicine_mrp' | 'hospital_quote';
type PriceMode = ManualPriceMode | 'medicine_reference' | 'tariff_snapshot';
type Review = ManualPriceMode | 'aid' | 'insurance';
type Category = 'NC' | 'C' | 'B' | 'A' | 'D' | 'FN' | 'F' | 'BP';
type Result = components['schemas']['PilotReview'];
export type PriceCheck = { key: string; caseId: string; mode: PriceMode; result: Result };
const referenceLabels: Record<PriceMode, string> = {
  tariff: 'Published tariff', medicine_mrp: 'Printed price for billed units', hospital_quote: 'Hospital quote',
  medicine_reference: 'NPPA ceiling before GST',
  tariff_snapshot: 'Published tariff',
};
const categories: Category[] = ['NC', 'C', 'B', 'A', 'D', 'FN'];
const medicineLookup = 'https://nppa.gov.in/en/pharma_sahi_daam';
const hospitalTariffLinks: Record<string, { label: string; url: string }> = {
  'tata-parel': { label: 'Open Parel schedule of charges', url: 'https://tmc.gov.in/schedule-of-charges' },
  actrec: { label: 'Open ACTREC schedule of charges', url: 'https://actrec.gov.in/schedule-charges' },
  'aiims-rpc': { label: 'Open AIIMS charges index', url: 'https://aiims.edu/index.php/en/component/content/article?id=309' },
  rgggh: { label: 'Open RGGGH pay ward information', url: 'https://mmc.tn.gov.in/en/teaching-hospitals/rgggh/pay-wards/' },
};

function DocumentChoice({ choices, kind, value, setValue, busy }:
  { choices: Document[]; kind: Kind; value: string; setValue: (value: string) => void; busy: boolean }) {
  const { ui } = useFairBillTheme();
  const title = KINDS[kind].toLowerCase();
  if (!choices.length) return <Text style={ui.small}>Add and confirm a {title} first.</Text>;
  if (choices.length === 1) return null;
  return <View style={ui.stack}>
    <Text style={ui.label}>Choose the {title}</Text>
    {choices.map((doc, index) => <Chip key={doc.id} disabled={busy} selected={value === doc.id} onPress={() => setValue(doc.id)}
      accessibilityState={{ selected: value === doc.id }}>{`${KINDS[kind]} ${index + 1} · ${doc.pages.length} page(s)`}</Chip>)}
  </View>;
}

export function IndiaReview({ data, initial, initialUin, priceChecks = false, initialTreatment, initialQuoteId, fallback, onAddQuote, onPriceCheck, onClose }:
  { data: Case; initial: Review; initialUin?: PolicyVersion; priceChecks?: boolean; initialTreatment?: TreatmentSelection;
    initialQuoteId?: string; fallback?: components['schemas']['PriceFallback'][]; onAddQuote?: (quoteTreatment?: TreatmentSelection) => void;
    onPriceCheck?: (check: PriceCheck) => void; onClose: () => void }) {
  const { ui, color } = useFairBillTheme();
  const styles = useStyles();
  const advancedReview = useAdvancedReview();
  const [mode, setMode] = useState<Review>(initial);
  const [category, setCategory] = useState<Category>();
  const [uin, setUin] = useState(initialUin);
  const [selected, setSelected] = useState<Partial<Record<Kind, string>>>({ service_record: initialQuoteId });
  const [confirmed, setConfirmed] = useState(false);
  const [rowId, setRowId] = useState('');
  const [chargeSearch, setChargeSearch] = useState('');
  const [packPrice, setPackPrice] = useState('');
  const [packUnits, setPackUnits] = useState('');
  const [city, setCity] = useState<City | undefined>(initialTreatment?.city ?? readCity(accountUser()?.user_metadata?.home_city));
  const [hospital, setHospital] = useState(initialTreatment?.hospital ?? '');
  const [editingCampus, setEditingCampus] = useState(false);
  const [quotePage, setQuotePage] = useState('1');
  const [quoteLine, setQuoteLine] = useState('');
  const [quoteRate, setQuoteRate] = useState('');
  const [result, setResult] = useState<Result>();
  const [previewQuoteLine, setPreviewQuoteLine] = useState<boolean>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const choices = (kind: Kind) => data.documents.filter(doc => doc.confirmed && doc.kind === kind &&
    (kind !== 'invoice' || !fallback || fallback.some(row => row.invoice_id === doc.id)));
  const id = (kind: Kind) => selected[kind] ?? (choices(kind).length === 1 ? choices(kind)[0]?.id : undefined);
  const invoice = id('invoice');
  const policy = id('policy');
  const settlement = id('settlement');
  const quoteId = id('service_record');
  const clear = () => { setResult(undefined); setError(''); };
  const medicine = mode === 'medicine_mrp';
  const quote = mode === 'hospital_quote';
  const priceMode = mode === 'tariff' || medicine || quote ? mode : undefined;
  const pricingOnly = priceChecks && initial !== 'insurance' && initial !== 'aid';
  const campus = city && hospitalDirectory[city].find(item => item.id === hospital);
  const publishedSource = campus ? hospitalTariffLinks[campus.id] : undefined;
  const priceRows = choices('invoice').find(document => document.id === invoice)?.rows.filter(row =>
    row.type === 'charge' && row.received !== false && row.units != null && row.unit_price != null &&
    row.amount === row.units * row.unit_price && (!fallback || fallback.some(item =>
      item.kind === mode && item.invoice_id === invoice && item.row_id === row.id))) ?? [];
  const matching = priceRows.filter(row => row.description.toLowerCase().includes(chargeSearch.trim().toLowerCase()));
  const chosenCharge = priceRows.find(row => row.id === rowId);
  let mrp: number | null = null;
  try { mrp = parseRupees(quote ? quoteRate : packPrice); } catch { /* Let the patient finish editing. */ }
  const units = /^\d{1,5}$/.test(packUnits.trim()) ? Number(packUnits) : 0;
  const pageNumber = /^\d{1,2}$/.test(quotePage) ? Number(quotePage) : 0;
  const lineNumber = /^\d{1,5}$/.test(quoteLine) ? Number(quoteLine) : 0;
  const chosenQuote = choices('service_record').find(document => document.id === quoteId);
  const quoteText = chosenQuote?.pages[pageNumber - 1]?.split(/\r?\n/)[lineNumber - 1]?.trim();
  const applicablePrice = priceChecks && chosenCharge && mrp && mrp <= 100_000_000 && confirmed;
  const allowed = !!invoice && (mode === 'insurance' ? !!(policy && settlement && uin && confirmed)
    : medicine ? !!(applicablePrice && units > 0 && units <= 10_000)
    : quote ? !!(applicablePrice && campus && quoteId && quoteText && pageNumber <= 20 && lineNumber <= 20_000)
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
      : quote ? { ...common, campus: campus?.id, row_id: rowId, quote_id: quoteId,
        quote_page: pageNumber, quote_line: lineNumber, quote_unit_paise: mrp, confirmed_applicability: confirmed }
      : { ...common, category, hospital: 'tmh-parel' };
    try {
      const response = await request<Result>(`/cases/${data.id}/india-review`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      if (response.revision === data.revision) {
        setResult(response);
        if (priceMode) onPriceCheck?.({
          key: `${priceMode}:${invoice}:${priceMode === 'tariff' ? '' : rowId}`, caseId: data.id, mode: priceMode, result: response,
        });
      }
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  const modes = fallback ? [] : pricingOnly ? [
    { id: 'tariff', label: 'Published rates' }, { id: 'hospital_quote', label: 'Hospital quote' },
    { id: 'medicine_mrp', label: 'Medicine pack price' },
  ] as const : [
    ...(!priceChecks ? [{ id: 'tariff', label: 'Published rates' }] as const : []),
    { id: 'aid', label: 'Financial assistance' }, { id: 'insurance', label: 'Insurance deductions' },
  ] as const;
  return <Sheet title="India source review" onClose={() => { if (!busy) onClose(); }}>
    <ScrollView contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
      {pricingOnly && !fallback && <View style={ui.row}>
        <ReviewArt name="price-check" size={62} />
        <View style={ui.grow}>
          <Text accessibilityRole="header" style={ui.heading}>Choose a source</Text>
        </View>
      </View>}
      {modes.length > 0 && <View style={styles.modePicker} accessibilityRole="radiogroup">{modes.map(item => <Pressable key={item.id} accessibilityRole="radio"
        accessibilityLabel={item.label} disabled={busy} accessibilityState={{ checked: mode === item.id, disabled: busy }}
        style={[styles.mode, mode === item.id && styles.modeSelected]} onPress={() => {
          setMode(item.id); setCategory(undefined); setConfirmed(false); setPreviewQuoteLine(undefined); clear();
        }}>
        <Text style={[ui.label, ui.grow]}>{item.label}</Text>
        <AppIcon name={mode === item.id ? 'check-circle' : 'circle'} size={18} color={color.primary} />
      </Pressable>)}</View>}
      <Card>
        <SectionHeader>{quote ? 'Compare a hospital quote' : medicine ? 'Compare a medicine charge'
          : mode === 'insurance' ? 'New India Mediclaim' : 'Tata Memorial Hospital, Parel'}</SectionHeader>
        <DocumentChoice choices={choices('invoice')} kind="invoice" busy={busy} value={invoice ?? ''} setValue={(value) => {
          setSelected({ ...selected, invoice: value }); setRowId(''); setConfirmed(false); clear();
        }} />
        {quote && <>
          {advancedReview && <Text style={ui.body}>Compare a confirmed charge with a written estimate for the same service at your treatment campus.</Text>}
          {!!campus && <Text style={ui.label}>{campus.name}</Text>}
          <Button label={editingCampus ? 'Hide campus choices' : campus ? 'Change treatment campus' : 'Choose treatment campus'}
            tone="light" icon="chevron-down" disabled={busy} onPress={() => setEditingCampus(value => !value)} />
          {editingCampus && <>
            <CityChoices value={city} disabled={busy} onChange={value => {
              setCity(value); setHospital(''); setConfirmed(false); clear();
            }} />
            {city && !busy && <HospitalChoices city={city} key={city} value={hospital} includeOther={false} onChange={value => {
              setHospital(value); setEditingCampus(false); setConfirmed(false); clear();
            }} />}
          </>}
          {campus && <Button label={publishedSource?.label ?? 'Find the hospital’s official information'} icon="external-link" tone="ghost" disabled={busy}
            onPress={() => void Linking.openURL(publishedSource?.url ?? campus.source.url).catch(() => setError('Could not open the hospital information.'))} />}
          {onAddQuote && <Button label="Add the written quote" tone="light" icon="file-plus" disabled={busy}
            onPress={() => onAddQuote(city && campus ? { city, hospital: campus.id } : undefined)} />}
          <DocumentChoice choices={choices('service_record')} kind="service_record" busy={busy} value={quoteId ?? ''} setValue={value => {
            setSelected({ ...selected, service_record: value }); setQuotePage('1'); setQuoteLine(''); setConfirmed(false); clear();
          }} />
        </>}
        {medicine || quote ? <>
          {advancedReview && <Text style={ui.body}>{medicine ? 'Choose one medicine line and use the price printed on the matching pack or strip.'
            : 'Select one billed charge for the comparison.'}</Text>}
          {medicine && <Button label="Open NPPA medicine price lookup" icon="external-link" tone="ghost" disabled={busy}
            onPress={() => void Linking.openURL(medicineLookup).catch(() => setError('Could not open the official lookup.'))} />
          }
          {chosenCharge ? <>
            <Text style={ui.label}>{chosenCharge.description}</Text>
            <CurrencyText style={ui.small}>{`${chosenCharge.units} billed units · ${money(chosenCharge.amount)}`}</CurrencyText>
            <Button label="Choose a different charge" tone="ghost" disabled={busy}
              onPress={() => { setRowId(''); setConfirmed(false); clear(); }} />
          </> : <>
            <Input label={medicine ? 'Find the medicine line' : 'Find the billed service'} value={chargeSearch} onChangeText={setChargeSearch} editable={!busy} />
            {matching.slice(0, 10).map(row => <Button key={row.id} label={`${row.description} · line ${row.line}`} tone="light" disabled={busy}
              onPress={() => { setRowId(row.id); setConfirmed(false); clear(); }} />)}
            {matching.length > 10 && <Text style={ui.small}>Type a name to narrow the list.</Text>}
            {!matching.length && <Text style={ui.small}>A matching charge needs confirmed quantity, unit price, and line total.</Text>}
          </>}
          {medicine ? <>
            <Input label="Printed pack price in ₹" value={packPrice} keyboardType="decimal-pad" maxLength={16} editable={!busy}
              onChangeText={value => { setPackPrice(value); setConfirmed(false); clear(); }} />
            <Input label="Units in that pack" value={packUnits} keyboardType="number-pad" maxLength={5} editable={!busy}
              onChangeText={value => { setPackUnits(value); setConfirmed(false); clear(); }} />
            <Text style={ui.small}>For a strip with 10 tablets billed per tablet, enter 10. If the bill is per full pack, enter 1.</Text>
          </> : chosenQuote && <>
            <Text style={ui.small}>Find the page and line in Evidence.</Text>
            <Input label="Quote page" value={quotePage} keyboardType="number-pad" maxLength={2} editable={!busy}
              onChangeText={value => { setQuotePage(value); setConfirmed(false); clear(); }} />
            <Input label="Quote line" value={quoteLine} keyboardType="number-pad" maxLength={5} editable={!busy}
              onChangeText={value => { setQuoteLine(value); setConfirmed(false); clear(); }} />
            {advancedReview && !!quoteText && <Disclosure label="Quote excerpt" open={previewQuoteLine ?? advancedReview}
              onToggle={() => setPreviewQuoteLine(value => !(value ?? advancedReview))}>
              <CurrencyText style={ui.small}>{quoteText}</CurrencyText>
            </Disclosure>}
            <Input label="Quoted unit price in ₹" value={quoteRate} keyboardType="decimal-pad" maxLength={16} editable={!busy}
              onChangeText={value => { setQuoteRate(value); setConfirmed(false); clear(); }} />
          </>}
        </> : mode !== 'insurance' ? <>
          <Text style={ui.body}>{mode === 'tariff' ? 'Choose the category on your Parel bill.'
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
          label={quote ? 'The campus, dates, service, billing unit and inclusions match. This is the unit price on the quote.'
            : medicine ? 'The brand, strength, form and units match the original medicine packaging. This is a medicine-only charge.'
            : mode === 'tariff'
            ? 'I checked the Parel campus, category, dates, and billed units. This published tariff applies.'
            : 'The policy dates and UIN match this bill and settlement. I checked the schedule and endorsements for changes to this clause.'}
          onPress={() => { setConfirmed(!confirmed); clear(); }} />}
        <Button label={medicine || quote ? 'Compare prices' : 'Review sources'} icon="search" disabled={!allowed} busy={busy} onPress={() => void run()} />
      </Card>
      {error ? <Message text={error} /> : null}
      {result?.revision === data.revision && <PriceCheckDetails result={result} mode={priceMode} />}
    </ScrollView>
  </Sheet>;
}

export function PriceCheckDetails({ result, mode }: { result: Result; mode?: PriceMode }) {
  const { ui } = useFairBillTheme();
  const advancedReview = useAdvancedReview();
  const [sourceVisibility, setSourceVisibility] = useState<Record<number, boolean>>({});
  const [error, setError] = useState('');
  return <>
    {(advancedReview || !mode || mode === 'medicine_reference' || mode === 'tariff_snapshot' || !result.findings.length) &&
      <CurrencyText style={ui.body}>{result.note}</CurrencyText>}
    {result.findings.map((finding, i) => <Card key={`${finding.citation}-${i}`}>
      <SectionHeader>{finding.title}</SectionHeader>
      {!mode && <CurrencyText style={ui.body}>{finding.detail}</CurrencyText>}
      {mode && finding.difference_paise != null && finding.billed_paise != null && finding.reference_paise != null &&
        <PriceComparisonChart billed={finding.billed_paise} reference={finding.reference_paise}
          difference={finding.difference_paise}
          referenceLabel={referenceLabels[mode]} />}
      {advancedReview && (mode || finding.record || finding.reference_record) && <Disclosure label="Advanced details"
        open={sourceVisibility[i] ?? advancedReview}
        onToggle={() => setSourceVisibility(current => ({ ...current, [i]: !(current[i] ?? advancedReview) }))}>
        {mode && <CurrencyText style={ui.small}>{finding.detail}</CurrencyText>}
        {finding.record && <CurrencyText selectable style={ui.small}>{`Page ${finding.record.page}, line ${finding.record.line}\n${finding.record.quote}`}</CurrencyText>}
        {finding.reference_record && <CurrencyText selectable style={ui.small}>{`Quote page ${finding.reference_record.page}, line ${finding.reference_record.line}\n${finding.reference_record.quote}`}</CurrencyText>}
        {mode && <CurrencyText style={ui.small}>{finding.citation}</CurrencyText>}
      </Disclosure>}
      {!mode && <CurrencyText style={ui.small}>{finding.citation}</CurrencyText>}
      {finding.source_url && <Button label="Open official source" icon="external-link" tone="ghost"
        onPress={() => {
          if (finding.source_url) void Linking.openURL(finding.source_url).catch(() => setError('Could not open the source.'));
        }} />}
    </Card>)}
    {error ? <Message text={error} /> : null}
  </>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  modePicker: { gap: 6 },
  mode: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10,
    backgroundColor: color.card, borderRadius: radius.control, borderWidth: 1, borderColor: color.line },
  modeSelected: { borderColor: color.primary, backgroundColor: color.secondaryContainer },
}));
