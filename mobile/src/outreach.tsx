import { useFairBillTheme, themedStyles } from './theme';
import { Illustration } from './illustrations';
import { font } from './typography';
import { AppIcon } from './icons';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Animated from 'react-native-reanimated';
import { quickReveal } from './motion';
import { useDraftReveal } from './draft-reveal';
import { ModelActivity } from './model-activity';
import { requireOptionalNativeModule } from 'expo';
import { KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Action, Draft, Receipt } from './api';
import { accountUser } from './cloud-auth';
import { CityChoices } from './city-choices';
import { HospitalChoices } from './hospital-choices';
import { cityInfo, readCity, type City } from './india-cities';
import { hospitalDirectory } from './india-coverage';
import { hospitalOutreach } from './hospital-outreach';
import { billingSubject, callPaths, emailUrl, matchesApprovedDraft, prepareHandoff, type Handoff } from './outreach-plan';
import { ActionBar, Badge, Button, Card, CurrencyText, Divider, EmptyState, Input, Message, SectionHeader, Sheet } from './ui';

export type SimulationStep = 'start' | 'identity' | 'identity_failed' | 'finish';
const speakerNames = { system: 'Call status', patient: 'Patient', advocate: 'Advocate', billing: 'Billing desk' };
const dialer = Platform.OS === 'android' ? requireOptionalNativeModule<{
  openDialer(number: string): Promise<void>;
}>('FairBillPanel') : null;

function CallGuide({ preview, followUp, letter }: { preview?: () => void; followUp?: () => void; letter?: () => void }) {
  const { ui } = useFairBillTheme();
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<keyof typeof callPaths>();
  const next = outcome ? callPaths[outcome] : undefined;
  return <Card>
    <SectionHeader>Call guide</SectionHeader>
    <Text style={ui.body}>Use your case script, then tell FairBill what happened for a next step.</Text>
    <Button label={open ? 'Hide call guide' : 'Guide me through the call'} icon={open ? 'chevron-up' : 'chevron-down'}
      tone="light" onPress={() => setOpen(value => !value)} />
    {open && <Animated.View entering={quickReveal} style={ui.stack}>
      <Text style={ui.label}>What happened?</Text>
      {Object.entries(callPaths).map(([key, route]) => <Button key={key} label={route.label}
        icon={outcome === key ? 'check' : undefined} tone={outcome === key ? 'light' : 'ghost'}
        onPress={() => setOutcome(key as keyof typeof callPaths)} />)}
      {next && <View style={ui.stack} accessibilityLiveRegion="polite">
        <Divider />
        <Text style={ui.label}>{next.title}</Text>
        <Text style={ui.body}>{next.detail}</Text>
        {outcome === 'documents' && preview && <Button label="Preview redacted evidence" icon="file-text" tone="light" onPress={preview} />}
        {outcome === 'reference' && followUp && <Button label="Plan a billing follow-up" icon="arrow-right" tone="light" onPress={followUp} />}
        {outcome === 'unavailable' && letter && <Button label="Prepare a clarification email" icon="mail" tone="light" onPress={letter} />}
      </View>}
    </Animated.View>}
  </Card>;
}

function Turn({ speaker, patient, children }: { speaker: string; patient?: boolean; children: ReactNode }) {
  const { ui, color } = useFairBillTheme();
  const styles = useStyles();
  return <View style={[styles.turn, patient && styles.patient]}>
    <View style={ui.row}>
      <AppIcon name={patient ? 'user' : 'message-circle'} size={15} color={color.primary} />
      <Text style={ui.label}>{speaker}</Text>
    </View>
    <Text style={ui.body}>{children}</Text>
  </View>;
}

