import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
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
  metered: ['Connect to Wi-Fi to download', 'The model takes about 2.29 GB. You can also download it using this connection.'],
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
  const [progress, setProgress] = useState(initial);
  const alive = useRef(false);
  const current = useRef<symbol | undefined>(undefined);
  const done = useRef(onReady);
  done.current = onReady;

  function apply(next: ModelSetupState) {
    if (!alive.current) return;
    setProgress(next);
    if (next.state === 'ready') done.current();
  }

  async function prepare(allowMetered: boolean) {
    if (current.current) return;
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

  return <Screen>
    <ScrollView contentContainerStyle={[ui.content, styles.content]}>
      <View style={styles.brand}><Mark size={48} /><Text style={ui.heading}>FairBill</Text></View>
      <Card>
        <View style={styles.icon}><AppIcon name="layers" size={30} color={color.accentInk} /></View>
        <Text accessibilityRole="header" style={ui.title}>Set up FairBill</Text>
        <Text style={ui.body}>Download the model once to use FairBill’s on-device assistant.</Text>
        <View style={styles.status}>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={ui.label}>{title}</Text>
          <Text style={ui.small}>{detail}</Text>
          <View accessible accessibilityRole="progressbar" accessibilityLabel="Model download"
            accessibilityValue={{ min: 0, max: 100, now: Math.floor(fraction * 100) }}>
            <ProgressBar visible color={color.focus} progress={fraction}
              indeterminate={progress.state === 'checking' || progress.state === 'verifying'} />
          </View>
          <Text style={ui.small}>{Math.floor(progress.downloaded / 1_000_000).toLocaleString()} of {Math.round(progress.total / 1_000_000).toLocaleString()} MB</Text>
        </View>
        {progress.state === 'metered' ? <>
          <Button label="Download using this connection" icon="download" onPress={() => void prepare(true)} />
          <Button label="Check for Wi-Fi" tone="light" onPress={() => void prepare(false)} />
        </> : !busy && progress.state !== 'unsupported' &&
          <Button label="Retry model setup" icon="refresh-cw" onPress={() => void prepare(false)} />}
      </Card>
    </ScrollView>
  </Screen>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', gap: 20 },
  brand: { alignItems: 'center', gap: 6 },
  icon: { backgroundColor: color.mint, alignSelf: 'flex-start', borderRadius: 12, padding: 10 },
  status: { gap: 8, paddingTop: 6 },
}));
