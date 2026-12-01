import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { AppIcon } from './icons';
import { ReviewArt } from './review-art';
import { radius, themedStyles, useFairBillTheme } from './theme';
import { Message } from './ui';

type Mode = 'simple' | 'advanced';
const key = 'fairbill_review_display_v1';
const ReviewDisplay = createContext({ mode: 'simple' as Mode, ready: false, update: async (_mode: Mode) => {} });

export function ReviewDisplayProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>('simple');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    void SecureStore.getItemAsync(key).catch(() => null).then(value => {
      if (!active) return;
      setMode(value === 'advanced' ? 'advanced' : 'simple');
      setReady(true);
    });
    return () => { active = false; };
  }, []);
  async function update(value: Mode) {
    await SecureStore.setItemAsync(key, value);
    setMode(value);
  }
  return <ReviewDisplay.Provider value={{ mode, ready, update }}>{children}</ReviewDisplay.Provider>;
}

export function useAdvancedReview() {
  return useContext(ReviewDisplay).mode === 'advanced';
}

const choices = [
  { value: 'simple', label: 'Simple', detail: 'See the result, amounts and next step first.', art: 'price-check' },
  { value: 'advanced', label: 'Advanced', detail: 'Open calculations and extracted evidence by default.', art: 'evidence' },
] as const;

export function ReviewDisplayChoices() {
  const { mode, ready, update } = useContext(ReviewDisplay);
  const { ui, color } = useFairBillTheme();
  const styles = useStyles();
  const writing = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const disabled = !ready || saving;
  async function select(value: Mode) {
    if (!ready || writing.current || value === mode) return;
    writing.current = true;
    setSaving(true);
    setError(false);
    try { await update(value); }
    catch { setError(true); }
    finally { setSaving(false); writing.current = false; }
  }
  return <View style={ui.stack} accessibilityRole="radiogroup" accessibilityLabel="Review view">
    {choices.map(({ value, label, detail, art }) => <Pressable key={value} accessibilityRole="radio"
      accessibilityLabel={label} accessibilityHint={detail} accessibilityState={{ checked: value === mode, disabled }}
      disabled={disabled} onPress={() => void select(value)}
      style={({ pressed }) => [styles.option, value === mode && styles.selected, pressed && styles.pressed]}>
      <ReviewArt name={art} size={62} />
      <View style={ui.grow}><Text style={ui.label}>{label}</Text><Text style={ui.small}>{detail}</Text></View>
      <AppIcon name={value === mode ? 'check-circle' : 'circle'} size={22} color={color.primary} />
    </Pressable>)}
    {error && <Message text="FairBill couldn’t save your Review view. Please try again." />}
  </View>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 76, padding: 10,
    borderWidth: 1, borderColor: color.outline, borderRadius: radius.control, backgroundColor: color.card },
  selected: { borderColor: color.primary, backgroundColor: color.primaryContainer },
  pressed: { opacity: 0.78 },
}));