function Transcript({ draft, receipt }: { draft: Draft; receipt: Receipt }) {
  const { ui } = useFairBillTheme();
  const styles = useStyles();
  const pending = receipt.state === 'awaiting_identity';
  const failed = receipt.outcome === 'identity_failed';
  return <View style={ui.stack}>
    {pending && <View style={styles.identity}>
      <Illustration name="identity" size={52} />
      <View style={[ui.grow, ui.stack]}>
        <Text style={ui.label}>Verify your identity with billing</Text>
        <Text style={ui.small}>The advocate waits until you confirm this step.</Text>
      </View>
    </View>}
    <SectionHeader>Call transcript</SectionHeader>
    <Badge tone={pending || failed ? 'amber' : 'green'}>
      {failed ? 'Ended before verification' : receipt.state === 'completed' ? 'Simulation complete' : pending ? 'Identity verification required' : 'Identity verified'}
    </Badge>
    {receipt.turns?.length ? receipt.turns.map((turn, index) => <Turn key={index}
      speaker={speakerNames[turn.speaker]} patient={turn.speaker === 'patient'}>{turn.text}</Turn>) : <>
      <Turn speaker="Billing desk">Please verify your identity.</Turn>
      <Turn speaker="Patient" patient>{pending ? 'Identity verification pending.' : 'Identity verified.'}</Turn>
      {receipt.state === 'completed' && <>
        <Turn speaker="Advocate">{draft.text}</Turn>
        <Turn speaker="Billing desk">The billing desk acknowledged the requests. Reference {receipt.id}.</Turn>
      </>}
    </>}
    {receipt.state === 'completed' && !failed && <Text style={ui.label}>Reference {receipt.id}</Text>}
  </View>;
}

