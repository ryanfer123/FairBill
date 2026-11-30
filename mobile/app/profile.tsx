import { router } from 'expo-router';
import { useNavigation, usePreventRemove } from 'expo-router/react-navigation';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { accountUser, listenAccount, profileIcons, readProfileIcon, updateProfile, type PreferredEvidence, type ProfileIcon } from '../src/cloud-auth';
import { AppIcon } from '../src/icons';
import { CityChoices } from '../src/city-choices';
import { ageFromBirthday, loadCoverageProfile, saveCoverageProfile, type CoverageProfile } from '../src/coverage-profile';
import { CoverageProfileFields } from '../src/coverage-profile-fields';
import { readCity } from '../src/india-cities';
import { Illustration } from '../src/illustrations';
import { ProfileAvatar, profileIconLabels } from '../src/profile-avatar-icons';
import { EvidencePreference, ReviewAlertPreference } from '../src/review-preferences';
import { radius, themedStyles, useFairBillTheme } from '../src/theme';
import { ActionBar, Button, Card, ConfirmationOverlay, IconButton, Input, Message, Screen, SectionHeader } from '../src/ui';

type User = NonNullable<ReturnType<typeof accountUser>>;

function readProfile(user: User) {
  const metadata = user.user_metadata;
  const evidence = metadata?.preferred_evidence;
  return {
    name: typeof metadata?.display_name === 'string' ? metadata.display_name : '',
    city: readCity(metadata?.home_city),
    evidence: (evidence === 'settlement' || evidence === 'policy' ? evidence : 'service_record') as PreferredEvidence,
    icon: readProfileIcon(metadata?.profile_icon),
  };
}

function back() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

function IconPicker({ value, onChange, disabled }: { value: ProfileIcon; onChange: (icon: ProfileIcon) => void; disabled: boolean }) {
  const { color, ui } = useFairBillTheme();
  const { fontScale, width } = useWindowDimensions();
  const styles = useStyles();
  const columns = width >= 345 && fontScale <= 1.2 ? 3 : 2;
  const rows = Array.from({ length: profileIcons.length / columns }, (_, index) =>
    profileIcons.slice(index * columns, (index + 1) * columns));

  return <View accessibilityRole="radiogroup" style={styles.iconRows}>
    {rows.map(row => <View key={row[0]} style={styles.iconRow}>
      {row.map(icon => {
        const checked = value === icon;
        const label = profileIconLabels[icon];
        return <Pressable key={icon} accessible accessibilityLabel={label} accessibilityRole="radio"
          accessibilityState={{ checked, disabled }} disabled={disabled}
          style={({ pressed }) => [styles.iconOption, checked && styles.selectedIcon, pressed && styles.pressedIcon]}
          onPress={() => onChange(icon)}>
          {checked && <View style={styles.selectedMark}>
            <AppIcon name="check" size={13} color={color.onPrimary} />
          </View>}
          <ProfileAvatar icon={icon} size={37} />
          <Text style={[ui.small, styles.iconLabel]}>{label}</Text>
        </Pressable>;
      })}
    </View>)}
  </View>;
}

