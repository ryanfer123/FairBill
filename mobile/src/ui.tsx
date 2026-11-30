import { radius, themedStyles, useFairBillTheme } from './theme';
import { StatusBar } from 'expo-status-bar';
import { AppIcon, type IconName } from './icons';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { AccessibilityInfo, Modal, Pressable, ScrollView, StyleSheet, Text, View, type TextProps } from 'react-native';
import { Button as MaterialButton, Divider as MaterialDivider, IconButton as MaterialIconButton, ProgressBar, Surface, TextInput } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Illustration } from './illustrations';
import { useReducedMotion } from 'react-native-reanimated';

import { font } from './typography';
import { PaperGrain } from './paper-grain';

export function Screen({ children }: { children: ReactNode }) {
  const { ui } = useFairBillTheme();
  return <SafeAreaView style={ui.safe} edges={['top', 'bottom', 'left', 'right']}><PaperGrain />{children}</SafeAreaView>;
}

export function Card({ children, tone = 'outline' }: { children: ReactNode; tone?: 'outline' | 'tonal' }) {
  const { ui } = useFairBillTheme();
  const styles = useStyles();
  return <Surface elevation={0} style={[ui.card, tone === 'tonal' && styles.tonal]}>{children}</Surface>;
}

export function Input({ style, label, accessibilityLabel, ...props }: ComponentProps<typeof TextInput>) {
  const { color, ui, dark } = useFairBillTheme();
  const styles = useStyles();
  return <View style={styles.field}>
    {typeof label === 'string' ? <CurrencyText accessibilityElementsHidden importantForAccessibility="no"
      style={ui.label}>{label}</CurrencyText> : label}
    <TextInput keyboardAppearance={dark ? 'dark' : 'light'} {...props} dense
      accessibilityLabel={accessibilityLabel ?? (typeof label === 'string' ? label : undefined)}
      mode="outlined" outlineColor={color.outline} activeOutlineColor={color.focus}
      outlineStyle={{ borderRadius: radius.control, borderWidth: 1.5 }} style={[ui.input, style]} />
  </View>;
}

export function CurrencyText({ children, ...props }: TextProps & { children: string }) {
  return <Text {...props}>{children.split(/(₹)/).map((part, index) =>
    part === '₹' ? <Text key={index} style={{ fontFamily: font.uiSans }}>{part}</Text> : part
  )}</Text>;
}

