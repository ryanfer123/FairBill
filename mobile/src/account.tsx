import { useFairBillTheme, themedStyles } from './theme';
import { Illustration } from './illustrations';
import { AppIcon, type IconName } from './icons';
import { font } from './typography';
import { BillReviewSteps } from './first-run';
import { AppearanceChoices } from './appearance';
import { ReviewArt } from './review-art';
import { NativePanel } from './native-panel';
import { GuestReview } from './guest-review';
import Constants from 'expo-constants';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewProps } from 'react-native';
import { ConnectionStatus } from './connection';
import { configureInvite, forgetCase, hostedBuild, request } from './api';
import { clearCaseGoal } from './case-goal';
import { accountUser, cloudBuild, confirmSignInLink, requestSignInCode, restoreAccount, signOutAccount, verifySignInCode } from './cloud-auth';
import { Button, Card, Divider, IconButton, Input, Mark, Message, Screen, SectionHeader, Sheet } from './ui';

const privacyUrl: string | undefined = Constants.expoConfig?.extra?.fairbillPrivacyUrl;
const appVersion = Constants.expoConfig?.version;

export function SignIn({ restoring }: { restoring: boolean }) {
  const { ui } = useFairBillTheme();
  const [email, setEmail] = useState('');
  const [destination, setDestination] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(restoring);
  const [settings, setSettings] = useState(false);
  const [guest, setGuest] = useState(false);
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

  return <Screen>
    <KeyboardAvoidingView style={ui.grow} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
        <View style={ui.between}><Mark size={48} /><IconButton label="Settings" icon="settings" onPress={() => setSettings(true)} /></View>
        <View style={ui.between}>
          <View style={[ui.grow, ui.stack]}>
            <Text accessibilityRole="header" style={ui.title}>Sign in</Text>
            <Text style={ui.body}>Continue your bill reviews with an email code or sign-in link.</Text>
          </View>
          <Illustration name="signin" size={62} />
        </View>
        {error ? <Message text={error} onClose={() => setError('')} /> : null}
        {restoring ? <Button label="Restore session" icon="refresh-cw" busy={busy} onPress={() => void run(restoreAccount)} /> : <Card>
          <SectionHeader>{destination ? 'Check your email' : 'Sign in with email'}</SectionHeader>
          {destination ? <>
            <Text style={ui.body}>Open the sign-in link on this phone, or enter the code if your email includes one. We sent it to {destination}.</Text>
            <Input label="Email code" accessibilityLabel="Email code" value={code}
              onChangeText={(value) => setCode(value.replace(/\D/g, ''))} keyboardType="number-pad"
              autoComplete="one-time-code" maxLength={10} editable={!busy} />
            <Button label="Verify code" icon="arrow-right" busy={busy} disabled={code.length < 6}
              onPress={() => void run(() => verifySignInCode(destination, code))} />
            <Button label="Send a new email" tone="ghost" disabled={busy} onPress={() => void run(send)} />
            <Button label="Use a different email" tone="ghost" disabled={busy} onPress={() => { setDestination(''); setError(''); }} />
          </> : <>
            <Input label="Email address" accessibilityLabel="Email address" value={email} onChangeText={setEmail}
              autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" editable={!busy} />
            <Button label="Send sign-in email" icon="mail" busy={busy} onPress={() => void run(send)} />
          </>}
        </Card>}
        <Button label="Review on this device" tone="light" icon="receipt" onPress={() => setGuest(true)} />
        {privacyUrl && <Button label="Privacy notice" tone="ghost" onPress={() => void run(() => Linking.openURL(privacyUrl))} />}
      </ScrollView>
    </KeyboardAvoidingView>
    {settings && <AccountSettings onClose={() => setSettings(false)} />}
    {guest && <GuestReview onClose={() => setGuest(false)} />}
  </Screen>;
}

const panelTitles = { main: 'Settings', management: 'Account management', appearance: 'Appearance', help: 'Help with a bill', whatsNew: 'What’s new', about: 'About FairBill', status: 'Service status', delete: 'Delete your account', invite: 'Tester access' };

