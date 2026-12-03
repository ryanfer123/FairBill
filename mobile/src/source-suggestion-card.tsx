import { useEffect, useMemo, useState } from 'react';
import { AppState, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { AppIcon } from './icons';
import { Illustration } from './illustrations';
import { quickReveal } from './motion';
import { ModelActivity } from './model-activity';
import type { Case } from './api';
import { CityChoices } from './city-choices';
import { HospitalChoices } from './hospital-choices';
import { hospitalDirectory } from './india-coverage';
import { accountUser } from './cloud-auth';
import { chooseDeviceSource } from './device-orchestrator';
import type { PolicyTask } from './policy-lookup-tasks';
import { cityInfo, readCity, type City } from './india-cities';
import { canSuggestSources, hospitalFromBillHeader, sourceSuggestions, type SourceSuggestion, type SourceTool, type TreatmentSelection } from './source-suggestions';
import { radius, themedStyles, useFairBillTheme } from './theme';
import { Button, Card, Message, SectionHeader } from './ui';

const actionStyle = {
  source_tariff: { label: 'Published rates', art: 'receipt' },
  source_insurance: { label: 'Insurance', art: 'balance' },
  source_hospital: { label: 'Hospital assistance', art: 'location' },
  source_schemes: { label: 'Government cover', art: 'packet' },
} as const;

export function SourceSuggestionCard({ data, supportsReview, priceChecks, busy, treatment, policyTask, onTreatmentChange, onOpen }: {
  data: Case; supportsReview: boolean; priceChecks: boolean; busy: boolean; treatment?: TreatmentSelection; policyTask?: PolicyTask;
  onTreatmentChange: (value: TreatmentSelection) => void; onOpen: (suggestion: SourceSuggestion) => void;
}) {
  const { color, ui } = useFairBillTheme();
  const styles = useStyles();
  const owner = accountUser()?.id;
  const city = readCity(accountUser()?.user_metadata?.home_city);
  const candidates = useMemo(() => sourceSuggestions(data, city, supportsReview, treatment, priceChecks, policyTask),
    [data, city, supportsReview, treatment, priceChecks, policyTask]);
  const guess = useMemo(() => hospitalFromBillHeader(data), [data]);
  const [editing, setEditing] = useState(false);
  const [draftCity, setDraftCity] = useState<City>();
  const selectedCampus = treatment && hospitalDirectory[treatment.city].find(item => item.id === treatment.hospital);
  const possibleCampus = guess && hospitalDirectory[guess.city].find(item => item.id === guess.hospital);
  const [answer, setAnswer] = useState<{ candidates: typeof candidates; owner: string; tool: SourceTool }>();
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const baseline = candidates[0];

  useEffect(() => {
    setChecking(false);
    if (!baseline || !owner || busy || editing || candidates.length < 2 || AppState.currentState !== 'active') return;
    const tools = candidates.map(option => option.tool).sort();
    let alive = true;
    const timer = setTimeout(() => {
      if (!alive || AppState.currentState !== 'active' || accountUser()?.id !== owner) return;
      setChecking(true);
      void chooseDeviceSource(tools, baseline.tool).then(tool => {
        if (alive && tool && AppState.currentState === 'active' && accountUser()?.id === owner) {
          setAnswer({ candidates, owner, tool });
        }
      }).finally(() => { if (alive) setChecking(false); });
    }, 750);
    return () => { alive = false; clearTimeout(timer); };
  }, [baseline, busy, candidates, editing, owner]);

  const chosen = answer?.candidates === candidates && answer.owner === owner
    ? candidates.find(option => option.tool === answer.tool) : undefined;
  const primary = chosen ?? baseline;
  if (!canSuggestSources(data)) return null;
  function select(value: TreatmentSelection) {
    if (busy) return;
    onTreatmentChange(value);
    setEditing(false);
    setError('');
  }

  const treatmentLabel = selectedCampus?.name ?? (treatment ? cityInfo(treatment.city).name : possibleCampus?.name);
  const needsConfirmation = !treatment && guess && possibleCampus;

  return <Card>
    <SectionHeader>Suggested source checks</SectionHeader>
    {checking && !editing && !busy && <ModelActivity label="Comparing source checks on your phone" />}
    <View style={styles.treatment}>
      <View style={styles.heading}>
        <Illustration name="location" size={47} />
        <View style={styles.copy}>
          <Text style={ui.small}>{needsConfirmation ? 'Campus mentioned on the bill' : 'Treatment hospital'}</Text>
          <Text style={ui.label}>{treatmentLabel ?? 'Choose where the patient was treated'}</Text>
        </View>
      </View>
      {needsConfirmation && !editing && <>
        <Text style={ui.small}>Confirm this is the campus where the patient received care.</Text>
        <Button label="Confirm hospital" icon="check" tone="light" disabled={busy} onPress={() => select(guess)} />
      </>}
      <Button label={editing ? 'Close hospital picker' : treatment ? 'Change treatment hospital' : 'Choose treatment hospital'}
        icon={editing ? 'chevron-up' : 'chevron-down'} tone="ghost" disabled={busy} onPress={() => {
          setDraftCity(treatment?.city ?? guess?.city ?? city);
          setEditing(open => !open);
        }} />
      {editing && <Animated.View entering={quickReveal} style={ui.stack}>
        <Text style={ui.label}>Treatment city</Text>
        <CityChoices value={draftCity} onChange={setDraftCity} disabled={busy} />
        {draftCity && <HospitalChoices city={draftCity} key={draftCity}
          value={treatment?.city === draftCity ? treatment.hospital : ''}
          onChange={hospital => select({ city: draftCity, hospital })} />}
      </Animated.View>}
    </View>
    {candidates.map((option) => {
      const suggested = option === primary;
      const display = actionStyle[option.tool];
      const label = option.sourceLabel ?? (option.tool === 'source_insurance' ? 'Published policy wording' : 'Official tariff');
      return <Animated.View key={option.tool} entering={quickReveal} style={[styles.option, suggested && styles.highlight]}>
        <View style={styles.heading}>
          <Illustration name={display.art} size={44} />
          <View style={styles.copy}>
            <Text style={ui.small}>{suggested ? chosen ? 'On-device suggestion' : 'Suggested first' : display.label}</Text>
            <Text style={ui.label}>{option.title}</Text>
          </View>
        </View>
        <Text style={ui.body}>{option.detail}</Text>
        <Button label={option.label} icon="arrow-right" disabled={busy} tone="light" onPress={() => onOpen(option)} />
        {option.source && <Pressable accessibilityRole="link" accessibilityLabel={label} disabled={busy}
          accessibilityState={{ disabled: busy }} style={({ pressed }) => [styles.source, pressed && styles.pressed]}
          onPress={() => {
            setError('');
            void Linking.openURL(option.source!).catch(() => setError('Could not open the official source.'));
          }}>
          <AppIcon name="external-link" size={16} color={color.primary} />
          <Text style={[ui.small, ui.grow, styles.link]}>{label}</Text>
        </Pressable>}
      </Animated.View>;
    })}
    {error ? <Message text={error} onClose={() => setError('')} /> : null}
  </Card>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  treatment: { borderRadius: radius.control, padding: 10, gap: 8, backgroundColor: color.surfaceContainer },
  option: { borderWidth: 1, borderRadius: radius.control, borderColor: color.line, padding: 10, gap: 8 },
  highlight: { borderColor: color.outline, backgroundColor: color.surfaceContainer },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  copy: { minWidth: 0, flex: 1, gap: 2 },
  source: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 6 },
  link: { color: color.primary, textDecorationLine: 'underline' },
  pressed: { opacity: 0.72 },
}));
