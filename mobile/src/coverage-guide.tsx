import { useEffect, useRef, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { evidenceReveal } from './motion';
import { Chip } from 'react-native-paper';
import { accountUser } from './cloud-auth';
import { cities, cityInfo, readCity, type City } from './india-cities';
import { coverageQuestions, coverageRoutes, hospitalDirectory, officialBeneficiaryRights, officialHospitalSearch, type Answer, type Answers } from './india-coverage';
import { CityChoices } from './city-choices';
import { CoverageReminder } from './coverage-reminder';
import { coverageProfileAnswers, loadCoverageProfile } from './coverage-profile';
import { HospitalChoices } from './hospital-choices';
import { Illustration } from './illustrations';
import { space, useFairBillTheme } from './theme';
import { ActionBar, Badge, Button, Card, CurrencyText, Divider, Message, SectionHeader, Sheet } from './ui';

const options: { id: Answer; label: string }[] = [
  { id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }, { id: 'unsure', label: 'Not sure' },
];

export function CoverageGuide({ onClose, initialCity, initialHospital = '' }:
  { onClose: () => void; initialCity?: City; initialHospital?: string }) {
  const { ui } = useFairBillTheme();
  const user = accountUser();
  const savedCity = readCity(user?.user_metadata?.home_city);
  const [city, setCity] = useState<City | undefined>(initialCity ?? savedCity);
  const [hospital, setHospital] = useState(initialHospital);
  const [answers, setAnswers] = useState<Answers>({});
  const [profileAnswers, setProfileAnswers] = useState<Answers>({});
  const [useProfile, setUseProfile] = useState(false);
  const [stage, setStage] = useState<'location' | 'questions' | 'routes'>('location');
  const [error, setError] = useState('');
  const scroll = useRef<ScrollView>(null);
  const campus = city ? hospitalDirectory[city].find(item => item.id === hospital) : undefined;
  const location = city ? cityInfo(city) : undefined;
  const hasProfile = Object.values(profileAnswers).some(value => value === 'yes' || value === 'no');
  const effectiveAnswers = useProfile ? { ...profileAnswers, ...answers } : answers;
  const questions = city ? coverageQuestions(city).filter(({ id }) =>
    !useProfile || (profileAnswers[id] !== 'yes' && profileAnswers[id] !== 'no')) : [];

  useEffect(() => {
    let active = true;
    if (user?.id) void loadCoverageProfile(user.id).then(details => {
      if (active && accountUser()?.id === user.id) setProfileAnswers(coverageProfileAnswers(details));
    }).catch(() => undefined);
    return () => { active = false; };
  }, [user?.id]);

  function move(next: typeof stage) {
    setError('');
    setStage(next);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }

  function select(next: City) {
    if (next === city) return;
    setCity(next);
    setHospital('');
    setAnswers(current => ({ senior: current.senior, ayushman: current.ayushman, esi: current.esi }));
  }

  function open(url: string) {
    void Linking.openURL(url).catch(() => setError('The official page could not open. Check your connection and try again.'));
  }

  return <Sheet title="Government health cover" onClose={onClose}>
    <ScrollView ref={scroll} contentContainerStyle={ui.content}>
      {error ? <Message text={error} onClose={() => setError('')} /> : null}
      {stage === 'location' && <>
        <Card tone="tonal">
          <View style={ui.between}>
            <View style={ui.grow}>
              <Text accessibilityRole="header" style={ui.heading}>Find cover for a hospital bill</Text>
            </View>
            <Illustration name="packet" size={62} />
          </View>
          <Text style={ui.body}>Start with the treatment city. FairBill gives you official routes to check and questions to ask before paying.</Text>
        </Card>
        <Card>
          <SectionHeader>Treatment city</SectionHeader>
          <CityChoices value={city} onChange={select} />
          <Text style={ui.small}>{cities.length} supported cities. Choose where the patient receives treatment.</Text>
        </Card>
        {city && <Card>
          <SectionHeader>Hospital</SectionHeader>
          <HospitalChoices key={city} city={city} value={hospital} onChange={setHospital} />
          <Text style={ui.small}>Choose a hospital to see its source and where to ask about coverage.</Text>
        </Card>}
        {hasProfile && <Text style={ui.small}>For your own bill, use the details saved on this phone. For someone else, check without applying your profile.</Text>}
      </>}
      {city && stage === 'questions' && <Animated.View entering={evidenceReveal} style={styles.stage}>
        <View style={ui.stack}>
          <Text style={ui.small}>{location?.name}{campus ? ` · ${campus.name}` : ''}</Text>
          <SectionHeader>Which routes should you check first?</SectionHeader>
          <Text style={ui.body}>Answer what you know about this bill. These answers are optional and stay on this screen.</Text>
        </View>
        <Card>
          {questions.map(({ id, label }, index) => <View key={id} style={ui.stack}>
            {index > 0 && <Divider />}
            <CurrencyText style={ui.label}>{label}</CurrencyText>
            <View accessibilityRole="radiogroup" style={styles.options}>
              {options.map(option => <Chip key={option.id} accessibilityRole="radio"
                accessibilityLabel={`${label} ${option.label}`}
                accessibilityState={{ checked: answers[id] === option.id }} selected={answers[id] === option.id}
                style={styles.option} onPress={() => setAnswers(previous => ({ ...previous, [id]: option.id }))}>
                {option.label}
              </Chip>)}
            </View>
          </View>)}
        </Card>
        <Button label="Change city or hospital" tone="ghost" onPress={() => move('location')} />
      </Animated.View>}
      {city && stage === 'routes' && <Animated.View entering={evidenceReveal} style={styles.stage}>
        <View style={ui.stack}>
          <Text style={ui.small}>{location?.name}</Text>
          <SectionHeader>Coverage routes to check</SectionHeader>
          {useProfile && <Badge tone="neutral">Using your coverage profile</Badge>}
          <Text style={ui.body}>The scheme and hospital confirm eligibility, covered procedures and what you may need to pay.</Text>
        </View>
        {coverageRoutes(city, effectiveAnswers).map(route => <Card key={route.title}>
          <Badge tone={route.priority ? 'green' : 'neutral'}>{route.priority ? 'Check first' : 'Verify details'}</Badge>
          <SectionHeader>{route.title}</SectionHeader>
          <CurrencyText style={ui.body}>{route.detail}</CurrencyText>
          <Text style={ui.label}>{route.next}</Text>
          <Button label={route.source.title} tone="light" icon="external-link" onPress={() => open(route.source.url)} />
          {!!route.secondarySource && <Button label={route.secondarySource.title} tone="ghost" icon="external-link"
            onPress={() => { if (route.secondarySource) open(route.secondarySource.url); }} />}
        </Card>)}
        {campus && <Card tone="tonal">
          <SectionHeader>{campus.name}</SectionHeader>
          <Text style={ui.body}>{campus.next}</Text>
          <Button label={campus.source.title} tone="light" icon="external-link" onPress={() => open(campus.source.url)} />
        </Card>}
        <Card>
          <SectionHeader>Before you agree to a charge</SectionHeader>
          <Text style={ui.body}>1. Check the exact hospital campus and procedure with the scheme desk.</Text>
          <Text style={ui.body}>2. Ask whether cashless approval is in place and what the package includes.</Text>
          <Text style={ui.body}>3. Request an itemised estimate showing covered charges and the amount you would pay.</Text>
          <Text style={ui.body}>Already billed? Keep the final bill and settlement. Ask for the reason for any deduction or uncovered charge in writing.</Text>
          <Button label="Read PM-JAY beneficiary rights" tone="light" icon="external-link" onPress={() => open(officialBeneficiaryRights)} />
          <Button label="Check PM-JAY hospital participation" tone="ghost" icon="external-link" onPress={() => open(officialHospitalSearch)} />
        </Card>
        <CoverageReminder />
        {!!questions.length && <Button label="Refine coverage options" tone="ghost" onPress={() => move('questions')} />}
        <Button label="Change city or hospital" tone="ghost" onPress={() => move('location')} />
      </Animated.View>}
    </ScrollView>
    {stage !== 'routes' && <ActionBar>
      <Button label={stage === 'location' ? hasProfile ? 'Use my profile and check coverage' : 'Check coverage options' : 'Show coverage routes'}
        icon="arrow-right" disabled={!city} onPress={() => {
          if (stage === 'location') { setUseProfile(hasProfile); setAnswers({}); }
          move('routes');
        }} />
      {stage === 'location' && hasProfile && <Button label="Check for someone else" tone="ghost" disabled={!city} onPress={() => {
        setUseProfile(false);
        setAnswers({});
        move('routes');
      }} />}
    </ActionBar>}
  </Sheet>;
}

const styles = StyleSheet.create({
  stage: { gap: space.section },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { minHeight: 48, justifyContent: 'center' },
});
