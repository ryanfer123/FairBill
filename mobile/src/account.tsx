import { useFairBillTheme, themedStyles } from './theme';
import { AppIcon, type IconName } from './icons';
import { font } from './typography';
import { BillReviewSteps } from './first-run';
import { BillTutorial, BillTutorialArt } from './bill-tutorial';
import { AppearanceChoices } from './appearance';
import { ReviewDisplayChoices } from './review-display';
import { GuestReview } from './guest-review';
import Constants from 'expo-constants';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewProps } from 'react-native';
import { ConnectionStatus } from './connection';
import { configureInvite, forgetCase, hostedBuild, request } from './api';
import { clearCaseGoal } from './case-goal';
import { clearCoverageProfile } from './coverage-profile';
import { Illustration } from './illustrations';
import { ProfileAvatar } from './profile-avatar-icons';
import Animated from 'react-native-reanimated';
import { quickReveal, surfaceReveal } from './motion';
import { accountUser, cloudBuild, confirmSignInLink, readProfileIcon, requestSignInCode, restoreAccount, signOutAccount, verifySignInCode } from './cloud-auth';
import { Button, Card, Divider, IconButton, Input, LoadingState, Mark, Message, Screen, SectionHeader, Sheet } from './ui';

const privacyUrl: string | undefined = Constants.expoConfig?.extra?.fairbillPrivacyUrl;
const appVersion = Constants.expoConfig?.version;