export function Outreach({ action, draft, receipt, approved, busy, error, live = false, animateDraft = false, onDismissError, onClose, onApprove, onAuthorize, onSendApprovedEmail, emailStatus, onWithdrawApproval, onSimulate, onEdit, onPreview, onFollowUp, onLetter }:
  { action: Action; draft?: Draft; receipt?: Receipt; approved: boolean; busy: string; error: string; live?: boolean; animateDraft?: boolean;
    onDismissError: () => void; onClose: () => void; onApprove: () => void;
    onAuthorize?: (draft: Draft) => Promise<void>; onWithdrawApproval?: () => void;
    onSendApprovedEmail?: (draft: Draft, recipient: string) => Promise<void>;
    emailStatus?: 'sending' | 'accepted' | 'rejected' | 'unknown';
    onPreview?: () => void; onFollowUp?: () => void; onLetter?: () => void;
    onSimulate: (step: SimulationStep) => void; onEdit?: (text: string) => Promise<void> }) {
  const { ui } = useFairBillTheme();
  const styles = useStyles();
  const call = action === 'call';
  const preparing = !draft && busy === `draft-${action}`;
  const reveal = useDraftReveal(draft?.text, animateDraft && !approved && !receipt);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [destination, setDestination] = useState('');
  const [city, setCity] = useState<City | undefined>(() => readCity(accountUser()?.user_metadata?.home_city));
  const [choosingCity, setChoosingCity] = useState(!city);
  const [hospital, setHospital] = useState('');
  const [confirmation, setConfirmation] = useState<Handoff>();
  const [opening, setOpening] = useState(false);
  const [handoffError, setHandoffError] = useState('');
  const openingApp = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const campus = city ? hospitalDirectory[city].find(item => item.id === hospital) : undefined;
  const contact = campus ? hospitalOutreach[campus.id]?.[call ? 'phone' : 'email'] : undefined;
  const emailMessage = emailStatus ? {
    sending: 'Checking the email request.',
    accepted: 'The email provider accepted this message.',
    rejected: 'The email provider rejected this message.',
    unknown: 'Email status is unknown. Check before sending another copy.',
  }[emailStatus] : undefined;
  const activeCall = call && !!receipt;
  const pending = receipt?.state === 'awaiting_identity';
  const complete = receipt?.state === 'completed';
  const terminal = complete || receipt?.progress === 'ENDED';
  const canContinue = receipt?.state === 'verified' && !terminal;

  async function saveEdit() {
    try {
      await onEdit?.(text);
      setEditing(false);
    } catch {
      // The route displays the server's message.
    }
  }

  function reviewHandoff() {
    if (!approved || !draft || !live || busy || openingApp.current) return;
    setHandoffError('');
    try { setConfirmation(prepareHandoff(draft, destination)); }
    catch (cause) { setHandoffError((cause as Error).message); }
  }

  async function openPhoneApp() {
    if (!confirmation || !live || busy || openingApp.current) return;
    if (!onAuthorize || !matchesApprovedDraft(approved, draft, confirmation.draft)) {
      setConfirmation(undefined);
      setHandoffError('The approved draft changed. Review the current wording before continuing.');
      return;
    }
    openingApp.current = true;
    setOpening(true);
    setHandoffError('');
    try {
      await onAuthorize(confirmation.draft);
      if (!mounted.current) return;
      try {
        if (!call) await Linking.openURL(emailUrl(confirmation));
        else if (Platform.OS === 'android') {
          if (!dialer?.openDialer) throw new Error('Dialer unavailable');
          await dialer.openDialer(confirmation.target);
        } else await Linking.openURL(`tel:${confirmation.target}`);
        setConfirmation(undefined);
      } catch {
        setHandoffError(call ? 'Your phone could not open the dialer.' : 'Your phone could not open an email app.');
      }
    } catch (cause) {
      if (mounted.current) setHandoffError((cause as Error).message);
    } finally {
      openingApp.current = false;
      if (mounted.current) setOpening(false);
    }
  }

  async function sendApprovedEmail() {
    if (call || !confirmation || openingApp.current || busy || emailStatus || !onSendApprovedEmail) return;
    openingApp.current = true;
    setOpening(true);
    setHandoffError('');
    try {
      await onSendApprovedEmail(confirmation.draft, confirmation.target);
      if (mounted.current) setConfirmation(undefined);
    } catch (cause) {
      if (mounted.current) setHandoffError((cause as Error).message);
    } finally {
      openingApp.current = false;
      if (mounted.current) setOpening(false);
    }
  }

  const title = confirmation ? call ? 'Confirm phone number' : 'Confirm email draft'
    : call ? live ? 'Billing call script' : 'Three-way call plan' : 'Clarification letter';
  return <Sheet title={title} onClose={() => {
    if (openingApp.current) return;
    if (confirmation) { setConfirmation(undefined); setHandoffError(''); }
    else onClose();
  }}>
    <KeyboardAvoidingView style={ui.grow} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView key={confirmation ? 'confirm' : 'draft'} keyboardShouldPersistTaps="handled" contentContainerStyle={ui.content}>
      {!live && <Badge tone="amber">Simulated outreach</Badge>}
      {error ? <Message text={error} onClose={onDismissError} /> : null}
      {handoffError ? <Message text={handoffError} onClose={() => setHandoffError('')} /> : null}
      {emailMessage && <Text style={ui.body} accessibilityLiveRegion="polite">{emailMessage}</Text>}
      {confirmation ? <>
        <Card tone="tonal">
          <SectionHeader>{call ? 'Number to open in Phone' : 'Address to open in Mail'}</SectionHeader>
          <Text style={ui.label} selectable>{confirmation.target}</Text>
          {contact?.value === confirmation.target && <Text style={ui.small}>{campus?.name} · {contact.desk}</Text>}
          {!call && <Text style={ui.small}>Subject · {billingSubject}</Text>}
          <Text style={ui.body}>{call ? 'Review the number. You choose whether to dial from the phone app.'
            : 'Check the recipient and wording. Your email app opens a draft for you to send.'}</Text>
        </Card>
        {!call && <Card>
          <SectionHeader>Exact approved message</SectionHeader>
          <CurrencyText selectable style={ui.body}>{confirmation.draft.text}</CurrencyText>
        </Card>}
      </> : preparing ? <Card tone="tonal">
        <SectionHeader>{call ? 'Preparing the call script' : 'Preparing the clarification letter'}</SectionHeader>
        <ModelActivity label="Using your confirmed bill and findings" />
      </Card> : !draft ? <EmptyState>The draft for this revision is unavailable. Close this view and prepare a new draft.</EmptyState>
        : activeCall && receipt ? <Transcript draft={draft} receipt={receipt} /> : <>
          <Card tone="tonal">
            <View style={ui.row}>
              <Illustration name={call ? 'identity' : 'letter'} size={42} />
              <View style={ui.grow}>
                <SectionHeader>{call ? 'What to ask on the call' : 'Review the exact letter'}</SectionHeader>
                <Text style={ui.small}>{!live && receipt ? 'Recorded in simulation' : approved ? 'Exact wording approved' : 'Draft for this case revision'}</Text>
              </View>
            </View>
          </Card>
          <Card>
            {editing ? <Input value={text} onChangeText={setText} label="Exact letter text"
              accessibilityLabel="Exact letter text" multiline maxLength={18000} style={styles.editor} />
              : <>
                {reveal.revealing && <Button label="Show full draft" tone="ghost" onPress={reveal.showFull} />}
                <CurrencyText selectable={!reveal.revealing} importantForAccessibility={reveal.revealing ? 'no' : 'auto'}
                  style={[ui.body, styles.exact, !call && styles.letter]}>{reveal.text ?? draft.text}</CurrencyText>
              </>}
            {onEdit && !receipt && !editing && <>
              <Divider />
              <Button label="Edit letter" icon="edit-2" tone="ghost" disabled={!!busy || reveal.revealing}
                onPress={() => { setText(draft.text); setEditing(true); }} />
            </>}
            {editing && <Text style={ui.small}>Saving new wording requires a new approval.</Text>}
          </Card>
          {!approved && !editing && <Text style={ui.body}>{live
            ? 'Read the draft before approving it. Approval alone doesn’t contact billing.'
            : 'Approval applies to this exact wording and case revision.'}</Text>}
          {live && call && !reveal.revealing && <CallGuide preview={onPreview} followUp={onFollowUp} letter={onLetter} />}
          {live && approved && !editing && <Card>
            <SectionHeader>{call ? 'Find a hospital number' : 'Find a hospital email'}</SectionHeader>
            {city && <Button label={choosingCity ? 'Keep this city' : `Treatment city · ${cityInfo(city).name}`}
              icon="chevron-down" tone="ghost" onPress={() => setChoosingCity(show => !show)} />}
            {choosingCity && <CityChoices value={city} onChange={next => {
              if (next !== city) { setHospital(''); setDestination(''); }
              setCity(next);
              setChoosingCity(false);
            }} />}
            {city && <HospitalChoices key={city} city={city} value={hospital} onChange={next => {
              if (next !== hospital) setDestination('');
              setHospital(next);
            }} />}
            {contact ? <>
              <Text selectable style={ui.label}>{contact.value}</Text>
              <Text style={ui.small}>{contact.desk}. Ask this office to direct your enquiry to billing if needed.</Text>
              <Button label={call ? 'Use this number' : 'Use this address'} tone="light" icon="check"
                onPress={() => { setDestination(contact.value); setHandoffError(''); }} />
              <Button label="Open official contact source" tone="ghost" icon="external-link" onPress={() => {
                void Linking.openURL(contact.source).catch(() => setHandoffError('The official contact page could not open.'));
              }} />
            </> : campus && <>
              <Text style={ui.small}>{call ? 'There is no verified number for this campus in FairBill.' : 'There is no verified email for this campus in FairBill.'}</Text>
              <Button label="Open hospital’s official source" tone="ghost" icon="external-link" onPress={() => {
                void Linking.openURL(campus.source.url).catch(() => setHandoffError('The official contact page could not open.'));
              }} />
            </>}
            <Input label={call ? 'Billing phone number' : 'Billing email address'} value={destination}
              onChangeText={setDestination} keyboardType={call ? 'phone-pad' : 'email-address'}
              autoCapitalize="none" autoCorrect={false} maxLength={call ? 30 : 320} />
            <Text style={ui.small}>{call ? 'You can use the number printed on your bill.'
              : 'You can enter a billing address from your bill. Confirm the right inbox before sharing medical details.'}</Text>
            {onWithdrawApproval && <Button label="Withdraw approval" tone="ghost" disabled={!!busy}
              onPress={() => { setDestination(''); onWithdrawApproval(); }} />}
          </Card>}
          {!live && receipt && <Card tone="tonal">
            <Text style={ui.label}>Reference {receipt.id}</Text>
            <Text style={ui.body}>The simulated handoff was recorded in the case timeline.</Text>
          </Card>}
        </>}
    </ScrollView>
    {draft && !terminal && <ActionBar>
      {confirmation ? <>
        <Button label={call ? 'Confirm and open Phone' : 'Confirm and open Mail'} icon={call ? 'phone' : 'mail'}
          busy={opening} disabled={!!busy || opening || emailStatus === 'accepted' || emailStatus === 'unknown' || emailStatus === 'sending'}
          onPress={() => void openPhoneApp()} />
        {!call && onSendApprovedEmail && !emailStatus && <Button label="Send approved email"
          icon="send" tone="light" busy={opening} disabled={!!busy || opening} onPress={() => void sendApprovedEmail()} />}
        <Button label="Back to draft" tone="ghost" disabled={opening} onPress={() => { setConfirmation(undefined); setHandoffError(''); }} />
      </> : editing ? <>
        <Button label="Save letter edits" icon="check" busy={busy === 'edit-letter'}
          disabled={!text.trim() || text === draft.text || !!busy} onPress={() => void saveEdit()} />
        <Button label="Cancel edit" tone="ghost" disabled={!!busy} onPress={() => setEditing(false)} />
      </> : !approved ? <Button label="Approve exact wording" icon="check"
        busy={busy === 'approve'} disabled={!!busy || reveal.revealing} onPress={onApprove} />
        : live ? <Button label={call ? 'Review phone number' : 'Review email and recipient'} icon={call ? 'phone' : 'mail'}
          disabled={!!busy || !destination.trim()} onPress={reviewHandoff} />
        : !receipt ? <Button label={call ? 'Start simulated call' : 'Simulate sending letter'}
          icon={call ? 'phone-call' : 'send'} busy={busy === 'simulation'} disabled={!!busy} onPress={() => onSimulate('start')} />
          : activeCall && <>
            {pending && <Button label="I verified my identity" icon="user-check" busy={!!busy} onPress={() => onSimulate('identity')} />}
            {pending && receipt?.progress && <Button label="I couldn’t verify" tone="ghost" disabled={!!busy}
              onPress={() => onSimulate('identity_failed')} />}
            <Button label="Continue the call" icon="arrow-right" disabled={!canContinue || !!busy} busy={!!busy && !pending}
              onPress={() => onSimulate('finish')} />
          </>}
    </ActionBar>}
    </KeyboardAvoidingView>
  </Sheet>;
}

const useStyles = themedStyles(({ color, ui }) => StyleSheet.create({
  turn: { padding: 15, borderRadius: 16, borderWidth: 1, borderColor: color.line, backgroundColor: color.card, gap: 6 },
  patient: { marginLeft: 22, borderColor: 'transparent', backgroundColor: color.secondaryContainer },
  identity: { ...ui.row, padding: 12, borderRadius: 16, backgroundColor: color.tertiaryContainer },
  letter: { fontFamily: font.editorial, fontSize: 20, lineHeight: 26 },
  exact: { color: color.ink },
  editor: { minHeight: 200 },
}));
