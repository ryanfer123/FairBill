import { useRef, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Chip, RadioButton } from 'react-native-paper';
import { accountUser } from './cloud-auth';
import { cities, cityInfo, readCity, type City } from './india-cities';
import { coverageQuestions, coverageRoutes, hospitalDirectory, officialBeneficiaryRights, type Answer, type Answers } from './india-coverage';
import { CityChoices } from './city-choices';
import { CoverageReminder } from './coverage-reminder';
import { Illustration } from './illustrations';
import { useFairBillTheme } from './theme';
import { ActionBar, Badge, Button, Card, CurrencyText, Divider, Message, SectionHeader, Sheet } from './ui';

const options: { id: Answer; label: string }[] = [
  { id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }, { id: 'unsure', label: 'Not sure' },
];

export function CoverageGuide({ onClose }: { onClose: () => void }) {
  const { ui } = useFairBillTheme();
  const savedCity = readCity(accountUser()?.user_metadata?.home_city);
  const [city, setCity] = useState<City | undefined>(savedCity);
  const [hospital, setHospital] = useState('');
  const [answers, setAnswers] = useState<Answers>({});
  const [stage, setStage] = useState<'location' | 'questions' | 'routes'>('location');
  const [error, setError] = useState('');
  const scroll = useRef<ScrollView>(null);
  const campus = city ? hospitalDirectory[city] : undefined;
  const location = city ? cityInfo(city) : undefined;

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
        {campus && <Card>
          <SectionHeader>Hospital</SectionHeader>
          <RadioButton.Group value={hospital} onValueChange={setHospital}>
            <RadioButton.Item value="listed" label={campus.name} labelStyle={ui.label} />
            <RadioButton.Item value="other" label="Other hospital or not decided" labelStyle={ui.label} />
          </RadioButton.Group>
          <Text style={ui.small}>You can compare schemes for any hospital in the city. The hospital’s scheme desk verifies participation and coverage.</Text>
        </Card>}
      </>}
      {city && stage === 'questions' && <>
        <View style={ui.stack}>
          <Text style={ui.small}>{location?.name}{hospital === 'listed' && campus ? ` · ${campus.name}` : ''}</Text>
          <SectionHeader>Which routes should you check first?</SectionHeader>
          <Text style={ui.body}>Answer what you know. These answers stay on this screen and can be skipped.</Text>
        </View>
        <Card>
          {coverageQuestions(city).map(({ id, label }, index) => <View key={id} style={ui.stack}>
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
      </>}
      {city && stage === 'routes' && <>
        <View style={ui.stack}>
          <Text style={ui.small}>{location?.name}</Text>
          <SectionHeader>Coverage routes to check</SectionHeader>
          <Text style={ui.body}>Start with the options that match your answers. The scheme and hospital confirm eligibility, covered procedures and what you may need to pay.</Text>
        </View>
        {coverageRoutes(city, answers).map(route => <Card key={route.title}>
          <Badge tone={route.priority ? 'green' : 'neutral'}>{route.priority ? 'Check first' : 'Verify details'}</Badge>
          <SectionHeader>{route.title}</SectionHeader>
          <CurrencyText style={ui.body}>{route.detail}</CurrencyText>
          <Text style={ui.label}>{route.next}</Text>
          <Button label={route.source.title} tone="light" icon="external-link" onPress={() => open(route.source.url)} />
          {!!route.secondarySource && <Button label={route.secondarySource.title} tone="ghost" icon="external-link"
            onPress={() => { if (route.secondarySource) open(route.secondarySource.url); }} />}
        </Card>)}
        {hospital === 'listed' && campus && <Card tone="tonal">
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
        </Card>
        <CoverageReminder />
        <Button label="Edit eligibility answers" tone="ghost" onPress={() => move('questions')} />
        <Button label="Change city or hospital" tone="ghost" onPress={() => move('location')} />
      </>}
    </ScrollView>
    {stage !== 'routes' && <ActionBar>
      <Button label={stage === 'location' ? 'Check coverage options' : 'Show coverage routes'} icon="arrow-right"
        disabled={!city} onPress={() => move(stage === 'location' ? 'questions' : 'routes')} />
    </ActionBar>}
  </Sheet>;
}

const styles = StyleSheet.create({
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { minHeight: 48, justifyContent: 'center' },
});
