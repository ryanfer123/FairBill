import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Appearance, Platform, Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import * as SecureStore from 'expo-secure-store';
import { useFairBillTheme, themedStyles, radius } from './theme';
import { Message } from './ui';
import { AppIcon } from './icons';
import { NativeArt, type ArtLayer } from './native-art';

type Preference = 'system' | 'light' | 'dark';
const key = 'fairbill_appearance_v1';

function parsePreference(value: unknown): Preference {
  return value === 'light' || value === 'dark' ? value : 'system';
}

function applyNativePreference(value: Preference) {
  if (Platform.OS === 'android' || Platform.OS === 'ios') {
    Appearance.setColorScheme(value === 'system' ? 'unspecified' : value);
  }
}

export function useStoredAppearance() {
  const [preference, setPreference] = useState<Preference>('system');
  const [ready, setReady] = useState(false);
  const systemScheme = useColorScheme();
  useEffect(() => {
    let active = true;
    void SecureStore.getItemAsync(key).catch(() => null).then(value => {
      if (!active) return;
      const stored = parsePreference(value);
      applyNativePreference(stored);
      setPreference(stored);
      setReady(true);
    });
    return () => { active = false; };
  }, []);

  async function update(value: Preference) {
    if (value === preference) return;
    await SecureStore.setItemAsync(key, value);
    applyNativePreference(value);
    setPreference(value);
  }

  return { preference, ready, update, dark: (preference === 'system' ? systemScheme : preference) === 'dark' };
}

const AppearanceSettings = createContext<Pick<ReturnType<typeof useStoredAppearance>, 'preference' | 'update'> | null>(null);
export const AppearanceSettingsProvider = AppearanceSettings.Provider;
const buttons = [
  { value: 'system', label: 'System', detail: 'Matches this device' },
  { value: 'light', label: 'Light', detail: 'Warm paper background' },
  { value: 'dark', label: 'Dark', detail: 'True-black background' },
] as const;

function ThemeThumbnail({ preference }: { preference: Preference }) {
  const { color } = useFairBillTheme();
  const light = '#F6F2E5';
  const ink = '#21271F';
  const white = '#E8E8E8';
  const mint = '#B9E9A2';
  const screen = 'M10 13h64q5 0 5 5v42q0 5-5 5H10q-5 0-5-5V18q0-5 5-5z';
  const layers: ArtLayer[] = [
    { path: screen, fill: preference === 'dark' ? '#000000' : light },
    ...(preference === 'system' ? [{ path: 'M42 13h32q5 0 5 5v42q0 5-5 5H42z', fill: '#000000' }] : []),
    { path: screen, stroke: color.outline, strokeWidth: 2 },
  ];
  if (preference !== 'dark') layers.push(
    { path: 'M13 23h16m-16 9h21', stroke: ink, strokeWidth: 2.4 },
    { path: preference === 'system' ? 'M13 42h22v11H13z' : 'M13 42h58v11H13z', fill: mint, stroke: ink, strokeWidth: 1.6 },
  );
  if (preference !== 'light') layers.push(
    { path: preference === 'system' ? 'M49 23h16m-16 9h20' : 'M13 23h16m-16 9h21', stroke: white, strokeWidth: 2.4 },
    { path: preference === 'system' ? 'M49 42h22v11H49z' : 'M13 42h58v11H13z', fill: '#222222', stroke: mint, strokeWidth: 1.6 },
  );
  if (NativeArt) return <NativeArt layers={layers} style={{ width: 72, height: 63 }}
    accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none" />;
  return <Svg width={72} height={63} viewBox="0 0 84 78" accessible={false} importantForAccessibility="no-hide-descendants">
    {layers.map(({ path, fill, stroke, strokeWidth }, i) => <Path key={i} d={path} fill={fill ?? 'none'}
      stroke={stroke ?? 'none'} strokeWidth={strokeWidth} strokeLinecap="round" />)}
  </Svg>;
}

export function AppearanceChoices() {
  const settings = useContext(AppearanceSettings);
  const { color, ui } = useFairBillTheme();
  const styles = useStyles();
  const writing = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  if (!settings) return null;

  async function select(value: Preference) {
    if (!settings || value === settings.preference || writing.current) return;
    writing.current = true;
    setSaving(true);
    setError(false);
    try { await settings.update(value); }
    catch { setError(true); }
    finally { writing.current = false; setSaving(false); }
  }

  return <View style={ui.stack}>
    {buttons.map(({ value, label, detail }) => {
      const checked = settings.preference === value;
      return <Pressable key={value} accessibilityRole="radio" accessibilityLabel={label} accessibilityHint={detail}
        accessibilityState={{ checked, disabled: saving }} disabled={saving} onPress={() => void select(value)}
        style={({ pressed }) => [styles.option, checked && styles.checked, pressed && styles.pressed]}>
        <ThemeThumbnail preference={value} />
        <View style={ui.grow}>
          <Text style={ui.label}>{label}</Text>
          <Text style={ui.small}>{detail}</Text>
        </View>
        <AppIcon name={checked ? 'check-circle' : 'circle'} color={checked ? color.primary : color.muted} size={24} />
      </Pressable>;
    })}
    {error && <Message text="FairBill couldn’t save your appearance setting. Please try again." />}
  </View>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  option: { flexDirection: 'row', alignItems: 'center', minHeight: 80, gap: 10, paddingHorizontal: 10,
    paddingVertical: 4, backgroundColor: color.card, borderWidth: 1.5, borderColor: color.outline, borderRadius: radius.control },
  checked: { borderColor: color.primary, backgroundColor: color.primaryContainer },
  pressed: { opacity: 0.78 },
}));
