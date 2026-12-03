import { useFairBillTheme } from './theme';
import { AppIcon } from './icons';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, ScrollView, Text, View } from 'react-native';
import { hostedBuild, parseRupees, request, type AssistanceResult } from './api';
import { accountUser } from './cloud-auth';
import { CityChoices } from './city-choices';
import { CoverageGuide } from './coverage-guide';
import { HospitalChoices } from './hospital-choices';
import { HospitalPolicyLookup } from './hospital-policy-lookup';
import { Illustration } from './illustrations';
import { cityInfo, readCity, type City } from './india-cities';
import { hospitalDirectory } from './india-coverage';
import { treatmentForPolicy, type TreatmentSelection } from './source-suggestions';
import type { PolicyScope, PolicyTask } from './policy-lookup-tasks';
import { ActionBar, Badge, Button, Card, EmptyState, Input, Message, SectionHeader, Sheet } from './ui';

export function AssistanceSources({ onClose, lookup, onCategoryReview, onPolicyFollowUp, treatment }: {
  onClose: () => void;
  lookup?: { scope: PolicyScope; task?: PolicyTask; onRefreshCase: () => void };
  onCategoryReview?: () => void;
  onPolicyFollowUp?: () => void;
  treatment?: TreatmentSelection;
}) {
  const { ui } = useFairBillTheme();
  const [error, setError] = useState('');
  const [coverage, setCoverage] = useState(false);
  const initialTreatment = treatment ?? (lookup?.task && treatmentForPolicy(lookup.task.hospital));
  const [city, setCity] = useState<City | undefined>(() => initialTreatment?.city ?? readCity(accountUser()?.user_metadata?.home_city));
  const [hospital, setHospital] = useState(initialTreatment?.hospital ?? '');
  const [editingCity, setEditingCity] = useState(!city);
  const campus = city ? hospitalDirectory[city].find(item => item.id === hospital) : undefined;
  const resumedHospital = useRef(lookup?.task?.hospital);
  const openPolicyFirst = !!campus?.policyId && campus.policyId === resumedHospital.current &&
    campus.policyId === lookup?.task?.hospital;
  const policyPanel = lookup && campus?.policyId
    ? <HospitalPolicyLookup key={`${lookup.scope.caseId}:${lookup.scope.revision}:${campus.policyId}`}
        hospital={campus.policyId} {...lookup} onFollowUp={onPolicyFollowUp} directorySource={campus.source} />
    : null;
  if (coverage) return <CoverageGuide initialCity={city} initialHospital={hospital} onClose={() => setCoverage(false)} />;
  return <Sheet title="Help with paying" onClose={onClose}>
    <ScrollView contentContainerStyle={ui.content}>
      {openPolicyFirst && policyPanel}
      <Card tone="tonal">
        <View style={ui.between}>
          <View style={ui.grow}><SectionHeader>Hospital assistance</SectionHeader></View>
          <Illustration name="packet" size={58} />
        </View>
        <Text style={ui.body}>Find the right hospital office or an official assistance page for your bill.</Text>
        {city && <View style={ui.stack}>
          <Text style={ui.label}>Treatment city · {cityInfo(city).name}</Text>
          <Button label={editingCity ? 'Keep this city' : 'Change treatment city'} tone="ghost" onPress={() => setEditingCity(open => !open)} />
        </View>}
        {editingCity && <CityChoices value={city} onChange={value => {
          if (city !== value) { setHospital(''); setError(''); }
          setCity(value);
          setEditingCity(false);
        }} />}
        {city && <HospitalChoices key={city} city={city} value={hospital} onChange={value => {
          setHospital(value);
          setError('');
        }} />}
      </Card>
      {campus && <Card>
        <SectionHeader>{campus.name}</SectionHeader>
        <Text style={ui.body}>{campus.next}</Text>
        <Button label={campus.source.title} icon="external-link" tone="light" onPress={() => {
          void Linking.openURL(campus.source.url).catch(() => setError('The official hospital source could not open.'));
        }} />
        {campus.categoryReview && onCategoryReview && <Button label="Review a Parel bill category" tone="ghost" onPress={onCategoryReview} />}
      </Card>}
      {!openPolicyFirst && policyPanel}
      {error ? <Message text={error} onClose={() => setError('')} /> : null}
      <Card>
        <SectionHeader>Check government health cover</SectionHeader>
        <Text style={ui.body}>See official schemes for your treatment city, including what to ask before paying.</Text>
        <Button label="Open coverage guide" icon="shield" tone="light" onPress={() => setCoverage(true)} />
      </Card>
    </ScrollView>
  </Sheet>;
}

