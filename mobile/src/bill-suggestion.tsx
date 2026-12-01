import * as Crypto from 'expo-crypto';
import { useEffect, useMemo, useState } from 'react';
import Animated from 'react-native-reanimated';
import { quickReveal } from './motion';
import { ModelActivity } from './model-activity';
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
  const [result, setResult] = useState<{ data: Case; owner: string; suggestion: BillSuggestion; coordinated: boolean; checking: boolean }>();
  useEffect(() => {
    if (!data || !owner || !candidates.length) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let token: string | undefined;
    let picked = false;
    const native = nativeBillChecks;

    function show(index: number, coordinated = false, checking = false) {
      const suggestion = candidates[index];
      if (alive && data && owner && suggestion && (!cloudBuild || accountUser()?.id === owner)) {
        setResult({ data, owner, suggestion, coordinated, checking });
      }
    }

    function coordinate(index: number) {
      const baseline = candidates[index];
      if (!alive || picked || !baseline || (cloudBuild && accountUser()?.id !== owner)) return;
      picked = true;
      const tools = reviewMenu(candidates, index);
      const checking = AppState.currentState === 'active' && tools.length >= 2;
      show(index, false, checking);
      if (!checking) return;
      void chooseDeviceTool(tools).then(tool => {
        const selected = tool && AppState.currentState === 'active'
          ? candidates.findIndex(candidate => candidate.tool === tool) : -1;
        show(selected >= 0 ? selected : index, selected >= 0);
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
  const [selection, setSelection] = useState<{ candidates: typeof candidates; owner: string; index: number; checking: boolean }>();
  useEffect(() => {
    if (!owner || !active || preferred || candidates.length < 2 || AppState.currentState !== 'active') return;
    let alive = true;
    setSelection({ candidates, owner, index: -1, checking: true });
    void chooseDeviceTool(candidates.map(candidate => candidate.kind)).then(tool => {
      const index = candidates.findIndex(candidate => candidate.kind === tool);
      if (alive && (!cloudBuild || accountUser()?.id === owner)) {
        setSelection({ candidates, owner, index, checking: false });
      }
    });
    return () => { alive = false; };
  }, [active, candidates, owner, preferred]);
  const latest = active && selection?.candidates === candidates && selection.owner === owner ? selection : undefined;
  const choice = candidates[Math.max(0, latest?.index ?? 0)];
  return choice ? { ...choice, checking: latest?.checking === true, coordinated: (latest?.index ?? -1) >= 0 } : undefined;
}

export function BillSuggestionCard({ suggestion, coordinated, checking, busy, onOpen, detailed = true }: {
  coordinated: boolean; checking: boolean; detailed?: boolean;
  suggestion: BillSuggestion; busy: boolean; onOpen: () => void;
}) {
  const { ui } = useFairBillTheme();
  return <Card>
    {detailed && <Text style={ui.small}>{coordinated ? 'Suggested by the on-device assistant' : 'Based on your confirmed charges'}</Text>}
    {checking && <ModelActivity label="Comparing billing questions on your phone" />}
    <Animated.View key={suggestion.tool} entering={quickReveal} style={ui.stack}>
      <Text accessibilityRole="header" style={ui.heading}>{suggestion.title}</Text>
      {detailed && <Text style={ui.body}>{suggestion.detail}</Text>}
    </Animated.View>
    <Button label={suggestion.label} icon="search" tone="light" disabled={busy} onPress={onOpen} />
  </Card>;
}
