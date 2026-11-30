import { useEffect, useState } from 'react';
import { PermissionsAndroid, Platform, Text } from 'react-native';
import { nativeCoverageReminder } from './native-coverage-reminder';
import { useFairBillTheme } from './theme';
import { Button, Card, SectionHeader } from './ui';

export function CoverageReminder() {
  const { ui } = useFairBillTheme();
  const [scheduled, setScheduled] = useState<number>();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const native = nativeCoverageReminder;

  useEffect(() => {
    let active = true;
    void native?.read().then(timestamp => {
      if (active && timestamp != null) setScheduled(timestamp);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [native]);

  if (!native) return null;

  async function update() {
    if (!native || busy) return;
    setBusy(true);
    setStatus('');
    try {
      if (scheduled) {
        await native.cancel();
        setScheduled(undefined);
        setStatus('Reminder cancelled.');
        return;
      }
      if (Number(Platform.Version) >= 33) {
        const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
        if (result !== PermissionsAndroid.RESULTS.GRANTED) {
          setStatus('Enable FairBill notifications in Android Settings to set a reminder.');
          return;
        }
      }
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(9, 0, 0, 0);
      if (await native.schedule(tomorrow.getTime())) {
        setScheduled(tomorrow.getTime());
        setStatus('Reminder set for around 9 am tomorrow.');
      } else {
        setStatus('Enable coverage reminders in Android Settings and try again.');
      }
    } catch {
      setStatus('Could not update the reminder. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <Card>
    <SectionHeader>Remind me to follow up</SectionHeader>
    <Text style={ui.body}>Set one private reminder for tomorrow morning. The notification shows no bill or eligibility details.</Text>
    {scheduled != null && <Text style={ui.small}>
      Scheduled for {new Date(scheduled).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}.
      Android may deliver it later.
    </Text>}
    <Button label={scheduled ? 'Cancel reminder' : 'Remind me tomorrow'} icon="check" tone="light" busy={busy} onPress={() => void update()} />
    {!!status && <Text accessibilityLiveRegion="polite" style={ui.body}>{status}</Text>}
  </Card>;
}
