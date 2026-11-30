import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { ProgressBar } from 'react-native-paper';
import { AppIcon } from './icons';
import { deviceModelStatus, prepareDeviceModel, type ModelSetupState } from './device-orchestrator';
import { themedStyles, useFairBillTheme } from './theme';
import { Button, Card, Mark, Screen } from './ui';

const initial: ModelSetupState = { state: 'checking', downloaded: 0, total: 2_290_860_128 };
const copy = {
  checking: ['Preparing the download', 'Checking your device and connection.'],
  downloading: ['Downloading FairBill’s model', 'You can close FairBill and continue the download when you reopen it.'],
  verifying: ['Verifying the model', 'FairBill checks the downloaded weights before loading its trained adapter.'],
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
      if (current.current) void deviceModelStatus().then(apply).catch(() => undefined);
    }, 500);
    return () => {
      alive.current = false;
      clearInterval(poll);
    };
  }, []);

  const [title, detail] = copy[progress.state];
  const fraction = Math.max(0, Math.min(progress.downloaded / progress.total, 1));
  const busy = ['checking', 'downloading', 'verifying', 'ready'].includes(progress.state);

  const step = progress.state === 'ready' ? 2 : progress.state === 'verifying' ? 1 : 0;
  const showProgress = progress.downloaded > 0 || ['downloading', 'verifying'].includes(progress.state);
  const percentage = Math.floor(fraction * 100);

  return <Screen>
    <ScrollView contentContainerStyle={[ui.content, styles.content]}>
      <View style={styles.brand}><Mark size={30} /><Text style={ui.label}>FairBill</Text></View>
      <View style={styles.intro}>
        <Text accessibilityRole="header" style={ui.title}>Set up FairBill</Text>
        <Text style={ui.body}>Get the on-device assistant ready before you sign in.</Text>
      </View>
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.illustration}>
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
        <View accessible accessibilityLabel={['Download model', 'Verify model', 'Open FairBill'][step]}
          style={styles.steps}>
          {['Download', 'Verify', 'Ready'].map((label, index) => <View key={label}
            style={[styles.step, index === step && styles.activeStep]}>
            <Text style={[ui.small, index === step && styles.activeText]}>{label}</Text>
          </View>)}
        </View>
        <View style={styles.status}>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={ui.heading}>{title}</Text>
          <Text style={ui.small}>{detail}</Text>
        </View>
        {showProgress ? <View style={styles.progress}>
          <View style={styles.progressHeader}>
            <Text style={ui.label}>{percentage}%</Text>
            <Text style={ui.small}>{Math.floor(progress.downloaded / 1_000_000).toLocaleString()} of {Math.round(progress.total / 1_000_000).toLocaleString()} MB</Text>
          </View>
          <View accessible accessibilityRole="progressbar" accessibilityLabel="Model download"
            accessibilityValue={{ min: 0, max: 100, now: percentage }}>
            <ProgressBar visible style={styles.track} color={color.focus} progress={fraction}
              indeterminate={!reduceMotion && progress.state === 'verifying'} />
          </View>
        </View> : <View style={styles.sizeNote}>
          <AppIcon name="download" size={17} color={color.primary} />
          <Text style={ui.small}>2.29 GB one-time download</Text>
        </View>}
        {progress.state === 'metered' ? <View style={styles.actions}>
          <Button label="Check for Wi-Fi" icon="refresh-cw" onPress={() => void prepare(false)} />
          <Button label="Download using this connection" tone="light" onPress={() => void prepare(true)} />
        </View> : !busy && progress.state !== 'unsupported' &&
          <Button label="Retry model setup" icon="refresh-cw" onPress={() => void prepare(meteredApproved.current)} />}
      </Card>
    </ScrollView>
  </Screen>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', gap: 16 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  intro: { gap: 5 },
  illustration: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10 },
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
  steps: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  step: { borderRadius: 7, paddingHorizontal: 9, paddingVertical: 5 },
  activeStep: { backgroundColor: color.mint },
  activeText: { color: color.accentInk },
  status: { gap: 5 },
  progress: { gap: 6 },
  progressHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  track: { height: 7, borderRadius: 5 },
  sizeNote: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actions: { gap: 8 },
}));
