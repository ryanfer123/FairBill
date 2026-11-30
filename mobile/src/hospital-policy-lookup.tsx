import { useEffect, useRef, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { ApiError, request } from './api';
import type { components } from './generated/fairbill-v1';
import { useFairBillTheme } from './theme';
import { Badge, Button, Card, Message, SectionHeader } from './ui';

type Result = components['schemas']['PolicyLookup'];

const statusCopy = {
  verified: 'Excerpt verified',
  failed: 'Source could not be checked',
  unsupported: 'Hospital not covered',
  stale: 'Published excerpt needs review',
} as const;

export function HospitalPolicyLookup({ caseId, revision, hospital, onRefreshCase }:
  { caseId: string; revision: number; hospital: string; onRefreshCase: () => void }) {
  const { ui } = useFairBillTheme();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState('');
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const activeLookup = useRef<AbortController | null>(null);

  useEffect(() => () => activeLookup.current?.abort(), []);

  async function check() {
    if (!hospital || activeLookup.current || needsRefresh) return;
    const control = new AbortController();
    activeLookup.current = control;
    setBusy(true);
    setError('');
    setResult(undefined);
    try {
      const value = await request<Result>(`/cases/${caseId}/assistance/policy-lookup`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hospital, revision }), signal: control.signal,
      });
      if (control.signal.aborted) return;
      if (value.revision === revision) setResult(value);
      else setNeedsRefresh(true);
    } catch (cause) {
      if (!control.signal.aborted) {
        if (cause instanceof ApiError && cause.status === 409) setNeedsRefresh(true);
        else setError((cause as Error).message);
      }
    } finally {
      activeLookup.current = null;
      if (!control.signal.aborted) setBusy(false);
    }
  }

  return <View style={ui.stack}>
    <Card>
      <SectionHeader>Verify the published assistance policy</SectionHeader>
      <Text style={ui.body}>FairBill checks the public policy page for this campus. Your bill and personal details stay private.</Text>
      {needsRefresh ? <>
          <Text style={ui.body}>This case changed. Reload it before checking again.</Text>
          <Button label="Reload case" icon="refresh-cw" onPress={() => onRefreshCase()} />
        </> : <Button label={busy ? 'Checking official page' : 'Check official page'} icon="search"
          busy={busy} onPress={() => void check()} />}
      {error ? <Message text={error} /> : null}
    </Card>
    {result && <Card>
      <View accessibilityLiveRegion="polite" style={ui.stack}>
        <Badge tone={result.status === 'verified' ? 'green' : 'amber'}>{statusCopy[result.status]}</Badge>
        {result.source && <SectionHeader>{result.source.hospital}</SectionHeader>}
        {result.status === 'verified' && result.source && result.excerpt && <>
          <Text selectable style={ui.body}>“{result.excerpt}”</Text>
          <Text style={ui.small}>{result.source.title} · {result.source.section}</Text>
          <Text style={ui.body}>{result.source.next_step}</Text>
          <Text style={ui.small}>The hospital determines eligibility.</Text>
        </>}
        {result.status === 'failed' && <Text style={ui.body}>Try again or open the registered page directly.</Text>}
        {result.status === 'stale' && <Text style={ui.body}>The current page no longer matches the reviewed excerpt. Open the page for the latest wording.</Text>}
        {result.status === 'unsupported' && <Text style={ui.body}>Ask your hospital’s billing or medical social work office about its assistance process.</Text>}
        {result.source && <Text style={ui.small}>Checked {new Date(result.checked_at).toLocaleString()}</Text>}
      </View>
      {result.source && <Button label="Open official hospital page" icon="external-link" tone="ghost" onPress={() => {
        const source = result.source;
        if (source) void Linking.openURL(source.url).catch(() => setError('Could not open the hospital page.'));
      }} />}
    </Card>}
  </View>;
}
