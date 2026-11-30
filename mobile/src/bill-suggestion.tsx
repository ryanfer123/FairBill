import * as Crypto from 'expo-crypto';
import { useEffect, useMemo, useState } from 'react';
import { AppState, Text } from 'react-native';
import type { Case } from './api';
import { billCheckWeights, billSuggestions, rankBillSuggestions, type BillSuggestion } from './bill-checks';
import { accountUser, cloudBuild } from './cloud-auth';
import { nativeBillChecks } from './native-bill-checks';
import { useFairBillTheme } from './theme';
import { Button, Card } from './ui';

export function useBillSuggestion(data: Case | undefined) {
  const owner = cloudBuild ? accountUser()?.id : 'device';
  const candidates = useMemo(() => data ? billSuggestions(data) : [], [data]);
  const [result, setResult] = useState<{ data: Case; owner: string; suggestion: BillSuggestion }>();
  useEffect(() => {
    if (!data || !owner || !candidates.length) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let token: string | undefined;
    const native = nativeBillChecks;

    function show(index: number) {
      const suggestion = candidates[index];
      if (alive && data && owner && suggestion && (!cloudBuild || accountUser()?.id === owner)) {
        setResult({ data, owner, suggestion });
      }
    }

    async function read(finish: boolean) {
      if (!native || !token || !alive || AppState.currentState !== 'active') return;
      try {
        const passed = await native.readReview(token);
        const index = passed ?? (finish ? await native.completeReview(token) : null);
        if (index != null) show(index);
        else if (finish) show(rankBillSuggestions(candidates));
      } catch {
        if (finish) show(rankBillSuggestions(candidates));
      }
    }

    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void read(true);
    });
    void (async () => {
      if (!native) {
        show(rankBillSuggestions(candidates));
        return;
      }
      try {
        const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, JSON.stringify([
          owner, data.id, data.revision, data.investigated_revision,
          candidates.map(candidate => [candidate.action, candidate.features]),
        ]));
        if (!alive || (cloudBuild && accountUser()?.id !== owner)) return;
        token = digest;
        await native.startReview(token, candidates.flatMap(candidate => candidate.features), billCheckWeights);
        if (!alive) return;
        await read(false);
        if (alive) timer = setTimeout(() => void read(true), 600);
      } catch {
        show(rankBillSuggestions(candidates));
      }
    })();

    return () => {
      alive = false;
      if (timer !== undefined) clearTimeout(timer);
      subscription.remove();
    };
  }, [candidates, data, owner]);

  return result?.data === data && result?.owner === owner ? result?.suggestion : undefined;
}

export function BillSuggestionCard({ suggestion, busy, onOpen }: {
  suggestion: BillSuggestion; busy: boolean; onOpen: () => void;
}) {
  const { ui } = useFairBillTheme();
  return <Card>
    <Text style={ui.small}>On-device suggestion</Text>
    <Text accessibilityRole="header" style={ui.heading}>{suggestion.title}</Text>
    <Text style={ui.body}>{suggestion.detail}</Text>
    <Button label={suggestion.label} icon="search" tone="light" disabled={busy} onPress={onOpen} />
  </Card>;
}
