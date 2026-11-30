import * as Crypto from 'expo-crypto';
import { useEffect, useMemo, useState } from 'react';
import { AppState, Text } from 'react-native';
import type { Case } from './api';
import { billCheckWeights, billSuggestions, rankBillSuggestions, supportingDocumentSuggestions, type BillSuggestion } from './bill-checks';
import { chooseDeviceTool } from './device-orchestrator';
import { reviewMenu } from './workflow-tools';
import { accountUser, cloudBuild } from './cloud-auth';
import { nativeBillChecks } from './native-bill-checks';
import { useFairBillTheme } from './theme';
import { Button, Card } from './ui';

export function useBillSuggestion(data: Case | undefined) {
  const owner = cloudBuild ? accountUser()?.id : 'device';
  const candidates = useMemo(() => data ? billSuggestions(data) : [], [data]);
  const [result, setResult] = useState<{ data: Case; owner: string; suggestion: BillSuggestion; coordinated: boolean }>();
  useEffect(() => {
    if (!data || !owner || !candidates.length) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let token: string | undefined;
    let picked = false;
    const native = nativeBillChecks;

    function show(index: number, coordinated = false) {
      const suggestion = candidates[index];
      if (alive && data && owner && suggestion && (!cloudBuild || accountUser()?.id === owner)) {
        setResult({ data, owner, suggestion, coordinated });
      }
    }

    function coordinate(index: number) {
      const baseline = candidates[index];
      if (!alive || picked || !baseline || (cloudBuild && accountUser()?.id !== owner)) return;
      picked = true;
      show(index);
      const tools = reviewMenu(candidates, index);
      if (AppState.currentState !== 'active' || tools.length < 2) return;
      void chooseDeviceTool(tools).then(tool => {
        if (tool && AppState.currentState === 'active') {
          show(tool === baseline.tool ? index : candidates.findIndex(candidate => candidate.tool === tool), true);
        }
      });
    }

    async function read(finish: boolean) {
      if (!native || !token || !alive || AppState.currentState !== 'active') return;
      try {
        const passed = await native.readReview(token);
        const index = passed ?? (finish ? await native.completeReview(token) : null);
        if (index != null) coordinate(index);
        else if (finish) coordinate(rankBillSuggestions(candidates));
      } catch {
        if (finish) coordinate(rankBillSuggestions(candidates));
      }
    }

    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void read(true);
    });
    void (async () => {
      if (!native) {
        coordinate(rankBillSuggestions(candidates));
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
        coordinate(rankBillSuggestions(candidates));
      }
    })();

    return () => {
      alive = false;
      if (timer !== undefined) clearTimeout(timer);
      subscription.remove();
    };
  }, [candidates, data, owner]);

  return result?.data === data && result?.owner === owner ? result : undefined;
}

export function useSupportingDocument(data: Case | undefined,
  preferred: 'service_record' | 'settlement' | 'policy' | undefined, active: boolean) {
  const owner = cloudBuild ? accountUser()?.id : 'device';
  const candidates = useMemo(() => data ? supportingDocumentSuggestions(data, preferred) : [], [data, preferred]);
  const [selection, setSelection] = useState<{ candidates: typeof candidates; owner: string; index: number }>();
  useEffect(() => {
    if (!owner || !active || preferred || candidates.length < 2 || AppState.currentState !== 'active') return;
    let alive = true;
    void chooseDeviceTool(candidates.map(candidate => candidate.kind)).then(tool => {
      const index = candidates.findIndex(candidate => candidate.kind === tool);
      if (alive && index >= 0 && (!cloudBuild || accountUser()?.id === owner)) {
        setSelection({ candidates, owner, index });
      }
    });
    return () => { alive = false; };
  }, [active, candidates, owner, preferred]);
  return candidates[selection?.candidates === candidates && selection.owner === owner ? selection.index : 0];
}

export function BillSuggestionCard({ suggestion, coordinated, busy, onOpen }: {
  coordinated: boolean;
  suggestion: BillSuggestion; busy: boolean; onOpen: () => void;
}) {
  const { ui } = useFairBillTheme();
  return <Card>
    <Text style={ui.small}>{coordinated ? 'Suggested by the on-device assistant' : 'On-device suggestion'}</Text>
    <Text accessibilityRole="header" style={ui.heading}>{suggestion.title}</Text>
    <Text style={ui.body}>{suggestion.detail}</Text>
    <Button label={suggestion.label} icon="search" tone="light" disabled={busy} onPress={onOpen} />
  </Card>;
}