export function SignIn({ restoring }: { restoring: boolean }) {
  const { ui } = useFairBillTheme();
  const styles = useSettings();
  const [email, setEmail] = useState('');
  const [destination, setDestination] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(restoring);
  const [settings, setSettings] = useState(false);
  const [guest, setGuest] = useState(false);
  const [tutorial, setTutorial] = useState(false);
  const pending = useRef(false);

  async function run(action: () => Promise<unknown>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (cause) { setError((cause as Error).message); }
    finally { pending.current = false; setBusy(false); }
  }

  useEffect(() => {
    const callback = ({ url }: { url: string }) => {
      if (/^fairbill:\/\/signin(?:[?#]|$)/.test(url)) void run(() => confirmSignInLink(url));
    };
    const listener = Linking.addEventListener('url', callback);
    if (restoring) void run(async () => {
      const url = await Linking.getInitialURL();
      if (url && /^fairbill:\/\/signin(?:[?#]|$)/.test(url)) {
        try { await confirmSignInLink(url); return; }
        catch (cause) { await restoreAccount(); throw cause; }
      }
      await restoreAccount();
    });
    return () => listener.remove();
  }, [restoring]);

  async function send() {
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error('Enter a valid email address.');
    await requestSignInCode(value);
    setCode('');
    setDestination(value);
  }

  if (restoring && busy) return <Screen>
    <View style={styles.launchActions}><IconButton label="Settings" icon="settings" onPress={() => setSettings(true)} /></View>
    <ScrollView contentContainerStyle={[ui.content, styles.launchContent]}>
      <Animated.View entering={surfaceReveal} style={styles.launchBrand}>
        <Mark size={88} />
        <Text accessibilityRole="header" style={ui.title}>FairBill</Text>
      </Animated.View>
      <View style={styles.launchStatus}>
        <LoadingState label="Opening FairBill" detail="Restoring your session." />
      </View>
    </ScrollView>
    {settings && <AccountSettings onClose={() => setSettings(false)} />}
  </Screen>;

  return <Screen>
    <KeyboardAvoidingView style={ui.grow} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
        <View style={ui.between}>
          <View style={ui.row}><Mark size={38} /><Text style={ui.label}>FairBill</Text></View>
          <IconButton label="Settings" icon="settings" onPress={() => setSettings(true)} />
        </View>
        <View style={ui.stack}>
          {!destination && !restoring && <BillTutorialArt />}
          <Text accessibilityRole="header" style={ui.title}>{restoring ? 'Continue to FairBill' : destination ? 'Check your email' : 'Sign in to FairBill'}</Text>
          {!destination && !restoring && <Text style={ui.body}>Use an email code to keep your bill reviews in one place.</Text>}
        </View>
        {error ? <Message text={error} onClose={() => setError('')} /> : null}
        {restoring ? <Button label="Restore session" icon="refresh-cw" busy={busy} onPress={() => void run(restoreAccount)} /> : <Card>
          {destination ? <>
            <Text style={ui.body}>We sent a sign-in code to {destination}. Enter the code or open the link from that email on this phone.</Text>
            <Input label="Email code" accessibilityLabel="Email code" value={code}
              onChangeText={(value) => setCode(value.replace(/\D/g, ''))} keyboardType="number-pad"
              autoComplete="one-time-code" maxLength={10} editable={!busy} autoFocus onSubmitEditing={() => {
                if (!busy && code.length >= 6) void run(() => verifySignInCode(destination, code));
              }} />
            <Button label="Verify code" icon="arrow-right" busy={busy} disabled={code.length < 6}
              onPress={() => void run(() => verifySignInCode(destination, code))} />
            <Button label="Send a new email" tone="ghost" disabled={busy} onPress={() => void run(send)} />
            <Button label="Use a different email" tone="ghost" disabled={busy} onPress={() => { setDestination(''); setError(''); }} />
          </> : <>
            <Input label="Email address" accessibilityLabel="Email address" value={email} onChangeText={setEmail}
              autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" editable={!busy}
              returnKeyType="go" onSubmitEditing={() => { if (!busy) void run(send); }} />
            <Button label="Send sign-in email" icon="mail" busy={busy} onPress={() => void run(send)} />
          </>}
        </Card>}
        {!destination && !restoring && <Card tone="tonal">
          <SectionHeader>Before you sign in</SectionHeader>
          <Button label="Try a bill review" tone="light" icon="arrow-right" onPress={() => setTutorial(true)} />
          <Button label="Review on this device" tone="ghost" icon="receipt" onPress={() => setGuest(true)} />
        </Card>}
        {privacyUrl && <Button label="Privacy notice" tone="ghost" onPress={() => void run(() => Linking.openURL(privacyUrl))} />}
      </ScrollView>
    </KeyboardAvoidingView>
    {settings && <AccountSettings onClose={() => setSettings(false)} />}
    {guest && <GuestReview onClose={() => setGuest(false)} />}
    {tutorial && <BillTutorial onClose={() => setTutorial(false)} />}
  </Screen>;
}

const panelTitles = { main: 'Settings', management: 'Account management', appearance: 'Appearance', reviewDisplay: 'Review view', help: 'Help with a bill', contacts: 'Useful contacts', tutorial: 'Try a bill review', whatsNew: 'What’s new', about: 'About FairBill', status: 'Service status', delete: 'Delete your account', signOut: 'Sign out', invite: 'Tester access' };

const usefulContacts = [
  { title: 'IRDAI Bima Bharosa', number: '155255', purpose: 'Insurance complaints after contacting your insurer', action: 'Official IRDAI contacts', url: 'https://bimabharosa.irdai.gov.in/Home/CallCenter' },
  { title: 'Ayushman Bharat PM-JAY', number: '14555', purpose: 'Government health cover and participating hospital questions', action: 'PM-JAY grievance portal', url: 'https://cgrms.pmjay.gov.in/' },
  { title: 'National Consumer Helpline', number: '1915', purpose: 'Guidance on consumer complaints about a bill or service', action: 'Consumer Helpline portal', url: 'https://consumerhelpline.gov.in/public/' },
] as const;

const assistantTools = [
  { title: 'Read a scan', icon: 'scan-bill', tone: 'blue', detail: 'Straighten the image or use the detailed reader.' },
  { title: 'Review charges', icon: 'check-square', tone: 'lavender', detail: 'Prioritize a verified billing question.' },
  { title: 'Find evidence', icon: 'folder', tone: 'action', detail: 'Suggest the next supporting document.' },
] as const;

const releaseHighlights = [
  { title: 'Correct rupee symbol', icon: 'check', tone: 'action', detail: 'Insurance difference badges show ₹ in the review and the calculation.' },
  { title: 'Check insurance deductions', icon: 'shield', tone: 'blue', detail: 'See whether the deduction on a final insurer statement matches the claimed and admitted amounts. Tap to see the calculation and source.' },
  { title: 'Compare medicine pack prices', icon: 'file-text', tone: 'lavender', detail: 'FairBill counts tablets in clearly labelled packs and strips when it finds a matching official price.' },
  { title: 'See how the net payable adds up', icon: 'check', tone: 'action', detail: 'Review the bill total and advance paid side by side with the printed net payable.' },
] as const;

function AssistantArchitecture() {
  const { color, ui } = useFairBillTheme();
  const styles = useSettings();
  return <Card>
    <View style={styles.modelHub}>
      <View style={styles.hubIcon}><AppIcon name="layers" size={26} color={color.accentInk} /></View>
      <View style={styles.modelBody}>
        <Text accessibilityRole="header" style={[ui.label, { color: color.accentInk }]}>FairBill Gemma E2B</Text>
        <Text style={[ui.small, { color: color.accentInk }]}>Chooses a tool on your phone</Text>
      </View>
    </View>
    <View style={styles.modelTools}>
      {assistantTools.map(({ title, icon, tone, detail }) => <View key={title} style={styles.modelBranch}>
        <View style={styles.modelConnector} />
        <View style={styles.modelTool}>
          <View style={[styles.toolIcon, { backgroundColor: color[tone] }]}><AppIcon name={icon} size={21} color={color.accentInk} /></View>
          <View style={styles.modelBody}>
            <Text accessibilityRole="header" style={ui.label}>{title}</Text>
            <Text style={ui.small}>{detail}</Text>
          </View>
        </View>
      </View>)}
    </View>
    <View style={styles.verifiedResult}>
      <AppIcon name="shield" size={24} color={color.primary} />
      <View style={styles.modelBody}>
        <Text accessibilityRole="header" style={ui.label}>FairBill verifies the result</Text>
        <Text style={ui.small}>Code checks amounts and evidence. You approve outreach.</Text>
      </View>
    </View>
  </Card>;
}

function ReleaseNotes() {
  const { color, ui } = useFairBillTheme();
  const styles = useSettings();
  const [showAssistant, setShowAssistant] = useState(false);
  return <>
    <Card tone="tonal">
      <View style={styles.releaseIntro}>
        <Mark size={46} />
        <View style={styles.modelBody}>
          {!!appVersion && <Text style={ui.kicker}>Version {appVersion}</Text>}
          <Text accessibilityRole="header" style={ui.heading}>Clearer billing checks</Text>
        </View>
      </View>
    </Card>
    <Card>
      <SectionHeader>In this update</SectionHeader>
      {releaseHighlights.map(({ title, icon, tone, detail }, index) => <View key={title} style={ui.stack}>
        {index > 0 && <Divider />}
        <View style={styles.releaseRow}>
          <View style={[styles.toolIcon, { backgroundColor: color[tone] }]} accessible={false}>
            <AppIcon name={icon} size={21} color={color.accentInk} />
          </View>
          <View style={styles.modelBody}>
            <Text accessibilityRole="header" style={ui.label}>{title}</Text>
            <Text style={ui.small}>{detail}</Text>
          </View>
        </View>
      </View>)}
    </Card>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: showAssistant }}
      onPress={() => setShowAssistant(open => !open)}
      style={({ pressed }) => [styles.group, styles.row, pressed && styles.pressed]}>
      <AppIcon name="layers" size={21} color={color.primary} />
      <Text style={[ui.label, ui.grow]}>How the on-device assistant works</Text>
      <AppIcon name={showAssistant ? 'chevron-down' : 'chevron-right'} size={18} color={color.primary} />
    </Pressable>
    {showAssistant && <Animated.View entering={quickReveal}><AssistantArchitecture /></Animated.View>}
  </>;
}

function SettingRow({ label, icon, onPress, disabled, danger = false, external = false }:
  { label: string; icon: IconName; onPress: () => void; disabled: boolean; danger?: boolean; external?: boolean }) {
  const { color, ui } = useFairBillTheme();
  const settings = useSettings();
  const tint = danger ? color.danger : color.primary;
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
    accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [settings.row, pressed && settings.pressed]}>
    <AppIcon name={icon} size={21} color={tint} />
    <Text style={[ui.label, ui.grow, danger && { color: tint }]}>{label}</Text>
    <AppIcon name={external ? 'external-link' : 'chevron-right'} size={16} color={tint} />
  </Pressable>;
}

export function AccountSettings({ onClose, onArchive, onInvite, onProfile, embedded = false, onScroll, clearance }: { onArchive?: () => void; onScroll?: ScrollViewProps['onScroll']; clearance?: number; onClose: () => void; onInvite?: () => void; onProfile?: () => void; embedded?: boolean }) {
  const { ui, color } = useFairBillTheme();
  const settings = useSettings();
  const [panel, setPanel] = useState<keyof typeof panelTitles>('main');
  const [confirmation, setConfirmation] = useState('');
  const [invite, setInvite] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const user = accountUser();

  async function run(action: () => Promise<unknown>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try { await action(); } catch (cause) {
      setError((cause as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function endSession(deleteAccount: boolean) {
    if (deleteAccount) {
      await forgetCase();
      await request<void>('/account', { method: 'DELETE' });
      await clearCaseGoal().catch(() => undefined);
      if (user) await clearCoverageProfile(user.id).catch(() => undefined);
    }
    await signOutAccount(deleteAccount);
  }

  function show(next: keyof typeof panelTitles) {
    setError('');
    setConfirmation('');
    setPanel(next);
  }

  const accountAction = panel === 'delete' || panel === 'signOut';
  const name = user?.user_metadata?.display_name?.trim();

  const content = <KeyboardAvoidingView style={ui.grow} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView key={panel} onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={[ui.content, clearance != null && { paddingBottom: clearance }]} keyboardShouldPersistTaps="handled">
      {error ? <Message text={error} /> : null}
      {panel === 'delete' && <Card>
        <Illustration name="account-delete" size={58} />
        <SectionHeader>Delete your FairBill data</SectionHeader>
        <Text style={ui.body}>This permanently deletes your account, saved cases and uploaded bills.</Text>
        <Input label="Type DELETE to confirm" accessibilityLabel="Type DELETE to confirm" value={confirmation}
          onChangeText={setConfirmation} autoCapitalize="characters" autoCorrect={false} editable={!busy} />
        <Button label="Permanently delete account" icon="trash-2" tone="destructive" busy={busy} disabled={confirmation !== 'DELETE'}
          onPress={() => void run(() => endSession(true))} />
      </Card>}
      {panel === 'signOut' && <Card>
        <Illustration name="signin" size={58} />
        <SectionHeader>Sign out of this phone?</SectionHeader>
        <Text style={ui.body}>Your cases stay in your account. Use an email code when you want to sign back in.</Text>
        <Button label="Sign out of this phone" icon="log-out" busy={busy} onPress={() => void run(() => endSession(false))} />
      </Card>}
      {panel === 'main' && <>
        {embedded && <Text accessibilityRole="header" style={settings.title}>Settings</Text>}
        {user && onProfile && <View style={settings.group}>
          <SettingRow label="Profile" icon="user" disabled={busy} onPress={onProfile} />
        </View>}
        <View style={settings.group}>
          <SettingRow label="Appearance" icon="settings" disabled={busy} onPress={() => show('appearance')} />
          <Divider /><SettingRow label="Review view" icon="layers" disabled={busy} onPress={() => show('reviewDisplay')} />
        </View>
        {onArchive && <View style={ui.stack}>
          <SectionHeader>Case library</SectionHeader>
          <View style={settings.group}>
            <SettingRow label="Archived cases" icon="archive" disabled={busy} onPress={onArchive} />
          </View>
        </View>}
        <View style={ui.stack}>
          <SectionHeader>Help &amp; information</SectionHeader>
          <View style={settings.group}>
            <SettingRow label="What’s new" icon="layers" disabled={busy} onPress={() => show('whatsNew')} /><Divider />
            <SettingRow label="Help with a bill" icon="message-circle" disabled={busy} onPress={() => show('help')} /><Divider />
            <SettingRow label="Useful contacts" icon="phone" disabled={busy} onPress={() => show('contacts')} /><Divider />
            <SettingRow label="Service status" icon="alert-circle" disabled={busy} onPress={() => show('status')} /><Divider />
            <SettingRow label="About FairBill" icon="file-text" disabled={busy} onPress={() => show('about')} />
            {hostedBuild && <><Divider /><SettingRow label="Tester access" icon="key" disabled={busy} onPress={() => show('invite')} /></>}
          </View>
        </View>
        {(privacyUrl || user) && <View style={ui.stack}>
          <SectionHeader>Account &amp; privacy</SectionHeader>
          <View style={settings.group}>
            {privacyUrl && <SettingRow label="Privacy notice" icon="shield" external disabled={busy} onPress={() => void run(() => Linking.openURL(privacyUrl))} />}
            {!!privacyUrl && user && <Divider />}
            {user && <SettingRow label="Account management" icon="lock" disabled={busy} onPress={() => show('management')} />}
          </View>
        </View>}
      </>}
      {panel === 'appearance' && <AppearanceChoices />}
      {panel === 'reviewDisplay' && <ReviewDisplayChoices />}
      {panel === 'management' && user && <>
        <Card tone="tonal">
          <View style={settings.identity}>
            <ProfileAvatar icon={readProfileIcon(user.user_metadata?.profile_icon)} size={60}
              initial={Array.from(name || '')[0]?.toLocaleUpperCase()} />
            <View style={ui.grow}>
              <Text style={ui.heading}>{name || 'Your FairBill account'}</Text>
              <Text style={ui.small}>Sign-in email</Text>
              <Text style={ui.body} selectable>{user.email || 'Email unavailable'}</Text>
            </View>
          </View>
        </Card>
        <Card>
          <View style={ui.between}>
            <View style={ui.grow}><SectionHeader>Sign-in on this phone</SectionHeader></View>
            <Illustration name="signin" size={48} />
          </View>
          <Text style={ui.body}>Sign out here and return to your saved cases when you sign back in.</Text>
          <Button label="Sign out" icon="log-out" tone="light" disabled={busy} onPress={() => show('signOut')} />
        </Card>
        <Card>
          <View style={ui.between}>
            <View style={ui.grow}><SectionHeader>Delete your account</SectionHeader></View>
            <Illustration name="account-delete" size={48} />
          </View>
          <Text style={ui.body}>Permanently remove your account, cases and uploaded bills.</Text>
          <View style={settings.group}>
            <SettingRow label="Delete account" icon="trash-2" danger disabled={busy} onPress={() => show('delete')} />
          </View>
        </Card>
      </>}
      {panel === 'help' && <Card>
        <SectionHeader>Review a bill</SectionHeader>
        <BillReviewSteps detailed />
        <Button label="Try a bill review" icon="arrow-right" tone="light" onPress={() => show('tutorial')} />
        {cloudBuild && <><Divider /><Text style={ui.body}>FairBill uses the internet to sign in, save cases, and review documents.</Text></>}
      </Card>}
      {panel === 'contacts' && <>
        <Card tone="tonal">
          <View style={ui.between}>
            <View style={ui.grow}><SectionHeader>Hospital billing desk</SectionHeader></View>
            <Illustration name="receipt" size={48} />
          </View>
          <Text style={ui.body}>Use the number on your bill or the hospital’s official website. Ask for an itemised copy or a reference for your question.</Text>
        </Card>
        {usefulContacts.map(contact => <Card key={contact.title}>
          <SectionHeader>{contact.title}</SectionHeader>
          <Text style={ui.body}>{contact.purpose}</Text>
          <View style={settings.contactNumber}>
            <AppIcon name="phone" size={16} color={color.primary} />
            <Text style={ui.label} selectable accessibilityLabel={`Helpline ${contact.number}`}>{contact.number}</Text>
          </View>
          <Button label={contact.action} icon="external-link" tone="light" disabled={busy}
            onPress={() => void run(() => Linking.openURL(contact.url))} />
        </Card>)}
      </>}
      {panel === 'status' && <ConnectionStatus />}
      {panel === 'whatsNew' && <ReleaseNotes />}
      {panel === 'about' && <Card>
        <Mark size={44} />
        <SectionHeader>FairBill</SectionHeader>
        {!!appVersion && <Text style={ui.small}>Version {appVersion}</Text>}
        <Text style={ui.body}>Review hospital charges and collect the evidence you want to share with billing.</Text>
        <Button label="See what’s new" icon="arrow-right" tone="light" onPress={() => show('whatsNew')} />
      </Card>}
      {panel === 'invite' && <Card>
        <Input label="Tester invite code" accessibilityLabel="Tester invite code" value={invite} onChangeText={setInvite}
          autoCapitalize="none" secureTextEntry editable={!busy} />
        <Button label="Verify invite" icon="check" busy={busy} onPress={() => void run(async () => {
          await configureInvite(invite);
          onInvite?.();
          onClose();
        })} />
      </Card>}
      {panel !== 'main' && <Button label={accountAction ? 'Cancel' : 'Back to settings'} tone="ghost"
        disabled={busy} onPress={() => show(accountAction ? 'management' : 'main')} />}
    </ScrollView>
    </KeyboardAvoidingView>;

  if (embedded && panel === 'main') return content;
  if (panel === 'tutorial') return <BillTutorial onClose={() => show('help')} />;
  return <Sheet title={panelTitles[panel]} onClose={() => {
    if (busy) return;
    if (accountAction) show('management');
    else if (embedded) show('main');
    else onClose();
  }}>{content}</Sheet>;
}

const useSettings = themedStyles(({ color }) => StyleSheet.create({
  launchActions: { alignItems: 'flex-end', paddingHorizontal: 16, paddingVertical: 8 },
  launchContent: { flexGrow: 1, justifyContent: 'center', gap: 26 },
  launchBrand: { alignItems: 'center', gap: 9 },
  launchStatus: { alignSelf: 'center', width: '100%', maxWidth: 280 },
  title: { color: color.ink, fontFamily: font.display, fontSize: 31, lineHeight: 38 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  contactNumber: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7,
    borderRadius: 8, backgroundColor: color.surfaceContainer, paddingHorizontal: 10, paddingVertical: 6 },
  group: { backgroundColor: color.card, borderWidth: 1, borderColor: color.outline, borderRadius: 12, overflow: 'hidden' },
  row: { minHeight: 54, paddingHorizontal: 16, paddingVertical: 12, gap: 14, alignItems: 'center', flexDirection: 'row' },
  modelHub: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 10, borderWidth: 1,
    borderColor: color.outline, borderRadius: 10, backgroundColor: color.mint },
  hubIcon: { padding: 7, borderRadius: 8, borderWidth: 1, borderColor: color.accentInk },
  modelBody: { flex: 1, gap: 2 },
  modelTools: { marginLeft: 16, borderLeftWidth: 1, borderColor: color.outline, gap: 6, marginTop: -10, paddingTop: 10 },
  modelBranch: { flexDirection: 'row', alignItems: 'center' },
  modelConnector: { width: 12, borderTopWidth: 1, borderColor: color.outline },
  modelTool: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 7,
    borderWidth: 1, borderColor: color.line, borderRadius: 8 },
  toolIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  verifiedResult: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 8,
    backgroundColor: color.primaryContainer },
  releaseIntro: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  releaseRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  pressed: { opacity: 0.62 },
}));
