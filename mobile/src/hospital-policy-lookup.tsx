import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState, Linking, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, request } from './api';
import { accountUser, listenAccount } from './cloud-auth';
import { hospitalPolicyTasks, policyTaskStatus, type PolicyResult, type PolicyScope, type PolicyTask } from './policy-lookup-tasks';
import { useAdvancedReview } from './review-display';
import { SuccessPopup, useSuccessPopup } from './success-popup';
import { useFairBillTheme } from './theme';
import { Badge, Button, Card, Message, SectionHeader } from './ui';

const getOwner = () => accountUser()?.id;
let previousOwner = getOwner();
listenAccount(() => {
  const owner = getOwner();
  if (owner !== previousOwner) {
    previousOwner = owner;
    hospitalPolicyTasks.clear();
  }
});

export function useHospitalPolicyLookup(caseId: string, revision?: number) {
  const owner = useSyncExternalStore(listenAccount, getOwner);
  const scope = owner && revision !== undefined ? { owner, caseId, revision } : undefined;
  useEffect(() => { if (owner && revision !== undefined) hospitalPolicyTasks.invalidate({ owner, caseId, revision }); },
    [owner, caseId, revision]);
  const task = useSyncExternalStore(hospitalPolicyTasks.subscribe, () => scope ? hospitalPolicyTasks.get(scope) : undefined);
  return { scope, task };
}

export function PolicyCompletionNotice() {
  const { top } = useSafeAreaInsets();
  const { notice, show } = useSuccessPopup();
  useEffect(() => hospitalPolicyTasks.subscribeVerified(scope => {
    if (AppState.currentState === 'active' && scope.owner === getOwner()) {
      show('Hospital policy checked');
    }
  }), [show]);
  return <SuccessPopup notice={notice} topInset={top} />;
}

type LookupProps = { scope: PolicyScope; task?: PolicyTask; onRefreshCase: () => void; onFollowUp?: () => void; directorySource?: { url: string; title: string } };

export function HospitalPolicyLookup({ scope, task, hospital, onRefreshCase, onFollowUp, directorySource }: LookupProps & { hospital: string }) {
  const { ui } = useFairBillTheme();
  const advanced = useAdvancedReview();
  const [error, setError] = useState('');
  const current = task?.hospital === hospital ? task : undefined;
  const result = current?.phase === 'result' ? current.result : undefined;
  const busy = task?.phase === 'checking';
  const officialLink = result?.source
    ?? (result?.status === 'unsupported' ? directorySource : undefined);

  function check() {
    if (getOwner() !== scope.owner) return;
    setError('');
    void hospitalPolicyTasks.start(scope, hospital, async signal => {
      try {
        const result = await request<PolicyResult>(`/cases/${scope.caseId}/assistance/policy-lookup`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hospital, revision: scope.revision }), signal,
        });
        return { phase: 'result', result };
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 409) return { phase: 'refresh' };
        throw cause;
      }
    });
  }

  return <View style={ui.stack}>
    {result && current && <Card>
      <View accessibilityLiveRegion="polite" style={ui.stack}>
        <Badge tone={result.status === 'verified' ? 'green' : 'amber'}>{result.status === 'unsupported' && directorySource ? 'Official link available' : policyTaskStatus(current)}</Badge>
        {result.source && <SectionHeader>{result.source.hospital}</SectionHeader>}
        {result.status === 'verified' && result.source && result.excerpt && <>
          <Text style={ui.body}>{result.source.next_step}</Text>
          <Text style={ui.small}>Confirm eligibility with the hospital or scheme.</Text>
          {advanced && <>
            <Text selectable style={ui.body}>“{result.excerpt}”</Text>
            <Text style={ui.small}>{result.source.title} · {result.source.section}</Text>
          </>}
        </>}
        {result.status === 'failed' && <Text style={ui.body}>Try again or open the registered page directly.</Text>}
        {result.status === 'stale' && <Text style={ui.body}>Open the hospital page for the latest wording.</Text>}
        {result.status === 'unsupported' && <Text style={ui.body}>{directorySource
          ? 'Live verification is unavailable for this hospital. Open the published guidance and check with its assistance desk.'
          : 'Ask billing or medical social work about the hospital’s assistance process.'}</Text>}
        {result.source && <Text style={ui.small}>Checked {new Date(result.checked_at).toLocaleString('en-IN')}</Text>}
      </View>
      {result.status === 'verified' && onFollowUp && <Button label="Plan a follow-up" icon="check-square" tone="light"
        onPress={onFollowUp} />}
      {officialLink && <Button label="Open official hospital page" icon="external-link" tone="ghost" onPress={() => {
        void Linking.openURL(officialLink.url).catch(() => setError('Could not open the hospital page.'));
      }} />}
      {!!error && <Message text={error} onClose={() => setError('')} />}
    </Card>}
    <Card>
      <SectionHeader>Hospital policy check</SectionHeader>
      {advanced && <Text style={ui.small}>FairBill checks the hospital’s public page. Your bill and personal details stay private.</Text>}
      {current?.phase === 'refresh' ? <>
        <Text accessibilityLiveRegion="polite" style={ui.body}>The case changed during the check. Reload it before trying again.</Text>
        <Button label="Reload case" icon="refresh-cw" onPress={onRefreshCase} />
      </> : busy ? <>
        <Text accessibilityLiveRegion="polite" style={ui.label}>{current ? 'Checking this hospital' : 'Checking another campus for this case'}</Text>
        <Text style={ui.small}>You can close this screen and come back to the case for the result.</Text>
        <Button label="Cancel policy check" tone="ghost" onPress={() => hospitalPolicyTasks.cancel(scope)} />
      </> : <Button label={current?.phase === 'retry' ? 'Retry policy check' : result ? 'Check official page again' : 'Check official page'}
      icon="search" onPress={check} />}
      {current?.phase === 'retry' && <Message text="The check could not finish. Check your connection and try again." />}
    </Card>
  </View>;
}
