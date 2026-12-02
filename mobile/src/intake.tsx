import { useFairBillTheme, themedStyles } from './theme';
import { Illustration } from './illustrations';
import { AppIcon } from './icons';
import { cloudBuild } from './cloud-auth';
import { releaseDocumentCopy } from './document-cache';
import { pickDocument, type CaptureMethod, type PickedDocument } from './document-picker';
import { useRef, useState } from 'react';
import { Image, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Document, Kind, KINDS, money, newImportId, parseRupees, Row, RowType } from './api';
import { ScanPreview, type ScanStage } from './scan-preview';
import { CaptureOptions } from './capture-options';
import Animated from 'react-native-reanimated';
import { evidenceReveal } from './motion';
import { font } from './typography';
import { Disclosure } from './disclosure';
import { useAdvancedReview } from './review-display';
import { readSettlementAmounts, SettlementAmountRows } from './settlement-amounts';
import { ActionBar, Button, Card, CurrencyText, Divider, IconButton, Input, LoadingState, Message, SectionHeader, Sheet } from './ui';
import { NativePanel } from './native-panel';

export function Intake({ busy, startKind, onClose, onPaste, onFile, discarding, onDiscard }:
  { busy: boolean; discarding: boolean; onDiscard: () => void; startKind: Kind; onClose: () => void; onPaste: (kind: Kind, text: string) => Promise<void>;
    onFile: (kind: Kind, asset: PickedDocument, onStage: (stage: ScanStage) => void, importId: string) => Promise<boolean> }) {
  const { ui, color } = useFairBillTheme();
  const styles = useStyles();
  const [kind, setKind] = useState<Kind>(startKind);
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [picking, setPicking] = useState<CaptureMethod | null>(null);
  const [scanning, setScanning] = useState<PickedDocument | null>(null);
  const [failedFile, setFailedFile] = useState<{ method: CaptureMethod; asset: PickedDocument; message: string; importId: string }>();
  const [manualEntry, setManualEntry] = useState(false);
  const [stage, setStage] = useState<ScanStage>('preparing');
  const disabled = picking !== null || busy;
  const discardRequested = useRef(false);

  function clearFailedFile(keep?: PickedDocument) {
    if (failedFile?.asset !== keep) releaseDocumentCopy(failedFile?.asset);
    setFailedFile(undefined);
  }

  async function pick(method: CaptureMethod, selected?: PickedDocument, importId = newImportId()) {
    setError('');
    setPicking(method);
    discardRequested.current = false;
    let asset = selected;
    let keepAsset = false;
    try {
      asset ??= await pickDocument(method);
      if (asset) {
        clearFailedFile(asset);
        setStage('preparing');
        setScanning(asset);
        keepAsset = await onFile(kind, asset, setStage, importId);
      }
    } catch (cause) {
      const message = (cause as Error).message;
      if (asset && !discardRequested.current) {
        setFailedFile({ method, asset, message, importId });
        keepAsset = true;
      }
      else setError(message);
    } finally {
      if (!keepAsset) releaseDocumentCopy(asset);
      setScanning(null);
      setPicking(null);
    }
  }

  async function paste() {
    setError('');
    try {
      await onPaste(kind, body);
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  function close() {
    if (disabled) return;
    clearFailedFile();
    onClose();
  }

  function discardScan() {
    discardRequested.current = true;
    onDiscard();
  }

  return <Sheet title="Add evidence" onClose={close}>
    {scanning ? <ScanPreview asset={scanning} stage={stage} onDiscard={discardScan} discarding={discarding} />
      : failedFile ? <ScanPreview asset={failedFile.asset} stage={stage} discarding={false} onDiscard={close}
        recovery={{ message: failedFile.message, replaceLabel: failedFile.method === 'camera' ? 'Retake photo' : 'Choose another file',
          onRetry: () => void pick(failedFile.method, failedFile.asset, failedFile.importId),
          onReplace: () => void pick(failedFile.method),
          onPaste: () => { setManualEntry(true); clearFailedFile(); } }} />
      : <KeyboardAvoidingView style={ui.grow} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
        <View style={ui.stack}>
          <Text style={ui.title}>Add a document</Text>
          <Text style={ui.body}>{cloudBuild ? 'Select the type so FairBill can find the right lines.'
            : 'Choose the type first, then scan or import a synthetic document for review.'}</Text>
        </View>
        {error ? <Message text={error} /> : null}
        <Card>
          <SectionHeader>Document type</SectionHeader>
          {(Object.keys(KINDS) as Kind[]).map((value) => (
            <Pressable key={value} accessibilityRole="radio" accessibilityLabel={KINDS[value]} accessibilityState={{ checked: value === kind, disabled }}
              disabled={disabled} onPress={() => setKind(value)}
              style={[ui.row, styles.option, value === kind && styles.selected]}>
              <AppIcon name={value === kind ? 'check-circle' : 'circle'} size={18} color={color.primary} />
              <Text style={ui.label}>{KINDS[value]}</Text>
            </Pressable>
          ))}
        </Card>
        <CaptureOptions pending={picking ?? undefined} disabled={disabled} onChoose={(method) => void pick(method)} />
        <Card>
          <SectionHeader>Paste document text</SectionHeader>
          <Input value={body} onChangeText={setBody} label="Document text"
            accessibilityLabel="Document text" autoFocus={manualEntry} style={{ minHeight: 110 }}
            multiline maxLength={20000} editable={!disabled} />
          <Button label="Review pasted text" icon="arrow-right" tone="ghost" disabled={disabled || !body.trim()} onPress={() => void paste()} />
        </Card>
        {busy && <><LoadingState label={discarding ? 'Discarding the import' : 'Finding document lines'} icon="file-text" />
          <Button label="Discard import" icon="x" tone="light" disabled={discarding} onPress={onDiscard} /></>}
      </ScrollView>
    </KeyboardAvoidingView>}
  </Sheet>;
}

const ROWS: Record<Kind, RowType[]> = {
  invoice: ['charge', 'invoice_total', 'advance_paid', 'net_payable'],
  policy: ['clause'],
  settlement: ['deduction'],
  service_record: ['order', 'quantity'],
};
const ROW_LABEL: Record<RowType, string> = {
  charge: 'Charge', invoice_total: 'Invoice total', advance_paid: 'Advance paid', net_payable: 'Net payable', deduction: 'Deduction',
  patient_balance: 'Patient balance', clause: 'Policy clause', order: 'Service order', quantity: 'Documented quantity',
};
type EditFields = { description: string; page: string; line: string; code: string; service_date: string;
  reference: string; units: string; amount: string; unit_price: string; claimed_amount: string; admitted_amount: string };

function inputAmount(amount: number | null) {
  return amount === null ? '' : money(amount).replace(/[₹,]/g, '');
}

function number(value: string, label: string, allowEmpty = false) {
  if (allowEmpty && !value.trim()) return null;
  if (!/^\d{1,4}$/.test(value) || Number(value) < 1) throw new Error(`Enter a valid ${label}.`);
  return Number(value);
}

function editable(row: Row): EditFields {
  return {
    description: row.description, page: String(row.page), line: String(row.line),
    code: row.code, service_date: row.service_date, reference: row.reference,
    units: row.units === null ? '' : String(row.units),
    amount: inputAmount(row.amount), unit_price: inputAmount(row.unit_price),
    claimed_amount: inputAmount(row.claimed_amount ?? null), admitted_amount: inputAmount(row.admitted_amount ?? null),
  };
}

export function Review({ doc, busy, onClose, onConfirm, onDiscard, onReplace, original, initialRowId, readOnly = false, allowQuoteSourceText = false }:
  { doc: Document; busy: boolean; onClose: () => void; onConfirm: (rows: Row[]) => Promise<void>;
    onDiscard: () => Promise<void>; onReplace: () => Promise<void>; original?: PickedDocument; initialRowId?: string;
    readOnly?: boolean; allowQuoteSourceText?: boolean }) {
  const { ui, color } = useFairBillTheme();
  const styles = useStyles();
  const { width, fontScale } = useWindowDimensions();
  const compactAmounts = width / fontScale < 340;
  const [rows, setRows] = useState(doc.rows);
  const [sourceOverride, setSource] = useState<boolean>();
  const advancedReview = useAdvancedReview();
  const source = advancedReview && !!sourceOverride;
  const [addLines, setAddLines] = useState(false);
  const [readingNotes, setReadingNotes] = useState(false);
  const [leave, setLeave] = useState<'line' | 'review'>();
  const [openLine, setOpenLine] = useState<string | null>(initialRowId ?? null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [fields, setFields] = useState<EditFields | null>(null);
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState<keyof EditFields>();
  const [showOriginal, setShowOriginal] = useState(false);
  const [previewUnavailable, setPreviewUnavailable] = useState(false);
  const [confirmedQuoteText, setConfirmedQuoteText] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const ledgerTop = useRef<number | null>(null);
  const sourceTop = useRef(0);
  const rowOffsets = useRef<Record<string, number>>({});
  const sourceFocused = useRef(false);
  const mediaType = original?.type ?? doc.media_type;
  const photo = original?.type.startsWith('image/') && !previewUnavailable ? original : undefined;
  const hasSourceText = doc.pages.some(page => page.trim());
  const quoteTextOnly = allowQuoteSourceText && doc.kind === 'service_record' && !rows.length && hasSourceText;
  const chargeCount = rows.filter(row => row.type === 'charge').length;
  const title = doc.kind === 'invoice' ? (doc.confirmed ? 'Confirmed charges' : 'Check your charges')
    : doc.kind === 'settlement' ? (doc.confirmed ? 'Confirmed deductions' : 'Check the deductions')
    : doc.confirmed ? 'Confirmed lines' : 'Check the extracted lines';
  const sourceLabel = mediaType === 'application/pdf' ? 'Imported PDF'
    : mediaType?.startsWith('image/') ? 'Scanned or imported image' : 'Pasted text';

  function returnToRow(rowId: string) {
    Keyboard.dismiss();
    const offset = rowOffsets.current[rowId];
    if (offset !== undefined) scroll.current?.scrollTo({ y: Math.max(0, (ledgerTop.current ?? 0) + offset - 12), animated: false });
  }

  function focusLinkedLine() {
    if (!initialRowId || sourceFocused.current || ledgerTop.current === null
        || rowOffsets.current[initialRowId] === undefined) return;
    sourceFocused.current = true;
    const y = Math.max(0, ledgerTop.current + rowOffsets.current[initialRowId] - 12);
    requestAnimationFrame(() => scroll.current?.scrollTo({ y, animated: false }));
  }

  function edit(row: Row) {
    setEditing(row);
    setFields(editable(row));
    setFieldError(undefined);
    setError('');
  }

  function add(type: RowType) {
    let index = rows.length + 1;
    while (rows.some((row) => row.id === `manual-${index}`)) index += 1;
    edit({
      id: `manual-${index}`, type, page: 1, line: 1, description: '', code: '', service_date: '', reference: '',
      units: null, amount: null, unit_price: null, received: null,
    });
  }

  function saveRow() {
    if (!fields || !editing) return;
    let field: keyof EditFields = 'description';
    try {
      if (!fields.description.trim()) throw new Error('Enter a description.');
      field = 'page';
      const page = number(fields.page, 'source page')!;
      if (page > doc.pages.length) throw new Error('Choose a page in this document.');
      field = 'line';
      const line = number(fields.line, 'source line')!;
      if (line > (doc.pages[page - 1] ?? '').split('\n').length) throw new Error('Choose a line on this page.');
      field = 'units';
      const units = number(fields.units, 'quantity', true);
      field = 'amount';
      const value = parseRupees(fields.amount);
      field = 'unit_price';
      const unitPrice = parseRupees(fields.unit_price);
      let settlementAmounts = {};
      if (editing.type === 'deduction') {
        field = 'claimed_amount';
        const claimed = parseRupees(fields.claimed_amount);
        field = 'admitted_amount';
        const admitted = parseRupees(fields.admitted_amount);
        if ((claimed === null) !== (admitted === null)) {
          field = claimed === null ? 'claimed_amount' : 'admitted_amount';
          throw new Error('Enter both amounts or leave both blank.');
        }
        settlementAmounts = { claimed_amount: claimed, admitted_amount: admitted };
      }
      const row: Row = {
        ...editing, description: fields.description.trim(), page, line,
        code: fields.code.trim(), service_date: fields.service_date.trim(), reference: fields.reference.trim(),
        units, amount: value, unit_price: unitPrice, ...settlementAmounts,
      };
      setRows((current) => current.some((item) => item.id === row.id)
        ? current.map((item) => item.id === row.id ? row : item)
        : [...current, row]);
      returnToRow(row.id);
      setEditing(null);
      setFieldError(undefined);
      setError('');
    } catch (cause) {
      setFieldError(field);
      setError((cause as Error).message);
    }
  }

  async function confirm() {
    setError('');
    try { await onConfirm(rows); } catch (cause) { setError((cause as Error).message); }
  }

  async function discard() {
    setError('');
    try { await onDiscard(); } catch (cause) { setError((cause as Error).message); }
  }

  const changed = JSON.stringify(rows) !== JSON.stringify(doc.rows);
  const editingExisting = rows.some((row) => row.id === editing?.id);

  function cancelEdit() {
    if (editing) returnToRow(editing.id);
    setFieldError(undefined);
    setEditing(null);
    setError('');
  }

  function close() {
    if (busy) return;
    if (leave) { setLeave(undefined); return; }
    if (editing) {
      if (JSON.stringify(fields) !== JSON.stringify(editable(editing))) {
        Keyboard.dismiss();
        setLeave('line');
      } else cancelEdit();
      return;
    }
    if (changed) {
      Keyboard.dismiss();
      setLeave('review');
    } else onClose();
  }

  const editor = editing && fields ? <View style={ui.stack}>
    <Divider />
          {([
            ['description', 'Description', 'default'], ['page', 'Source page', 'number-pad'],
            ['line', 'Source line', 'number-pad'],
            ...(['charge', 'order', 'quantity'].includes(editing.type)
              ? [['code', 'Service code', 'default'], ['service_date', 'Service date (YYYY-MM-DD)', 'default'],
                ['units', 'Quantity', 'number-pad']] : []),
            ...(['charge', 'invoice_total', 'advance_paid', 'net_payable', 'patient_balance', 'deduction'].includes(editing.type)
              ? [['amount', editing.type === 'deduction' ? 'Disallowed amount in rupees' : 'Line amount in rupees', 'decimal-pad']] : []),
            ...(editing.type === 'deduction' ? [['claimed_amount', 'Claimed amount in rupees', 'decimal-pad'],
              ['admitted_amount', 'Admitted amount in rupees', 'decimal-pad']] : []),
            ...(editing.type === 'charge' ? [['unit_price', 'Unit price in rupees', 'decimal-pad']] : []),
            ...(['charge', 'deduction', 'clause', 'order', 'quantity'].includes(editing.type)
              ? [['reference', editing.type === 'clause' || editing.type === 'deduction' ? 'Policy clause ID' : 'Service record ID', 'default']] : []),
          ] as [keyof EditFields, string, 'default' | 'number-pad' | 'decimal-pad'][]).map(([key, label, keyboardType]) => (
            <View key={key} style={{ gap: 5 }}>
              <Input label={label} accessibilityLabel={label} value={fields[key]} keyboardType={keyboardType}
                maxLength={key === 'description' ? 250 : 80}
                error={fieldError === key} onChangeText={(value) => {
                  setFields((current) => current && { ...current, [key]: value });
                  if (fieldError === key) { setFieldError(undefined); setError(''); }
                }} />
              {fieldError === key && <Message text={error} />}
            </View>
          ))}
          <Button label="Save row" icon="check" onPress={saveRow} />
          {rows.some((row) => row.id === editing.id) && <Button label="Remove row" icon="trash-2" tone="destructive"
            onPress={() => { setRows((current) => current.filter((row) => row.id !== editing.id)); setEditing(null); setError(''); }} />}
    <Button label="Cancel row edit" tone="ghost" onPress={cancelEdit} />
  </View> : null;

  const itemCount = doc.kind === 'invoice' ? chargeCount : rows.length;
  const itemName = doc.kind === 'invoice' ? 'charge' : doc.kind === 'settlement' ? 'deduction' : 'line';

  return <Sheet title={doc.id === 'second-order' ? 'Second lab order' : KINDS[doc.kind]} onClose={close}
    confirmation={leave ? {
      title: leave === 'line' ? 'Leave this edit?' : 'Leave without saving?',
      detail: leave === 'line' ? 'This line edit will be lost. Your other corrections will stay.'
        : 'Your unconfirmed corrections will be lost.',
      keep: leave === 'line' ? 'Keep editing' : 'Keep reviewing',
      discard: leave === 'line' ? 'Discard this edit' : 'Discard changes',
      onKeep: () => setLeave(undefined),
      onDiscard: () => {
        setLeave(undefined);
        if (leave === 'line') cancelEdit();
        else onClose();
      },
    } : undefined}>
    <KeyboardAvoidingView style={ui.grow} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={scroll} contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
        <NativePanel stage={changed || editing ? 'Unsaved edits' : doc.confirmed ? undefined : readOnly ? 'Document preview' : 'Needs confirmation'}
          title={title}
          detail={!doc.confirmed && !readOnly ? 'Compare each line with the document before confirming.' : undefined}
          metadata={`${sourceLabel} · ${itemCount} ${itemName}${itemCount === 1 ? '' : 's'}`} />
        {(photo || (advancedReview && hasSourceText)) && <Button label={photo ? 'Original image' : 'Extracted text'}
          icon={photo ? 'image' : 'file-text'} tone="light" onPress={() => {
            if (photo) setShowOriginal(true);
            else setSource(true);
            scroll.current?.scrollTo({ y: sourceTop.current, animated: false });
          }} />}
        {rows.length > 0 ? <View style={styles.ledger} onLayout={(event) => {
          ledgerTop.current = event.nativeEvent.layout.y;
          focusLinkedLine();
        }}>
          {rows.map((row, index) => {
            const isTotal = row.type === 'invoice_total';
            const settlementAmounts = readSettlementAmounts(row);
            const formattedAmount = row.amount === null || settlementAmounts ? undefined : money(row.amount);
            const stackAmount = compactAmounts || (formattedAmount?.length ?? 0) > 11;
            const isOpen = openLine === row.id;
            const flagged = doc.notes.some((note) => note.startsWith(`Page ${row.page}, line ${row.line} `));
            const units = row.units === null ? '' : `${row.units} ${row.units === 1 ? 'unit' : 'units'}`;
            const detail = [units && row.unit_price !== null && (row.units !== 1 || row.unit_price !== row.amount) ? `${units} × ${money(row.unit_price)}` : units,
              isTotal || row.type === 'charge' || row.type === 'advance_paid' || row.type === 'net_payable' || row.type === 'patient_balance' ? '' : ROW_LABEL[row.type], flagged ? 'Needs review' : '',
                row.received === false ? 'Service not received' : '',
              ].filter(Boolean).join(' · ');
            return <View key={row.id} style={[index > 0 && styles.lineRule, isTotal && styles.totalStrip]}
              onLayout={(event) => {
                rowOffsets.current[row.id] = event.nativeEvent.layout.y;
                if (row.id === initialRowId) focusLinkedLine();
              }}>
              <View style={styles.rowActions}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Source for ${row.description}, page ${row.page}, line ${row.line}`}
                  accessibilityValue={{ text: settlementAmounts ? undefined
                    : [row.amount !== null ? money(row.amount) : '', detail].filter(Boolean).join(', ') }}
                  accessibilityHint="Opens the source text and available actions" accessibilityState={{ expanded: isOpen }}
                  onPress={() => setOpenLine(isOpen ? null : row.id)} style={({ pressed }) => [styles.ledgerLine, pressed && styles.pressed]}>
                  <View style={[styles.lineContent, stackAmount && styles.stackedLine]}>
                    <View style={styles.lineSummary}>
                      <Text style={isTotal ? styles.totalLabel : styles.lineTitle}>{row.description}</Text>
                      {!!detail && !settlementAmounts && <CurrencyText style={ui.small}>{detail}</CurrencyText>}
                    </View>
                    {formattedAmount && <Text numberOfLines={1} style={[styles.amount, !stackAmount && styles.inlineAmount,
                      isTotal && styles.totalAmount]}>{formattedAmount}</Text>}
                  </View>
                  <AppIcon name={isOpen ? 'chevron-up' : 'chevron-down'} size={15} color={color.muted} />
                </Pressable>
                {!readOnly && !editing && !busy && <IconButton label={`Edit ${row.description}, line ${index + 1}`}
                  icon="edit-2" onPress={() => edit(row)} />}
              </View>
              {settlementAmounts && <View style={styles.settlementPreview}>
                <SettlementAmountRows rows={[
                  ['Claimed', settlementAmounts.claimed], ['Admitted', settlementAmounts.admitted],
                  ['Disallowed on statement', settlementAmounts.reported],
                ]} />
              </View>}
              {flagged && <View style={styles.lineWarning}>
                <Text style={ui.small}>Check this extraction against the bill.</Text>
              </View>}
              {isOpen && <Animated.View entering={evidenceReveal} style={styles.lineDetails}>
                {advancedReview && <>
                  <Text style={ui.label}>Source · Page {row.page}, line {row.line}</Text>
                  <CurrencyText selectable style={styles.quote}>{doc.pages[row.page - 1]?.split(/\r?\n/)[row.line - 1]?.trim()
                    || 'No text found on this line.'}</CurrencyText>
                </>}
                {!advancedReview && <Text style={ui.small}>Page {row.page}, line {row.line} on the original</Text>}
                {!!row.reference && <Text style={ui.small}>{row.type === 'deduction' || row.type === 'clause'
                  ? `Policy clause ${row.reference}` : `Reference ${row.reference}`}</Text>}
                {!readOnly && row.type === 'charge' && <Pressable accessibilityRole="checkbox" accessibilityLabel="I did not receive this service"
                  disabled={!!editing || busy} accessibilityState={{ checked: row.received === false, disabled: !!editing || busy }}
                  onPress={() => setRows((current) => current.map((item) => item.id === row.id
                    ? { ...item, received: item.received === false ? null : false } : item))}
                  style={styles.received}>
                  <AppIcon name={row.received === false ? 'check-square' : 'square'} size={19} color={color.primary} />
                  <Text style={ui.small}>I did not receive this service</Text>
                </Pressable>}
              </Animated.View>}
              {editing?.id === row.id && <View style={styles.lineDetails}>{editor}</View>}
            </View>;
          })}
        </View> : <View style={styles.empty}>
          <Illustration name="confirm" size={46} />
          <Text style={ui.heading}>{advancedReview && hasSourceText ? 'Review the extracted text' : 'No itemised lines found'}</Text>
          <Text style={ui.body}>{doc.pages.some((page) => page.trim())
            ? (quoteTextOnly ? (advancedReview ? 'Check the quote text against the original before confirming it.'
              : 'Use Advanced review view in Settings to verify quote text.')
              : readOnly ? 'FairBill could not find the document lines.' : 'Add lines from the original or try a clearer photo.')
            : (readOnly ? 'This document contains no readable lines.' : 'Try a sharper photo or paste the itemised text.')}</Text>
          {!readOnly && !doc.confirmed && <Button label="Replace unreadable document" tone="light"
            disabled={busy || !!editing} onPress={() => {
              void onReplace().catch((cause) => setError((cause as Error).message));
            }} />}
        </View>}
        {editing && !editingExisting && <View style={ui.card}>{editor}</View>}
        {!readOnly && !editing && <Disclosure label={addLines ? 'Hide add line options' : 'Add a missing line'}
          open={addLines} onToggle={() => setAddLines(!addLines)}>
          {ROWS[doc.kind].map((type) => <Button key={type} label={`Add ${ROW_LABEL[type].toLowerCase()}`} icon="plus"
            tone="ghost" disabled={busy} onPress={() => add(type)} />)}
        </Disclosure>}
        {(photo || (advancedReview && hasSourceText)) && <View onLayout={event => { sourceTop.current = event.nativeEvent.layout.y; }}>
        <Card>
          <Text style={ui.label}>{sourceLabel}</Text>
          {photo && <>
            <Button label={showOriginal ? 'Hide original image' : 'View original image'} tone="light" icon="image"
              onPress={() => setShowOriginal(!showOriginal)} />
            {showOriginal && <Image source={{ uri: photo.uri }} resizeMode="contain" style={styles.originalImage}
              accessibilityLabel="Original bill image" onError={() => setPreviewUnavailable(true)} />}
          </>}
          {!photo && (mediaType === 'application/pdf' || mediaType?.startsWith('image/')) && hasSourceText &&
            <Text style={ui.small}>Only extracted text is available here. Keep the original bill handy.</Text>}
          {hasSourceText && advancedReview && <Disclosure label={source ? 'Hide extracted text' : 'Show extracted text'} open={source} onToggle={() => setSource(!source)}>
            {doc.pages.map((page, index) => <View key={index} style={styles.original}>
              <Text style={ui.kicker}>Page {index + 1}</Text>
              <CurrencyText selectable style={styles.raw}>{page.trim() ? page.split(/\r?\n/).map((line, i) => `${i + 1}  ${line}`).join('\n') : 'No text found'}</CurrencyText>
            </View>)}
          </Disclosure>}
        </Card>
        </View>}
        {advancedReview && doc.notes.length > 0 && <Disclosure label={readingNotes ? 'Hide reading notes' : `Reading notes (${doc.notes.length})`}
          open={readingNotes} onToggle={() => setReadingNotes(!readingNotes)}>
          {doc.notes.map((note, index) => <Text key={index} style={ui.small}>{note}</Text>)}
        </Disclosure>}
          {!readOnly && !doc.confirmed && quoteTextOnly && advancedReview && <Pressable accessibilityRole="checkbox"
            accessibilityState={{ checked: confirmedQuoteText, disabled: busy }} disabled={busy}
            onPress={() => setConfirmedQuoteText(value => !value)} style={styles.received}>
            <AppIcon name={confirmedQuoteText ? 'check-square' : 'square'} size={19} color={color.primary} />
            <Text style={[ui.small, ui.grow]}>I checked the extracted quote text against the original. I want to use it for a price comparison.</Text>
          </Pressable>}
          {error && !editing ? <Message text={error} /> : null}
          {!readOnly && !doc.confirmed && <Button label="Discard unconfirmed import" icon="trash-2" tone="destructive"
            disabled={busy || !!editing} onPress={() => void discard()} />}
      </ScrollView>
      {!editing && !readOnly && (!doc.confirmed || changed) && <ActionBar>
          <Button label={doc.confirmed ? 'Save corrections' : quoteTextOnly ? 'Confirm quote text' : doc.kind === 'invoice' ? 'Confirm charges'
            : doc.kind === 'settlement' ? 'Confirm deductions' : 'Confirm document lines'} icon="check"
            disabled={(!rows.length && (!quoteTextOnly || !advancedReview || !confirmedQuoteText)) || !!editing} busy={busy} onPress={() => void confirm()} />
      </ActionBar>}
    </KeyboardAvoidingView>
  </Sheet>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  ledger: { backgroundColor: color.card, borderWidth: 1.5, borderColor: color.outline, borderRadius: 12, overflow: 'hidden' },
  lineRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  rowActions: { flexDirection: 'row', alignItems: 'center', paddingRight: 6 },
  settlementPreview: { paddingHorizontal: 13, paddingBottom: 13 },
  lineWarning: { paddingHorizontal: 16, paddingBottom: 8 },
  originalImage: { width: '100%', height: 300, backgroundColor: color.surfaceContainer, borderRadius: 12 },
  ledgerLine: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingVertical: 13, paddingHorizontal: 13, gap: 8, minHeight: 60 },
  lineContent: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  stackedLine: { flexDirection: 'column', alignItems: 'stretch' },
  lineSummary: { flexShrink: 1, flexGrow: 1, minWidth: 0, gap: 3 },
  lineTitle: { fontFamily: font.semibold, fontSize: 17, lineHeight: 22, color: color.ink },
  amount: { fontFamily: font.uiSans, fontSize: 15, color: color.ink, fontVariant: ['tabular-nums'], flexShrink: 0 },
  inlineAmount: { textAlign: 'right' },
  totalStrip: { backgroundColor: color.primaryContainer },
  totalLabel: { fontFamily: font.semibold, fontSize: 17, color: color.onPrimaryContainer },
  totalAmount: { fontSize: 17, color: color.onPrimaryContainer },
  lineDetails: { gap: 8, paddingHorizontal: 16, paddingTop: 2, paddingBottom: 16 },
  quote: { borderLeftWidth: 2, borderLeftColor: color.primary, paddingLeft: 10, fontFamily: font.regular, color: color.ink, fontSize: 15, lineHeight: 21 },
  received: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  pressed: { opacity: 0.7 },
  empty: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: color.line, paddingVertical: 17, gap: 6 },
  original: { gap: 5 },
  raw: { fontFamily: font.mono, fontSize: 13, lineHeight: 20, color: color.ink },
  option: { minHeight: 48, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 12 },
  selected: { backgroundColor: color.secondaryContainer },
}));
