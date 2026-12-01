import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { request } from './api';
import type { components } from './generated/fairbill-v1';
import { PriceCheckDetails, type PriceCheck } from './india-review';
import { ReviewArt } from './review-art';
import { useFairBillTheme } from './theme';
import { Button, Card, LoadingState, SectionHeader, Sheet } from './ui';

type Lookup = components['schemas']['PriceLookup'];
export type ManualFallback = components['schemas']['PriceFallback']['kind'];
type LookupState = { key: string; result?: Lookup; failed?: boolean };

export function usePriceLookup(caseId: string, revision?: number) {
  const [state, setState] = useState<LookupState>();
  const [attempt, setAttempt] = useState(0);
  const key = `${caseId}:${revision}:${attempt}`;
  useEffect(() => {
    if (!caseId || revision === undefined) return;
    const control = new AbortController();
    void request<Lookup>(`/cases/${caseId}/price-lookup`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision }), signal: control.signal,
    }).then(result => {
      if (control.signal.aborted) return;
      setState(result.revision === revision ? { key, result } : { key, failed: true });
    }).catch(() => {
      if (!control.signal.aborted) setState({ key, failed: true });
    });
    return () => control.abort();
  }, [caseId, revision, key]);

  const result = state?.key === key ? state.result : undefined;
  const failed = state?.key === key && state.failed === true;
  const matches: PriceCheck[] = (result?.matches ?? []).map(({ kind, result }) => ({
    key: `automatic:${kind}`, caseId, mode: kind, result,
  }));
  return { result, failed, matches, retry: () => setAttempt(value => value + 1) };
}

export function AutomaticPriceReview({ lookup, saved, onFallback, onClose }: {
  lookup: ReturnType<typeof usePriceLookup>; saved: PriceCheck[];
  onFallback: (kind: ManualFallback) => void; onClose: () => void;
}) {
  const { ui } = useFairBillTheme();
  const { result, failed, matches, retry } = lookup;
  const fallback = result?.fallback ?? [];
  const canUseQuote = fallback.some(row => row.kind === 'hospital_quote');
  const canUsePack = fallback.some(row => row.kind === 'medicine_mrp');
  return <Sheet title="Price check" onClose={onClose}>
    <ScrollView contentContainerStyle={ui.content}>
      {!result ? <Card>
        {failed ? <>
          <SectionHeader>Couldn’t look up prices</SectionHeader>
          <Button label="Retry price lookup" icon="refresh-cw" onPress={retry} />
        </> : <LoadingState label="Checking official prices" icon="search" />}
      </Card> : <>
        {matches.map(check => <PriceCheckDetails key={check.key} mode={check.mode} result={check.result} />)}
        {(!matches.length || canUseQuote || canUsePack || result.source_unavailable) && <Card>
          <View style={ui.row}>
            <ReviewArt name="price-check" size={50} />
            <View style={ui.grow}><SectionHeader>{matches.length ? 'Some charges need a source' : 'No matching price found'}</SectionHeader>
              <Text style={ui.small}>{result.source_unavailable
                ? 'FairBill couldn’t verify a published source.'
                : 'FairBill couldn’t match a verified rate to these charges.'}</Text>
            </View>
          </View>
          {result.source_unavailable && <Button label="Retry price lookup" icon="refresh-cw" tone="light" onPress={retry} />}
          {canUseQuote && <Button label="Use a hospital quote" icon="file-plus" tone="light" onPress={() => onFallback('hospital_quote')} />}
          {canUsePack && <Button label="Use a medicine pack label" icon="receipt" tone="light" onPress={() => onFallback('medicine_mrp')} />}
        </Card>}
      </>}
      {saved.length > 0 && <>
        <SectionHeader>Added comparisons</SectionHeader>
        {saved.map(check => <PriceCheckDetails key={check.key} result={check.result} mode={check.mode} />)}
      </>}
    </ScrollView>
  </Sheet>;
}