export function ActionBar({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Surface elevation={1} style={styles.actionBar}>
    <View style={styles.actionContent}>{children}</View>
  </Surface>;
}


export function SectionHeader({ children }: { children: ReactNode }) {
  const { ui } = useFairBillTheme();
  return <Text accessibilityRole="header" style={ui.heading}>{children}</Text>;
}

export function Divider() {
  return <MaterialDivider />;
}

export function EmptyState({ children }: { children: ReactNode }) {
  const { ui } = useFairBillTheme();
  return <Card><Text style={ui.body}>{children}</Text></Card>;
}

export function LoadingState({ label }: { label: string }) {
  const { ui, color } = useFairBillTheme();
  const styles = useStyles();
  const reduceMotion = useReducedMotion();
  return <View accessibilityLiveRegion="polite" accessibilityState={{ busy: true }} style={ui.stack}>
    <Text style={ui.label}>{label}</Text>
    {reduceMotion ? <View style={styles.progressTrack} />
      : <ProgressBar indeterminate color={color.primary} importantForAccessibility="no" style={styles.progressTrack} />}
  </View>;
}

export type Icon = IconName;

export function Mark({ size = 36 }: { size?: number }) {
  return <Illustration name="corrected" size={size} />;
}

export function Button({ label, icon, onPress, busy = false, disabled = false, tone = 'primary' }:
  { label: string; icon?: Icon; onPress: () => void; busy?: boolean; disabled?: boolean; tone?: 'primary' | 'light' | 'ghost' | 'destructive' }) {
  const { color } = useFairBillTheme();
  const styles = useStyles();
  const filled = tone === 'primary';
  const destructive = tone === 'destructive';
  const quiet = tone === 'ghost';
  return <MaterialButton mode={filled || destructive ? 'contained' : quiet ? 'text' : 'outlined'} accessibilityLabel={label}
    accessibilityState={{ disabled: disabled || busy, busy }} disabled={disabled || busy}
    loading={busy} onPress={onPress}
    icon={icon ? ({ size, color: foreground }) => <AppIcon name={icon} size={size} color={foreground} /> : undefined}
    buttonColor={filled ? color.mint : destructive ? color.errorContainer : tone === 'light' ? color.card : undefined}
    textColor={filled ? color.accentInk : destructive ? color.onErrorContainer : color.ink}
    style={[styles.button, quiet && styles.quietButton, filled && !disabled && !busy && styles.stampedButton]}
    contentStyle={styles.buttonContent} labelStyle={styles.buttonText}>
    {label}
  </MaterialButton>;
}

export function IconButton({ label, icon, onPress }: { label: string; icon: Icon; onPress: () => void }) {
  const styles = useStyles();
  return <MaterialIconButton mode="contained-tonal" accessibilityLabel={label} size={20} onPress={onPress}
    style={styles.iconButton}
    icon={({ size, color: foreground }) => <AppIcon name={icon} size={size} color={foreground} />} />;
}

export function Badge({ children, tone = 'green' }: { children: ReactNode; tone?: 'green' | 'amber' | 'neutral' }) {
  const { color } = useFairBillTheme();
  const styles = useStyles();
  const tint = tone === 'amber' ? color.tertiaryContainer : tone === 'green' ? color.secondaryContainer : color.surfaceContainer;
  return <View style={[styles.badge, { backgroundColor: tint }]}>
    <Text style={[styles.badgeText, { color: tone === 'amber' ? color.onTertiaryContainer : color.ink }]}>{children}</Text>
  </View>;
}

export function Message({ text, onClose }: { text: string; onClose?: () => void }) {
  const { color, ui } = useFairBillTheme();
  const styles = useStyles();
  return (
    <View accessibilityRole="alert" style={styles.error}>
      <AppIcon name="alert-circle" size={18} color={color.onErrorContainer} />
      <CurrencyText style={[ui.small, ui.grow, { color: color.onErrorContainer }]}>{text}</CurrencyText>
      {onClose && <Pressable accessibilityLabel="Dismiss message" accessibilityRole="button" onPress={onClose} style={styles.dismiss}>
        <AppIcon name="x" size={17} color={color.onErrorContainer} />
      </Pressable>}
    </View>
  );
}

export function DiscardChangesSheet({ title, message, onKeep, onDiscard, keepLabel = 'Keep editing', discardLabel = 'Discard changes' }:
  { title: string; message: string; onKeep: () => void; onDiscard: () => void; keepLabel?: string; discardLabel?: string }) {
  const { ui } = useFairBillTheme();
  return <Sheet title={title} onClose={onKeep} bottom compact>
    <ScrollView contentContainerStyle={ui.content} bounces={false}>
      <Text style={ui.body}>{message}</Text>
      <Button label={keepLabel} onPress={onKeep} />
      <Button label={discardLabel} tone="destructive" onPress={onDiscard} />
    </ScrollView>
  </Sheet>;
}

export function Sheet({ title, children, onClose, bottom = false, compact = false }:
  { title: string; children: ReactNode; onClose: () => void; bottom?: boolean; compact?: boolean }) {
  const { ui, dark } = useFairBillTheme();
  const styles = useStyles();
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => undefined);
    return () => subscription.remove();
  }, []);
  return (
    <Modal animationType={reduceMotion ? 'none' : 'slide'} visible transparent={bottom} onRequestClose={onClose}
      statusBarTranslucent={dark} navigationBarTranslucent={dark}>
      {dark && <StatusBar style="light" />}
      <View style={bottom ? styles.backdrop : ui.grow}>
      <SafeAreaView style={bottom ? [styles.bottomSheet, compact && styles.compactSheet] : ui.safe} edges={bottom ? ['bottom', 'left', 'right'] : ['top', 'bottom', 'left', 'right']}>
        {!bottom && <PaperGrain />}
        {bottom && <View style={styles.handle} importantForAccessibility="no" />}
        <View style={[ui.between, styles.sheetHeader]}>
          <Text accessibilityRole="header" style={[ui.heading, ui.grow]}>{title}</Text>
          <IconButton label="Close" icon="x" onPress={onClose} />
        </View>
        {children}
      </SafeAreaView>
      </View>
    </Modal>
  );
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  tonal: { backgroundColor: color.surfaceContainer },
  field: { gap: 4 },
  quietButton: { borderWidth: 0 },
  button: { borderRadius: radius.control, borderWidth: 1, borderColor: color.outline },
  stampedButton: { borderWidth: 1.5, borderColor: color.accentInk, boxShadow: `1px 2px 0px ${color.stamp}` },
  buttonContent: { minHeight: 50 },
  buttonText: { fontFamily: font.display, fontSize: 15, textAlign: 'center' },
  iconButton: { width: 48, height: 48, margin: 0, borderRadius: radius.control },
  actionBar: { backgroundColor: color.paper, paddingVertical: 12, paddingHorizontal: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  actionContent: { width: '100%', maxWidth: 648, alignSelf: 'center', gap: 8 },
  handle: { alignSelf: 'center', marginTop: 10, width: 30, height: 4, borderRadius: 2, backgroundColor: color.line },
  badge: { maxWidth: '100%', alignSelf: 'flex-start', borderRadius: 99, paddingVertical: 5, paddingHorizontal: 9 },
  badgeText: { fontFamily: font.semibold, fontSize: 12 },
  progressTrack: { height: 4, borderRadius: 4, backgroundColor: color.secondaryContainer, overflow: 'hidden' },
  dismiss: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  error: { padding: 12, backgroundColor: color.errorContainer, flexDirection: 'row', gap: 8,
    borderRadius: 12, alignItems: 'center' },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: color.backdrop },
  bottomSheet: { height: '88%', backgroundColor: color.sheet, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  compactSheet: { height: 'auto', maxHeight: '90%' },
  sheetHeader: { backgroundColor: color.paper, paddingHorizontal: 20, paddingBottom: 12, borderBottomColor: color.line,
    borderBottomWidth: 1, paddingTop: 6 },
}));
