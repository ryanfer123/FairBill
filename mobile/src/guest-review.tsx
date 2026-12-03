import Animated from 'react-native-reanimated';
import { quickReveal } from './motion';
import { ModelActivity } from './model-activity';
import { useEffect, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Checkbox } from 'react-native-paper';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { getBackend, money, parseRupees, request, type Case } from './api';
import { chooseDeviceTool } from './device-orchestrator';
import type { LedgerTool } from './workflow-tools';
import { accountUser } from './cloud-auth';
import { pickDocument, readInvoicePhoto, removePhotoCache, supportsLocalPhotoRead, type PickedDocument } from './document-picker';
import { maxGuestAmount, maxGuestLines, readGuestCharges, type GuestCharge as Charge } from './guest-photo';
import { radius, themedStyles, useFairBillTheme } from './theme';
import { Button, Card, CurrencyText, Divider, IconButton, Input, Message, SectionHeader, Sheet } from './ui';

const storageKey = 'fairbill_device_ledger_v1';
type Ledger = { id: string; rows: Charge[]; invoiceTotal: number | null; transferOwner?: string };

function amount(value: string): number | null {
  const paise = parseRupees(value);
  if (paise !== null && paise > maxGuestAmount) throw new Error('Enter an amount up to ₹1,00,00,000.00.');
  return paise;
}

