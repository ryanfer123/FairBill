import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { ProgressBar } from 'react-native-paper';
import { AppIcon } from './icons';
import { deviceModelStatus, prepareDeviceModel, type ModelSetupState } from './device-orchestrator';
import { radius, themedStyles, useFairBillTheme } from './theme';
import { Card, Mark, Screen } from './ui';

const initial: ModelSetupState = { state: 'checking', downloaded: 0, total: 2_290_860_128 };
const stages = ['Download', 'Verify', 'Ready'] as const;
const copy = {
  checking: ['Preparing the download', 'Checking your device and connection.'],
  downloading: ['Downloading FairBill’s model', 'You can close FairBill and continue the download when you reopen it.'],
  verifying: ['Verifying the model', 'FairBill checks the model files before opening the app.'],
  metered: ['Connect to Wi-Fi to download', 'Wi-Fi avoids using your mobile data allowance. You can also use your current connection.'],
  timeout: ['The download took too long', 'Your progress is saved. Retry to continue from where you left off.'],
  network_error: ['The download was interrupted', 'Check your connection and retry. FairBill keeps the bytes it already downloaded.'],
  storage_error: ['Free up storage to continue', 'FairBill needs about 2.6 GB of free space to finish model setup.'],
  integrity_error: ['The model could not be verified', 'FairBill discarded the download. Try again to get a fresh copy.'],
  setup_error: ['FairBill could not prepare the model', 'Retry setup. If it keeps failing, reopen FairBill.'],
  unsupported: ['This phone cannot run FairBill’s model', 'FairBill requires ARM64 Android and at least 5 GB of device memory.'],
  ready: ['Model ready', 'Opening FairBill.'],
} satisfies Record<ModelSetupState['state'], [string, string]>;

export function ModelSetup({ onReady }: { onReady: () => void }) {
  const { color, ui } = useFairBillTheme();
  const styles = useStyles();
  const reduceMotion = useReducedMotion();
  const { width, fontScale } = useWindowDimensions();
  const compactSteps = width < 360 || fontScale > 1.2;
  const [progress, setProgress] = useState(initial);
  const alive = useRef(false);
  const current = useRef<symbol | undefined>(undefined);
  const meteredApproved = useRef(false);
  const done = useRef(onReady);
  done.current = onReady;

  function apply(next: ModelSetupState) {
    if (!alive.current) return;
    setProgress(next);
    if (next.state === 'ready') done.current();
  }

  async function prepare(allowMetered: boolean) {
    if (current.current) return;
    meteredApproved.current = allowMetered;
    const request = Symbol();
    current.current = request;
    setProgress(last => ({ ...last, state: 'checking' }));
    try {
      apply(await prepareDeviceModel(allowMetered));
    } catch {
      if (alive.current) setProgress(last => ({ ...last, state: 'setup_error' }));
    } finally {
      if (current.current === request) current.current = undefined;
    }
  }

  useEffect(() => {
    alive.current = true;
    void prepare(false);
    const poll = setInterval(() => {
      const request = current.current;
      if (request) void deviceModelStatus().then(next => {
        if (current.current === request) apply(next);
      }).catch(() => undefined);
    }, 500);
    return () => {
      alive.current = false;
      clearInterval(poll);
    };
  }, []);

  const [title, detail] = copy[progress.state];
  const fraction = Math.max(0, Math.min(progress.downloaded / progress.total, 1));
  const busy = ['checking', 'downloading', 'verifying', 'ready'].includes(progress.state);
  const verifying = progress.state === 'verifying';
  const supported = progress.state !== 'unsupported';

  const step = progress.state === 'ready' ? 2 : verifying || progress.state === 'integrity_error' ? 1 : 0;
  const showDownload = step === 0 && (progress.downloaded > 0 || progress.state === 'downloading');
  const percentage = Math.floor(fraction * 100);
  const stepLabel = `Step ${step + 1} of ${stages.length}. ${stages[step]}`;

  return <Screen>
    <ScrollView contentContainerStyle={[ui.content, styles.content]}>
      <View style={styles.brand}><Mark size={30} /><Text style={ui.label}>FairBill</Text></View>
      <View style={styles.intro}>
        <Text accessibilityRole="header" style={ui.title}>Set up FairBill</Text>
        <Text style={ui.body}>Get the on-device assistant ready before you sign in.</Text>
      </View>
      <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        pointerEvents="none" style={[styles.illustration, compactSteps && styles.compactIllustration]}>
        <View style={[styles.tool, styles.downloadTool]}><AppIcon name="download" size={24} color={color.accentInk} /></View>
        <View style={styles.rail} />
        <View style={styles.device}>
          <View style={styles.earpiece} />
          <View style={styles.chip}><AppIcon name="layers" size={31} color={color.accentInk} /></View>
          <View style={styles.homeLine} />
        </View>
        <View style={styles.rail} />
        <View style={[styles.tool, styles.verifyTool]}><AppIcon name="shield" size={24} color={color.accentInk} /></View>
      </View>
      <Card>
        {supported && <View accessible accessibilityLabel={stepLabel}
          style={[styles.steps, compactSteps && styles.compactSteps]}>
          {compactSteps ? <>
            <Text style={[ui.kicker, styles.stepCount]}>Step {step + 1} of {stages.length}</Text>
            <Text style={[ui.kicker, styles.step, styles.activeStep, styles.activeText]}>{stages[step]}</Text>
          </> : stages.map((label, index) => <View key={label} style={[styles.step, index === step && styles.activeStep]}>
            {index < step && <AppIcon name="check" size={14} color={color.primary} />}
            <Text style={[ui.kicker, index === step && styles.activeText]}>{label}</Text>
          </View>)}
        </View>}
        <View style={styles.status}>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={ui.heading}>{title}</Text>
          <Text style={ui.small}>{detail}</Text>
        </View>
        {verifying ? <View style={styles.progress}>
          <View style={styles.sizeNote}>
            <AppIcon name="check-circle" size={18} color={color.primary} />
            <Text style={[ui.kicker, styles.noteText]}>Download complete</Text>
          </View>
          {!reduceMotion && <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <ProgressBar visible style={styles.track} color={color.focus} indeterminate />
          </View>}
        </View> : showDownload ? <View style={styles.progress}>
          <View style={styles.progressHeader}>
            <Text style={[ui.label, styles.percentage]}>{percentage}%</Text>
            <Text style={[ui.small, styles.byteCount]}>{Math.floor(progress.downloaded / 1_000_000).toLocaleString()} of {Math.floor(progress.total / 1_000_000).toLocaleString()} MB</Text>
          </View>
          <View accessible accessibilityRole="progressbar" accessibilityLabel="Model download"
            accessibilityValue={{ min: 0, max: 100, now: percentage }}>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <ProgressBar visible style={styles.track} color={color.focus} progress={fraction} />
            </View>
          </View>
        </View> : supported && progress.state !== 'ready' && <View style={[styles.progress, styles.sizeNote]}>
          <AppIcon name="download" size={18} color={color.primary} />
          <Text style={[ui.kicker, styles.noteText]}>2.29 GB one-time download</Text>
        </View>}
        {progress.state === 'metered' ? <View style={styles.actions}>
          <SetupButton label="Check for Wi-Fi" onPress={() => void prepare(false)} />
          <SetupButton label="Download using this connection" secondary onPress={() => void prepare(true)} />
        </View> : !busy && supported &&
          <SetupButton label="Retry model setup" onPress={() => void prepare(meteredApproved.current)} />}
      </Card>
    </ScrollView>
  </Screen>;
}