const releaseChanges = [
  { title: 'Preview your appearance', detail: 'See Light, Dark and System before you choose. The top bar also aligns with the screen below.' },
  { title: 'A new look for Scan a bill', detail: 'A larger camera icon makes the scan button easier to spot.' },
  { title: 'Clearer case cards', detail: 'See which bills are ready for review or complete, with matching document artwork.' },
  { title: 'Smoother case filters', detail: 'Swipe actions stay hidden when you switch between All, In review and Reviewed.' },
  { title: 'See what FairBill is doing', detail: 'The import screen keeps the document in view and tells you when it’s preparing, reading, or extracting lines.' },
  { title: 'Get back to the source', detail: 'Open the original image or extracted text from the top of the charge review.' },
  { title: 'New review illustrations', detail: 'A casebook marks an empty case list, a calendar marks Timeline, and stacked documents mark Evidence.' },
];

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
    }
    await signOutAccount(deleteAccount);
  }

  function show(next: keyof typeof panelTitles) {
    setError('');
    setConfirmation('');
    setPanel(next);
  }

  const content = <KeyboardAvoidingView style={ui.grow} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView key={panel} onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={[ui.content, clearance != null && { paddingBottom: clearance }]} keyboardShouldPersistTaps="handled">
      {error ? <Message text={error} /> : null}
      {panel === 'delete' && <Card>
        <Text style={ui.body}>This permanently deletes your account, saved cases and uploaded bills.</Text>
        <Input label="Type DELETE to confirm" accessibilityLabel="Type DELETE to confirm" value={confirmation}
          onChangeText={setConfirmation} autoCapitalize="characters" autoCorrect={false} editable={!busy} />
        <Button label="Permanently delete account" icon="trash-2" busy={busy} disabled={confirmation !== 'DELETE'}
          onPress={() => void run(() => endSession(true))} />
      </Card>}
      {panel === 'main' && <>
        {embedded && <Text accessibilityRole="header" style={settings.title}>Settings</Text>}
        {user && onProfile && <View style={settings.group}>
          <SettingRow label="Profile" icon="user" disabled={busy} onPress={onProfile} />
        </View>}
        <View style={settings.group}>
          <SettingRow label="Appearance" icon="settings" disabled={busy} onPress={() => show('appearance')} />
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
      {panel === 'management' && user && <View style={settings.group}>
        <SettingRow label="Sign out" icon="log-out" disabled={busy} onPress={() => void run(() => endSession(false))} />
        <Divider />
        <SettingRow label="Delete account" icon="trash-2" danger disabled={busy} onPress={() => show('delete')} />
      </View>}
      {panel === 'help' && <Card>
        <SectionHeader>Review a bill</SectionHeader>
        <BillReviewSteps detailed />
        {cloudBuild && <><Divider /><Text style={ui.body}>FairBill uses the internet to sign in, save cases, and review documents.</Text></>}
      </Card>}
      {panel === 'status' && <ConnectionStatus />}
      {panel === 'whatsNew' && <>
        {!!appVersion && <NativePanel stage="Android preview" title={`Version ${appVersion}`} detail="A clearer path from scanning to checking charges." />}
        <Card>
        {releaseChanges.map(({ title, detail }, index) => <View key={title} style={ui.stack}>
          {index > 0 && <Divider />}
          <Text accessibilityRole="header" style={ui.label}>{title}</Text>
          {title === 'New review illustrations' && <View style={settings.reviewArtwork}>
            <ReviewArt name="casebook" />
            <ReviewArt name="calendar" />
            <ReviewArt name="evidence" />
          </View>}
          <Text style={ui.body}>{detail}</Text>
        </View>)}
        </Card>
      </>}
      {panel === 'about' && <Card>
        <Mark size={44} />
        <SectionHeader>FairBill</SectionHeader>
        {!!appVersion && <Text style={ui.small}>Version {appVersion}</Text>}
        <Text style={ui.body}>Review hospital charges and collect the evidence you want to share with billing.</Text>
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
      {panel !== 'main' && <Button label={panel === 'delete' ? 'Cancel' : 'Back to settings'} tone="ghost" disabled={busy} onPress={() => show(panel === 'delete' ? 'management' : 'main')} />}
    </ScrollView>
    </KeyboardAvoidingView>;

  if (embedded && panel === 'main') return content;
  return <Sheet title={panelTitles[panel]} onClose={() => {
    if (busy) return;
    if (panel === 'delete') show('management');
    else if (embedded) show('main');
    else onClose();
  }}>{content}</Sheet>;
}

const useSettings = themedStyles(({ color }) => StyleSheet.create({
  title: { color: color.ink, fontFamily: font.display, fontSize: 31, lineHeight: 38 },
  group: { backgroundColor: color.card, borderWidth: 1, borderColor: color.outline, borderRadius: 12, overflow: 'hidden' },
  row: { minHeight: 54, paddingHorizontal: 16, paddingVertical: 12, gap: 14, alignItems: 'center', flexDirection: 'row' },
  reviewArtwork: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  pressed: { opacity: 0.62 },
}));