export function Assistance({ caseId, revision, onClose }: { caseId: string; revision: number; onClose: () => void }) {
  const { ui, color } = useFairBillTheme();
  const [income, setIncome] = useState('');
  const [size, setSize] = useState('');
  const [result, setResult] = useState<AssistanceResult>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'sample' | 'custom' | null>(null);

  async function check(useSample: boolean) {
    setError('');
    setResult(undefined);
    setBusy(useSample ? 'sample' : 'custom');
    try {
      let payload: object = { revision };
      if (!useSample) {
        const paise = parseRupees(income);
        if (paise == null) throw new Error('Enter a fictional annual household income.');
        if (!/^([1-9]|[12][0-9]|30)$/.test(size.trim())) throw new Error('Enter a household size from 1 to 30.');
        payload = { revision, annual_household_income_paise: paise, household_size: Number(size.trim()) };
      }
      const response = await request<AssistanceResult>(
        `/cases/${caseId}/assistance${useSample ? '/sample' : ''}`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) },
      );
      setResult(response);
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(null); }
  }

  return <Sheet title="Help with paying" onClose={() => { if (!busy) onClose(); }}>
    <KeyboardAvoidingView style={ui.grow} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
        <Card tone="tonal">
          <View style={ui.row}>
            <AppIcon name="heart" size={22} color={color.primary} />
            <SectionHeader>Assistance screening</SectionHeader>
          </View>
          <Badge tone="amber">Fictional policy</Badge>
          <Text style={ui.body}>See how the sample policy would treat a fictional household. Each result cites the clause it used.</Text>
        </Card>
        {!hostedBuild && <Card>
          <Input label="Annual household income in rupees" accessibilityLabel="Annual household income in rupees"
            keyboardType="decimal-pad" value={income} onChangeText={setIncome} editable={!busy} />
          <Input label="Household size" accessibilityLabel="Household size" keyboardType="number-pad"
            value={size} onChangeText={setSize} maxLength={2} editable={!busy} />
          <Button label="Screen fictional household" icon="search" tone="ghost" disabled={!!busy}
            busy={busy === 'custom'} onPress={() => void check(false)} />
        </Card>}
        {error ? <Message text={error} /> : null}
        {result && <>
          <SectionHeader>Policy findings</SectionHeader>
          {!result.findings.length && <EmptyState>No assistance findings were returned.</EmptyState>}
          {result.findings.map((finding) => <Card key={finding.id}>
            <Badge tone="neutral">{finding.status.replace(/_/g, ' ')}</Badge>
            <Text style={ui.label}>{finding.title}</Text>
            <Text style={ui.body}>{finding.explanation}</Text>
            <Text style={ui.kicker}>Clause {finding.source.row_id} · Page {finding.source.page}, line {finding.source.line}</Text>
            {finding.source.quote && <Text selectable style={ui.body}>{finding.source.quote}</Text>}
            <Text style={ui.small}>This policy citation still needs applicability review.</Text>
          </Card>)}
        </>}
      </ScrollView>
      <ActionBar><Button label="Run sample screening" icon="search" disabled={!!busy}
        busy={busy === 'sample'} onPress={() => void check(true)} /></ActionBar>
    </KeyboardAvoidingView>
  </Sheet>;
}