function ProfileForm({ user, header }: { user: User; header: ReactNode }) {
  const { ui } = useFairBillTheme();
  const styles = useStyles();
  const navigation = useNavigation();
  const [stored, setStored] = useState(() => readProfile(user));
  const [draft, setDraft] = useState(stored);
  const [coverageStored, setCoverageStored] = useState<CoverageProfile>();
  const [coverageDraft, setCoverageDraft] = useState<CoverageProfile>();
  const [coverageError, setCoverageError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [pendingExit, setPendingExit] = useState<(() => void) | null>(null);
  const working = useRef(false);
  const pendingIcon = draft.icon !== stored.icon;
  const profileDirty = pendingIcon || draft.name.trim() !== stored.name || draft.city !== stored.city || draft.evidence !== stored.evidence;
  const coverageDirty = coverageDraft?.birthday !== coverageStored?.birthday ||
    coverageDraft?.ayushman !== coverageStored?.ayushman || coverageDraft?.esi !== coverageStored?.esi;
  const dirty = profileDirty || coverageDirty;

  useEffect(() => {
    let active = true;
    void loadCoverageProfile(user.id).then(details => {
      if (!active) return;
      setCoverageStored(details);
      setCoverageDraft(details);
    }).catch(() => { if (active) setCoverageError(true); });
    return () => { active = false; };
  }, [user.id]);

  usePreventRemove(dirty || saving, ({ data }) => {
    if (working.current) return;
    if (pendingExit) {
      setPendingExit(null);
      return;
    }
    Keyboard.dismiss();
    setPendingExit(() => () => navigation.dispatch(data.action));
  });

  function edit(patch: Partial<typeof draft>) {
    if (working.current) return;
    setDraft(current => ({ ...current, ...patch }));
    setSaved(false);
    setError('');
  }

  async function save() {
    if (working.current || !dirty) return;
    if (coverageDraft?.birthday && ageFromBirthday(coverageDraft.birthday) === undefined) {
      setError('Enter a valid date of birth in DD/MM/YYYY format.');
      return;
    }
    working.current = true;
    setSaving(true);
    setError('');
    try {
      if (profileDirty) {
        const next = readProfile(await updateProfile({ ...draft, accountId: user.id }));
        setStored(next);
        setDraft(next);
      }
      if (coverageDirty && coverageDraft && accountUser()?.id === user.id) {
        await saveCoverageProfile(user.id, coverageDraft);
        setCoverageStored(coverageDraft);
      }
      setSaved(true);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      working.current = false;
      setSaving(false);
    }
  }

  return <View style={ui.grow}>
    <KeyboardAvoidingView style={ui.grow} behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      pointerEvents={pendingExit ? 'none' : 'auto'} accessibilityElementsHidden={!!pendingExit}
      importantForAccessibility={pendingExit ? 'no-hide-descendants' : 'auto'}>
      {header}
      <ScrollView contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
        <Card tone="tonal">
          <View style={styles.identity}>
            <ProfileAvatar icon={draft.icon} size={60} initial={Array.from(stored.name.trim())[0]?.toLocaleUpperCase()} />
            <View style={ui.grow}>
              <Text style={ui.heading}>{stored.name.trim() || 'Your FairBill account'}</Text>
              <Text style={ui.small}>Sign-in email</Text>
              <Text selectable style={ui.body}>{user.email || 'Email unavailable'}</Text>
            </View>
          </View>
        </Card>
        <Card>
          <SectionHeader>Profile icon</SectionHeader>
          <IconPicker value={draft.icon} disabled={saving} onChange={icon => {
            if (icon !== draft.icon) edit({ icon });
          }} />
          {pendingIcon && <Text style={ui.small}>Save profile to apply this icon.</Text>}
        </Card>
        <Card>
          <SectionHeader>Personal details</SectionHeader>
          <Input label="Display name" accessibilityLabel="Display name" value={draft.name}
            onChangeText={name => edit({ name })} maxLength={80} autoCapitalize="words" editable={!saving} />
        </Card>
        <Card>
          <View style={ui.between}>
            <View style={ui.grow}><SectionHeader>Bill review preferences</SectionHeader></View>
            <Illustration name="evidence" size={50} />
          </View>
          <Text style={ui.label}>Preferred city</Text>
          <CityChoices value={draft.city} onChange={city => edit({ city })} disabled={saving} />
          {draft.city && <Button label="Clear preferred city" tone="ghost" disabled={saving} onPress={() => edit({ city: undefined })} />}
          <Text style={ui.small}>FairBill uses this optional preference to start the coverage guide. You can pick a different treatment city there.</Text>
          <EvidencePreference value={draft.evidence} onChange={evidence => edit({ evidence })} disabled={saving} />
          <ReviewAlertPreference accountId={user.id} />
        </Card>
        {coverageDraft && <CoverageProfileFields value={coverageDraft} disabled={saving} onChange={next => {
          if (working.current) return;
          setCoverageDraft(next);
          setSaved(false);
          setError('');
        }} />}
        {coverageError && <Message text="Coverage details could not be loaded from this phone." />}
      </ScrollView>
      <ActionBar>
        {error ? <Message text={error} /> : null}
        {saved && <Text accessibilityLiveRegion="polite" style={ui.body}>Profile saved.</Text>}
        <Button label="Save profile" icon="check" busy={saving} disabled={!dirty} onPress={() => void save()} />
      </ActionBar>
    </KeyboardAvoidingView>
    {pendingExit && <ConfirmationOverlay confirmation={{
      title: 'Discard profile changes?',
      detail: 'Your saved profile stays the same. Edits made here will be lost.',
      keep: 'Keep editing',
      discard: 'Discard changes',
      onKeep: () => setPendingExit(null),
      onDiscard: () => { setPendingExit(null); pendingExit(); },
    }} />}
  </View>;
}

export default function Profile() {
  const { ui } = useFairBillTheme();
  const styles = useStyles();
  const user = useSyncExternalStore(listenAccount, accountUser, accountUser);
  const header = <View style={styles.header}>
    <IconButton label="Back from Profile" icon="arrow-left" onPress={back} />
    <Text accessibilityRole="header" style={[ui.title, ui.grow]}>Profile</Text>
  </View>;
  return <Screen>
    {user ? <ProfileForm key={user.id} user={user} header={header} /> : <>
      {header}
      <ScrollView contentContainerStyle={ui.content}>
        <Card>
          <Text style={ui.body}>Sign in to edit your profile and review preferences.</Text>
          <Button label="Go to sign-in" onPress={() => router.replace('/signin')} />
        </Card>
      </ScrollView>
    </>}
  </Screen>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  iconRows: { gap: 8 },
  iconRow: { flexDirection: 'row', gap: 8 },
  iconOption: {
    flex: 1, minWidth: 0, minHeight: 76, paddingVertical: 8, paddingHorizontal: 4, gap: 3,
    borderWidth: 1, borderColor: color.line, borderRadius: radius.control, backgroundColor: color.card,
    alignItems: 'center', justifyContent: 'center',
  },
  selectedIcon: { borderColor: color.primary, backgroundColor: color.surfaceContainer },
  selectedMark: {
    position: 'absolute', top: 4, right: 4, width: 17, height: 17, borderRadius: 9, backgroundColor: color.primary,
    alignItems: 'center', justifyContent: 'center',
  },
  pressedIcon: { opacity: 0.78 },
  iconLabel: { textAlign: 'center', color: color.ink },
}));
