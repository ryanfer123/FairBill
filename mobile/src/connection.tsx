import { useFairBillTheme, themedStyles } from './theme';
import { useEffect, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { getBackend } from './api';
import { cloudBuild } from './cloud-auth';
import { Illustration } from './illustrations';
import { Badge, Button, Card, Divider, SectionHeader } from './ui';

export function ConnectionStatus({ refresh = 0, problemsOnly = false }:
  { refresh?: number; problemsOnly?: boolean }) {
  const { ui } = useFairBillTheme();
  const styles = useStyles();
  const [status, setStatus] = useState<'checking' | 'waiting' | 'connected' | 'unavailable'>('checking');
  const [attempt, setAttempt] = useState(0);
  const [mode, setMode] = useState<string>();
  const [checked, setChecked] = useState<Date>();

  useEffect(() => {
    let active = true;
    let pending = false;
    let slow: ReturnType<typeof setTimeout>;
    async function check(fresh: boolean) {
      if (pending || AppState.currentState === 'background') return;
      pending = true;
      setStatus('checking');
      slow = setTimeout(() => { if (active) setStatus('waiting'); }, 3500);
      try {
        const result = await getBackend(fresh);
        if (active) { setStatus('connected'); setMode(result.mode); setChecked(new Date()); }
      } catch {
        if (active) { setStatus('unavailable'); setChecked(new Date()); }
      } finally {
        clearTimeout(slow);
        pending = false;
      }
    }
    void check(attempt > 0 || !problemsOnly);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check(true);
    });
    return () => { active = false; clearTimeout(slow); subscription.remove(); };
  }, [refresh, attempt, problemsOnly]);

  if (problemsOnly && (status === 'checking' || status === 'connected')) return null;
  const connected = status === 'connected';
  const failed = status === 'unavailable';
  const checking = !connected && !failed;
  const summary = connected ? 'FairBill is reachable' : failed ? 'Can’t reach FairBill'
    : status === 'waiting' && cloudBuild ? 'FairBill is waking up' : 'Checking connection…';
  const retry = () => setAttempt(value => value + 1);

  if (problemsOnly) return <View accessibilityLiveRegion="polite" style={styles.strip}>
    <Text style={ui.small}>{summary}</Text>
    {failed && <Button label="Retry connection" icon="refresh-cw" tone="ghost" onPress={retry} />}
  </View>;

  return <View style={ui.stack}>
    <Card tone="tonal">
      <View style={ui.between}>
        <View style={[ui.stack, ui.grow]} accessibilityLiveRegion="polite">
          <Badge tone={connected ? 'green' : failed ? 'amber' : 'neutral'}>
            {connected ? 'Connected' : failed ? 'Unavailable' : 'Checking'}
          </Badge>
          <SectionHeader>{summary}</SectionHeader>
        </View>
        <Illustration name="status" size={62} />
      </View>
      <Text style={ui.body}>{connected ? 'The connection to your case and document service passed.'
        : failed ? 'Check your connection and try again. Your saved cases will be here when the service is reachable.'
        : 'Testing the connection to the case and document service.'}</Text>
      {checked && !checking && <Text style={ui.small}>
        Checked at {checked.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
      </Text>}
      <Button label={failed ? 'Retry connection' : 'Check again'} icon="refresh-cw" tone="light" busy={checking} onPress={retry} />
    </Card>
    <Card>
      <SectionHeader>What works on your phone</SectionHeader>
      <Text style={ui.body}>Your coverage profile and suggestions for a bill already loaded on your phone can work offline.</Text>
      {connected && mode && <>
        <Divider />
        <Text style={ui.label}>Letter drafting</Text>
        <Text style={ui.body}>{mode === 'Gemini' ? 'Assisted drafting available' : 'Drafts use a template'}</Text>
      </>}
    </Card>
  </View>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  strip: { padding: 12, gap: 6, borderBottomColor: color.line, borderBottomWidth: StyleSheet.hairlineWidth },
}));
