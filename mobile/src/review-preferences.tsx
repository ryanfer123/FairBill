import { useEffect, useState } from 'react';
import { AppState, Linking, PermissionsAndroid, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { accountUser, type PreferredEvidence } from './cloud-auth';
import { AppIcon } from './icons';
import { Illustration, type IllustrationName } from './illustrations';
import { cities, cityInfo, type City } from './india-cities';
import { nativeBillChecks, type ReviewAlertStatus } from './native-bill-checks';
import { alertOwner } from './review-alerts';
import { radius, themedStyles, useFairBillTheme } from './theme';
import { Button, Divider } from './ui';

const documents: { value: PreferredEvidence; art: IllustrationName; label: string; detail: string }[] = [
  { value: 'service_record', art: 'confirm', label: 'Service record', detail: 'A lab order or care record showing what was provided.' },
  { value: 'settlement', art: 'balance', label: 'Insurance settlement', detail: 'A statement showing what insurance paid or deducted.' },
  { value: 'policy', art: 'packet', label: 'Insurance policy', detail: 'The terms that explain what your plan covers.' },
];

export function PreferredCity({ value, onChange, disabled }: {
  value?: City; onChange: (value?: City) => void; disabled: boolean;
}) {
  const { ui, color } = useFairBillTheme();
  const styles = useStyles();
  const [expanded, setExpanded] = useState(false);
  const city = value ? cityInfo(value) : undefined;
  const options = [...cities, { id: undefined, name: 'No preferred city', state: '' }];

  return <View style={ui.stack}>
    <Text style={ui.label}>Preferred city</Text>
    <View style={styles.cityGroup}>
      <Pressable accessibilityRole="button"
        accessibilityLabel={city ? `Preferred city, ${city.name}` : 'Choose preferred city'}
        accessibilityState={{ expanded, disabled }} disabled={disabled}
        onPress={() => setExpanded(open => !open)}
        style={({ pressed }) => [styles.cityTrigger, pressed && styles.pressed]}>
        <Illustration name="location" size={49} />
        <View style={styles.copy}>
          <Text style={ui.label}>{city?.name ?? 'Choose a city'}</Text>
          <Text style={ui.small}>{city?.state ?? 'Optional'}</Text>
        </View>
        <View importantForAccessibility="no" style={expanded && styles.flipped}>
          <AppIcon name="chevron-down" color={color.primary} size={21} />
        </View>
      </Pressable>
      {expanded && <View accessibilityRole="radiogroup" accessibilityLabel="Preferred city options">
        {options.map(item => {
          const checked = value === item.id;
          return <Pressable key={item.id ?? 'none'} accessibilityRole="radio"
            accessibilityLabel={item.state && item.state !== item.name ? `${item.name}, ${item.state}` : item.name}
            accessibilityState={{ checked, disabled }} disabled={disabled}
            onPress={() => { onChange(item.id); setExpanded(false); }}
            style={({ pressed }) => [styles.cityOption, checked && styles.selected, pressed && styles.pressed]}>
            <View style={styles.copy}>
              <Text style={ui.label}>{item.name}</Text>
              {!!item.state && item.state !== item.name && <Text style={ui.small}>{item.state}</Text>}
            </View>
            {checked && <View style={styles.radioSelected}><AppIcon name="check" color={color.onPrimary} size={15} /></View>}
          </Pressable>;
        })}
      </View>}
    </View>
    <Text style={ui.small}>This is the starting city for hospital assistance. You can change it for a specific bill.</Text>
  </View>;
}

export function EvidencePreference({ value, onChange, disabled }: {
  value: PreferredEvidence; onChange: (value: PreferredEvidence) => void; disabled: boolean;
}) {
  const { color, ui } = useFairBillTheme();
  const styles = useStyles();
  return <View style={ui.stack}>
    <Text style={ui.label}>Preferred supporting document</Text>
    <Text style={ui.small}>FairBill suggests this document first when you add evidence to a case.</Text>
    <View accessibilityRole="radiogroup" style={styles.options}>
      {documents.map(item => {
        const checked = value === item.value;
        return <Pressable key={item.value} accessibilityRole="radio" accessibilityLabel={item.label}
          accessibilityHint={item.detail} accessibilityState={{ checked, disabled }} disabled={disabled}
          onPress={() => onChange(item.value)}
          style={({ pressed }) => [styles.row, checked && styles.selected, pressed && styles.pressed]}>
          <Illustration name={item.art} size={46} />
          <View style={styles.copy}>
            <Text style={ui.label}>{item.label}</Text>
            <Text style={ui.small}>{item.detail}</Text>
          </View>
          {checked ? <View style={styles.radioSelected}><AppIcon name="check" color={color.onPrimary} size={15} /></View>
            : <View style={styles.radio} />}
        </Pressable>;
      })}
    </View>
  </View>;
}

export function ReviewAlertPreference({ accountId }: { accountId: string }) {
  const { ui, color } = useFairBillTheme();
  const styles = useStyles();
  const native = nativeBillChecks?.reviewAlertStatus ? nativeBillChecks : undefined;
  const [status, setStatus] = useState<ReviewAlertStatus>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    async function read() {
      try {
        const result = await native?.reviewAlertStatus(await alertOwner(accountId));
        if (active) setStatus(result);
      } catch { if (active) setNotice('Could not load the alert setting.'); }
    }
    if (!native) return;
    void read();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void read();
    });
    return () => { active = false; subscription.remove(); };
  }, [accountId, native]);

  if (!native) return null;
  const enabled = status === 'on' || status === 'blocked';

  async function toggle() {
    if (!native || busy) return;
    setBusy(true);
    setNotice('');
    try {
      const owner = await alertOwner(accountId);
      if (!enabled && Number(Platform.Version) >= 33) {
        const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          setNotice('Allow FairBill notifications in Android Settings to receive alerts.');
        }
      }
      if (accountUser()?.id === accountId) setStatus(await native.setReviewAlerts(owner, !enabled));
    } catch {
      setNotice('Could not update alerts. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <View style={ui.stack}>
    <Divider />
    <Pressable accessibilityRole="switch" accessibilityLabel="Bill review alerts"
      accessibilityHint="Get notified on this phone after confirming a bill if FairBill finds a charge to check."
      accessibilityState={{ checked: enabled, disabled: busy || status === undefined }}
      disabled={busy || status === undefined} onPress={() => void toggle()}
      style={({ pressed }) => [styles.row, enabled && styles.selected, pressed && styles.pressed]}>
      <Illustration name="alert" size={46} />
      <View style={styles.copy}>
        <Text style={ui.label}>Bill review alerts</Text>
        <Text style={ui.small}>{status === 'blocked' ? 'Blocked in Android' : enabled ? 'On for this phone' : 'Off'}</Text>
      </View>
      <View style={[styles.track, enabled && styles.trackOn]}>
        <View style={[styles.thumb, enabled && styles.thumbOn]}>
          {enabled && <AppIcon name="check" color={color.primary} size={12} />}
        </View>
      </View>
    </Pressable>
    <Text style={ui.small}>After you confirm a bill, FairBill can check it on your phone and alert you if it finds something to review. Alerts contain no bill details.</Text>
    {status === 'blocked' && <Button label="Open Android notification settings" tone="light" onPress={() => {
      void Linking.openSettings().catch(() => setNotice('Open Android Settings to manage FairBill notifications.'));
    }} />}
    {!!notice && <Text accessibilityLiveRegion="polite" style={ui.small}>{notice}</Text>}
  </View>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  options: { gap: 8 },
  cityGroup: { borderWidth: 1, borderColor: color.outline, borderRadius: radius.control, backgroundColor: color.card, overflow: 'hidden' },
  cityTrigger: { minHeight: 65, padding: 8, paddingEnd: 13, gap: 10, flexDirection: 'row', alignItems: 'center' },
  cityOption: { minHeight: 52, paddingHorizontal: 14, paddingVertical: 7, gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: color.line, flexDirection: 'row', alignItems: 'center' },
  flipped: { transform: [{ rotate: '180deg' }] },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 64, padding: 9,
    borderWidth: 1, borderColor: color.line, borderRadius: radius.control, backgroundColor: color.card },
  selected: { borderColor: color.primary, backgroundColor: color.primaryContainer },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  pressed: { opacity: 0.75 },
  radio: { width: 21, height: 21, borderWidth: 1.5, borderColor: color.outline, borderRadius: 11 },
  radioSelected: { width: 21, height: 21, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: color.primary },
  track: { width: 40, height: 25, borderRadius: 13, borderWidth: 1, borderColor: color.outline, padding: 3, justifyContent: 'center' },
  trackOn: { backgroundColor: color.primary, borderColor: color.primary, alignItems: 'flex-end' },
  thumb: { width: 17, height: 17, borderRadius: 9, backgroundColor: color.outline, alignItems: 'center', justifyContent: 'center' },
  thumbOn: { backgroundColor: color.onPrimary },
}));