function SetupButton({ label, onPress, secondary = false }: { label: string; onPress: () => void; secondary?: boolean }) {
  const { color, ui } = useFairBillTheme();
  const styles = useStyles();

  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={({ pressed }) => [styles.button, secondary && styles.secondaryButton, pressed && styles.pressedButton]}>
    {!secondary && <AppIcon name="refresh-cw" size={17} color={color.accentInk} />}
    <Text style={[ui.label, styles.buttonText, !secondary && styles.activeText]}>{label}</Text>
  </Pressable>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', gap: 16 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  intro: { gap: 5 },
  illustration: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10 },
  compactIllustration: { paddingVertical: 2 },
  tool: { width: 46, height: 46, borderRadius: 11, borderWidth: 1.5, borderColor: color.accentInk,
    alignItems: 'center', justifyContent: 'center', boxShadow: `2px 2px 0px ${color.stamp}` },
  downloadTool: { backgroundColor: color.blue },
  verifyTool: { backgroundColor: color.lavender },
  rail: { width: 18, borderTopWidth: 1.5, borderColor: color.outline },
  device: { width: 72, height: 100, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 7,
    borderRadius: 15, borderWidth: 1.5, borderColor: color.outline, backgroundColor: color.card,
    boxShadow: `3px 3px 0px ${color.stamp}` },
  earpiece: { width: 18, height: 2, borderRadius: 2, backgroundColor: color.line },
  homeLine: { width: 23, height: 2, borderRadius: 2, backgroundColor: color.outline },
  chip: { backgroundColor: color.mint, borderRadius: 10, padding: 7 },
  steps: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center',
    paddingBottom: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line },
  compactSteps: { columnGap: 10 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 7,
    paddingHorizontal: 9, paddingVertical: 5 },
  stepCount: { flexShrink: 1 },
  activeStep: { backgroundColor: color.mint },
  activeText: { color: color.accentInk },
  status: { gap: 5 },
  progress: { gap: 6, backgroundColor: color.primaryContainer, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 9 },
  progressHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 8, rowGap: 2 },
  percentage: { fontVariant: ['tabular-nums'] },
  byteCount: { color: color.onPrimaryContainer, flexShrink: 1, fontVariant: ['tabular-nums'] },
  track: { height: 7, borderRadius: 5 },
  sizeNote: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noteText: { color: color.onPrimaryContainer, flexShrink: 1 },
  actions: { gap: 8 },
  button: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.control, borderWidth: 1.5,
    backgroundColor: color.mint, borderColor: color.accentInk, boxShadow: `1px 2px 0px ${color.stamp}` },
  secondaryButton: { backgroundColor: color.card, borderColor: color.outline, borderWidth: 1, boxShadow: 'none' },
  pressedButton: { opacity: 0.82, boxShadow: 'none' },
  buttonText: { flexShrink: 1, textAlign: 'center' },
}));