export function GuestReview({ onClose, onAdopted }: {
  onClose: () => void;
  onAdopted?: (caseData: Case) => void;
}) {
  const { ui } = useFairBillTheme();
  const styles = useGuestStyles();
  const { width, fontScale } = useWindowDimensions();
  const compactRows = width / fontScale < 340;
  const [ledger, setLedger] = useState<Ledger>();
  const [coordinated, setCoordinated] = useState<{ ledger: Ledger; tool?: LedgerTool; checking: boolean }>();
  const [ready, setReady] = useState(false);
  const [supportsAdoption, setSupportsAdoption] = useState(false);
  const [description, setDescription] = useState('');
  const [units, setUnits] = useState('');
  const [charge, setCharge] = useState('');
  const [invoiceTotal, setInvoiceTotal] = useState('');
  const [consent, setConsent] = useState(false);
  const [manual, setManual] = useState(false);
  const [editing, setEditing] = useState<number>();
  const [reading, setReading] = useState(false);
  const [photoConfirmed, setPhotoConfirmed] = useState(false);
  const [preview, setPreview] = useState<NonNullable<ReturnType<typeof readGuestCharges>>>();
  const [photo, setPhoto] = useState<PickedDocument>();
  const [viewPhoto, setViewPhoto] = useState(false);
  const [remove, setRemove] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const owner = onAdopted ? accountUser()?.id : undefined;
  const locked = !!ledger?.transferOwner;
  const rows = ledger?.rows ?? [];
  const total = rows.reduce((sum, row) => sum + row.amount, 0);
  const signature = (row: Charge) => JSON.stringify([row.description.toLowerCase(), row.units, row.amount]);
  const repeated = new Set(rows.map(signature)).size < rows.length;
  const mismatch = ledger?.invoiceTotal != null && ledger.invoiceTotal !== total;
  const activeChoice = coordinated?.ledger === ledger ? coordinated : undefined;
  const recommended = activeChoice?.tool ?? (mismatch ? 'ledger_total' : repeated ? 'ledger_repeat' : undefined);

  useEffect(() => {
    if (!ledger || locked || !mismatch || !repeated) return;
    let alive = true;
    setCoordinated({ ledger, checking: true });
    void chooseDeviceTool(['ledger_total', 'ledger_repeat']).then(tool => {
      if (alive) setCoordinated({ ledger, checking: false, tool: tool === 'ledger_total' || tool === 'ledger_repeat' ? tool : undefined });
    });
    return () => { alive = false; };
  }, [ledger, locked, mismatch, repeated]);

  useEffect(() => {
    let current = true;
    void SecureStore.getItemAsync(storageKey).then((value) => {
      if (!current || !value) return;
      const saved = JSON.parse(value) as Ledger;
      if (!Array.isArray(saved.rows) || typeof saved.id !== 'string') throw new Error('On-device review could not be read.');
      setLedger(saved);
      setInvoiceTotal(saved.invoiceTotal == null ? '' : (saved.invoiceTotal / 100).toFixed(2));
    }).catch(() => {
      if (current) setError('The on-device review could not be read.');
    }).finally(() => {
      if (current) setReady(true);
    });
    return () => { current = false; };
  }, []);

  useEffect(() => () => { if (photo) removePhotoCache(photo); }, [photo]);

  useEffect(() => {
    if (!owner) return;
    let current = true;
    void getBackend().then((backend) => {
      if (current) setSupportsAdoption(backend.guestAdoption === true);
    }).catch(() => undefined);
    return () => { current = false; };
  }, [owner]);

  async function run(action: () => Promise<void>) {
    if (!ready || working.current) return;
    working.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (cause) { setError((cause as Error).message); }
    finally { working.current = false; setBusy(false); }
  }

  async function save(next: Ledger) {
    const value = JSON.stringify(next);
    if (encodeURIComponent(value).replace(/%[A-F0-9]{2}/g, '.').length > (next.transferOwner ? 1800 : 1720)) {
      throw new Error('Use shorter descriptions to fit this device review.');
    }
    await SecureStore.setItemAsync(storageKey, value);
    setLedger(next);
    setConsent(false);
  }

  function currentLedger() {
    return ledger ?? { id: Crypto.randomUUID(), rows: [], invoiceTotal: null };
  }

  function addCharge() {
    void run(async () => {
      const name = description.trim().replace(/\s+/g, ' ');
      const count = Number(units.trim());
      const paise = amount(charge);
      if (!name || paise === null || !/^\d{1,4}$/.test(units.trim()) || count < 1) {
        throw new Error('Enter a description, a whole quantity and a line amount.');
      }
      const current = preview ?? currentLedger();
      if (editing === undefined && current.rows.length >= maxGuestLines) throw new Error('An on-device review can hold up to 15 charges.');
      const row = { description: name, units: count, amount: paise };
      const next = editing === undefined ? [...current.rows, row] : current.rows.map((item, index) => index === editing ? row : item);
      if (preview) {
        setPreview({ ...preview, rows: next });
        setPhotoConfirmed(false);
      } else {
        await save({ ...currentLedger(), rows: next });
      }
      cancelEdit();
    });
  }

  function cancelEdit() {
    setManual(false);
    setEditing(undefined);
    setDescription('');
    setUnits('');
    setCharge('');
  }

  function editCharge(row: Charge, index: number) {
    setEditing(index);
    setDescription(row.description);
    setUnits(String(row.units));
    setCharge((row.amount / 100).toFixed(2));
    setManual(true);
  }

  function removeCharge(index: number) {
    const next = (preview?.rows ?? rows).filter((_, position) => index !== position);
    if (preview) {
      if (!next.length) {
        setPreview(undefined);
        setViewPhoto(true);
        setManual(true);
      } else {
        setPreview({ ...preview, rows: next });
      }
      setPhotoConfirmed(false);
    } else {
      void run(() => save({ ...currentLedger(), rows: next }));
    }
  }

  const editor = <View style={[ui.stack, styles.editor]}>
    <Input label="Charge description" value={description} onChangeText={setDescription} maxLength={72} disabled={busy || !ready} />
    <Input label="Quantity" value={units} onChangeText={setUnits} keyboardType="number-pad" maxLength={4} disabled={busy || !ready} />
    <Input label="Line amount (₹)" value={charge} onChangeText={setCharge} keyboardType="decimal-pad" disabled={busy || !ready} />
    <Button label={editing === undefined ? 'Add charge' : 'Save charge'} icon="check" disabled={busy || !ready} onPress={addCharge} />
    <Button label="Cancel editing" tone="ghost" disabled={busy} onPress={cancelEdit} />
  </View>;

  function chargeRows(items: Charge[]) {
    return items.map((row, index) => <View key={index} style={ui.stack}>
      {index > 0 && <Divider />}
      <View style={[styles.charge, compactRows && styles.chargeCompact]}>
        <View style={styles.chargeCopy}>
          <Text style={ui.label}>{row.description}</Text>
          <View style={styles.amountLine}>
            <Text style={ui.small}>{row.units} {row.units === 1 ? 'unit' : 'units'}</Text>
            <CurrencyText style={[ui.money, styles.amount]}>{money(row.amount)}</CurrencyText>
          </View>
        </View>
        {!locked && <View style={styles.actions}>
          <IconButton label={`Edit charge ${index + 1}`} icon="edit-2" disabled={busy || manual}
            onPress={() => editCharge(row, index)} />
          <IconButton label={`Remove charge ${index + 1}`} icon="trash-2" disabled={busy || manual}
            onPress={() => removeCharge(index)} />
        </View>}
      </View>
      {manual && editing === index && editor}
    </View>);
  }

  function readPhoto(method: 'camera' | 'image-file') {
    if (locked || rows.length || ledger?.invoiceTotal != null) return;
    void run(async () => {
      const asset = await pickDocument(method);
      if (!asset) return;
      setReading(true);
      let keep = false;
      try {
        const text = await readInvoicePhoto(asset.uri);
        let result: ReturnType<typeof readGuestCharges>;
        try { result = readGuestCharges(text); }
        catch (cause) { setError((cause as Error).message); }
        if (!result) setError(previous => previous || 'FairBill could not fill in the charges. You can enter them from the photo or try another image.');
        setPhotoConfirmed(false);
        setViewPhoto(false);
        setPhoto(asset);
        setPreview(result);
        keep = true;
      } finally {
        if (!keep) removePhotoCache(asset);
        setReading(false);
      }
    });
  }

  function closePhoto() {
    setPreview(undefined);
    setPhoto(undefined);
    setPhotoConfirmed(false);
    setViewPhoto(false);
    cancelEdit();
  }

  function transfer() {
    if (!ledger || !owner || !consent || !supportsAdoption || (locked && ledger.transferOwner !== owner)) return;
    void run(async () => {
      const bound = { ...ledger, transferOwner: owner };
      await save(bound);
      const adopted = await request<Case>('/guest-reviews/adopt', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guest_id: ledger.id, owner_id: owner, rows, invoice_total: ledger.invoiceTotal, consent: true }),
      });
      if (accountUser()?.id !== owner) throw new Error('Your account changed. Return to the same account to finish this transfer.');
      await SecureStore.deleteItemAsync(storageKey);
      setLedger(undefined);
      onAdopted?.(adopted);
    });
  }

  if (locked && ledger?.transferOwner !== owner) return <Sheet title="On-device review" onClose={onClose}>
    <View style={ui.content}>
      <Text style={ui.body}>Sign in to the account that started this transfer to finish it.</Text>
      <Button label="Close on-device review" onPress={onClose} />
    </View>
  </Sheet>;

  if (photo && !viewPhoto) return <Sheet title="Check photo charges" onClose={() => { if (!busy) closePhoto(); }}>
    <ScrollView contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
      <Card>
        <Image source={{ uri: photo.uri }} style={{ width: '100%', height: 190 }} resizeMode="contain"
          accessibilityLabel="Original bill photo" />
        <Text style={ui.body}>Compare these lines with your photo. Only the charges and printed total are saved on this phone.</Text>
      </Card>
      {preview && <Card>
        <SectionHeader>Charges read from your photo</SectionHeader>
        {chargeRows(preview.rows)}
        {manual && editing === undefined && editor}
        {!manual && preview.rows.length < maxGuestLines && <Button label="Add a missing charge"
          icon="plus" tone="ghost" disabled={busy} onPress={() => setManual(true)} />}
        <CurrencyText style={ui.label}>{preview.invoiceTotal === null ? 'Check and enter the printed total separately.'
          : `Printed total read: ${money(preview.invoiceTotal)}`}</CurrencyText>
      </Card>}
      {error && <Message text={error} />}
      {preview && <><Checkbox.Item label="I checked the rupee amounts and looked for missing charges."
        status={photoConfirmed ? 'checked' : 'unchecked'} disabled={busy || manual} onPress={() => setPhotoConfirmed(value => !value)} />
      <Button label="Use these charges" icon="check" busy={busy} disabled={!photoConfirmed || busy || manual} onPress={() => void run(async () => {
        await save({ ...currentLedger(), ...preview });
        setInvoiceTotal(preview.invoiceTotal == null ? '' : (preview.invoiceTotal / 100).toFixed(2));
        closePhoto();
      })} /></>}
      {!preview && <Button label="Enter charges from photo" icon="file-text" tone="ghost" disabled={busy} onPress={() => {
        setPreview(undefined);
        setViewPhoto(true);
        setManual(true);
        setError('');
      }} />}
      <Button label="Discard photo" icon="x" tone="light" disabled={busy} onPress={closePhoto} />
    </ScrollView>
  </Sheet>;

  return <Sheet title="On-device review" onClose={() => { if (!busy) onClose(); }}>
    <ScrollView contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
      <Text style={ui.body}>Check the charges and total on this phone. Share them with your account only if you choose to transfer the review.</Text>
      {viewPhoto && photo && <Card>
        <Image source={{ uri: photo.uri }} style={{ width: '100%', height: 190 }} resizeMode="contain"
          accessibilityLabel="Original bill photo" />
        <Button label="Close photo" tone="ghost" icon="x" onPress={closePhoto} disabled={busy} />
      </Card>}
      {!photo && !locked && supportsLocalPhotoRead && !rows.length && ledger?.invoiceTotal == null && <Card tone="tonal">
        <SectionHeader>Review a bill photo</SectionHeader>
        {reading ? <ModelActivity label="Reading the bill on this phone" /> : <>
          <Button label="Scan a bill" icon="camera" disabled={!ready || busy} onPress={() => readPhoto('camera')} />
          <Button label="Choose a bill photo" icon="file-text" tone="light" disabled={!ready || busy} onPress={() => readPhoto('image-file')} />
        </>}
      </Card>}
      {error ? <Message text={error} /> : null}
      <Card>
        <SectionHeader>Bill charges</SectionHeader>
        {chargeRows(rows)}
        {!locked && (manual && editing === undefined ? editor
          : !manual && <Button label={rows.length ? 'Add another charge' : 'Enter a charge manually'} icon="plus" tone="light"
            disabled={busy || !ready} onPress={() => setManual(true)} />)}
      </Card>
      {!locked && recommended && <Card>
        <Text style={ui.small}>{activeChoice?.tool ? 'Suggested by the on-device assistant' : 'Based on the charges entered'}</Text>
        {activeChoice?.checking && <ModelActivity label="Comparing the checks on your phone" />}
        <Animated.View key={recommended} entering={quickReveal} style={ui.stack}>
        <SectionHeader>{recommended === 'ledger_total' ? 'Check the printed total' : 'Compare the matching entries'}</SectionHeader>
        <Text style={ui.body}>{recommended === 'ledger_total'
          ? 'The entered charges add up to a different amount. Look for discounts, deposits or charges you have yet to enter.'
          : 'Two entered lines have the same description, quantity and amount. Compare them with the original bill.'}</Text>
        </Animated.View>
      </Card>}
      <Card>
        <SectionHeader>Compare totals</SectionHeader>
        <CurrencyText style={ui.label}>{`Charges entered: ${money(total)}`}</CurrencyText>
        {!locked && <>
          <Input label="Total printed on the bill (₹)" value={invoiceTotal} onChangeText={setInvoiceTotal}
            keyboardType="decimal-pad" disabled={busy || !ready} />
          <Button label="Save printed total" tone="light" disabled={busy || !ready}
            onPress={() => void run(() => save({ ...currentLedger(), invoiceTotal: amount(invoiceTotal) }))} />
        </>}
        {ledger?.invoiceTotal != null && <CurrencyText style={ui.body}>
          {`Printed total: ${money(ledger.invoiceTotal)} · Difference: ${money(ledger.invoiceTotal - total)}`}
        </CurrencyText>}
      </Card>
      {owner && rows.length > 0 && <Card>
        <SectionHeader>Transfer to your account</SectionHeader>
        {supportsAdoption ? <>
            <Checkbox.Item label="I agree to upload the charges and printed total to my signed-in account."
              status={consent ? 'checked' : 'unchecked'} onPress={() => setConsent(!consent)} disabled={busy} />
            <Button label={locked ? 'Retry account transfer' : 'Transfer to my account'} icon="upload" onPress={transfer} disabled={!consent} busy={busy} />
          </> : <Text style={ui.body}>Transfer becomes available with a compatible server connection.</Text>}
      </Card>}
      {ledger && (remove ? <Card>
        <Text style={ui.body}>Remove the on-device ledger from this phone?</Text>
        <Button label="Remove on-device ledger" tone="destructive" disabled={busy} onPress={() => void run(async () => {
          await SecureStore.deleteItemAsync(storageKey);
          setLedger(undefined);
          setInvoiceTotal('');
          setConsent(false);
          setRemove(false);
        })} />
        <Button label="Keep ledger" tone="ghost" disabled={busy} onPress={() => setRemove(false)} />
      </Card> : <Button label="Clear on-device review" tone="ghost" disabled={busy} onPress={() => setRemove(true)} />)}
    </ScrollView>
  </Sheet>;
}

const useGuestStyles = themedStyles(({ color }) => StyleSheet.create({
  charge: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3 },
  chargeCompact: { flexDirection: 'column', alignItems: 'stretch' },
  chargeCopy: { flex: 1, minWidth: 0, gap: 6 },
  amountLine: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  amount: { flexShrink: 0 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  editor: { padding: 12, borderRadius: radius.control, backgroundColor: color.surfaceContainer },
}));
