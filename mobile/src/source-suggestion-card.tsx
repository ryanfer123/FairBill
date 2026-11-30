import { useEffect, useMemo, useState } from 'react';
import { AppState, Linking, Text, View } from 'react-native';
import type { Case } from './api';
import { accountUser } from './cloud-auth';
import { chooseDeviceSource } from './device-orchestrator';
import { readCity } from './india-cities';
import { sourceSuggestions, type SourceSuggestion, type SourceTool } from './source-suggestions';
import { useFairBillTheme } from './theme';
import { Button, Card, Divider, Message, SectionHeader } from './ui';

export function SourceSuggestionCard({ data, supportsReview, busy, onOpen }: {
  data: Case; supportsReview: boolean; busy: boolean; onOpen: (suggestion: SourceSuggestion) => void;
}) {
  const { ui } = useFairBillTheme();
  const owner = accountUser()?.id;
  const city = readCity(accountUser()?.user_metadata?.home_city);
  const candidates = useMemo(() => sourceSuggestions(data, city, supportsReview), [data, city, supportsReview]);
  const [answer, setAnswer] = useState<{ candidates: typeof candidates; owner: string; tool: SourceTool }>();
  const [error, setError] = useState('');
  const baseline = candidates[0];

  useEffect(() => {
    if (!baseline || !owner || busy || candidates.length < 2 || AppState.currentState !== 'active') return;
    let alive = true;
    const timer = setTimeout(() => {
      if (!alive || AppState.currentState !== 'active' || accountUser()?.id !== owner) return;
      void chooseDeviceSource(candidates.map(option => option.tool).sort(), baseline.tool).then(tool => {
        if (alive && tool && AppState.currentState === 'active' && accountUser()?.id === owner) {
          setAnswer({ candidates, owner, tool });
        }
      });
    }, 750);
    return () => { alive = false; clearTimeout(timer); };
  }, [baseline, busy, candidates, owner]);

  const chosen = answer?.candidates === candidates && answer.owner === owner
    ? candidates.find(option => option.tool === answer.tool) : undefined;
  const primary = chosen ?? baseline;
  if (!primary) return null;
  const options = [primary, ...candidates.filter(option => option !== primary)];
  return <Card tone="tonal">
    <SectionHeader>Suggested source checks</SectionHeader>
    {options.map((option, index) => <View key={option.tool} style={ui.stack}>
      {index > 0 && <Divider />}
      <Text style={ui.label}>{option.title}</Text>
      <Text style={ui.small}>{option.detail}</Text>
      <Button label={option.label} icon="arrow-right" disabled={busy} tone={index === 0 ? 'light' : 'ghost'} onPress={() => onOpen(option)} />
      {option.source && <Button label={option.tool === 'source_schemes' ? 'Open official beneficiary portal'
        : option.tool === 'source_insurance' ? 'Open published policy wording' : 'Open official tariff'}
        icon="external-link" disabled={busy} tone="ghost" onPress={() => {
          setError('');
          void Linking.openURL(option.source!).catch(() => setError('Could not open the official source.'));
        }} />}
    </View>)}
    {error ? <Message text={error} onClose={() => setError('')} /> : null}
  </Card>;
}
