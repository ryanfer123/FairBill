import { StyleSheet, Text, View } from 'react-native';
import { Chip } from 'react-native-paper';
import { ageFromBirthday, formatBirthday, type CoverageProfile } from './coverage-profile';
import { Illustration } from './illustrations';
import type { Answer } from './india-coverage';
import { useFairBillTheme } from './theme';
import { Card, Input, SectionHeader } from './ui';

const options: { value?: Answer; label: string }[] = [
  { value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' },
  { value: 'unsure', label: 'Not sure' }, { label: 'Skip' },
];

export function CoverageProfileFields({ value, onChange, disabled }: {
  value: CoverageProfile; onChange: (value: CoverageProfile) => void; disabled: boolean;
}) {
  const { ui } = useFairBillTheme();
  const age = ageFromBirthday(value.birthday);
  return <Card>
    <View style={ui.between}>
      <View style={ui.grow}><SectionHeader>Coverage profile</SectionHeader></View>
      <Illustration name="identity" size={50} />
    </View>
    <Text style={ui.body}>Add optional details once to personalise government coverage for your own bills. They stay on this phone.</Text>
    <Input label="Date of birth" accessibilityLabel="Date of birth" placeholder="DD/MM/YYYY" value={value.birthday}
      onChangeText={birthday => onChange({ ...value, birthday: formatBirthday(birthday) })}
      keyboardType="number-pad" maxLength={10} editable={!disabled} />
    {age !== undefined && <Text style={ui.small}>Age {age} · Calculated from your date of birth</Text>}
    <View style={ui.stack}>
      {([
        { key: 'ayushman', label: 'Ayushman card or beneficiary listing' },
        { key: 'esi', label: 'ESI cover for you or as a dependant' },
      ] as const).map(({ key, label }) => <View style={ui.stack} key={key}>
        <Text style={ui.label}>{label}</Text>
        <View accessibilityRole="radiogroup" style={styles.options}>
          {options.map(option => <Chip key={option.label} accessibilityLabel={`${label}, ${option.label}`}
            accessibilityRole="radio" accessibilityState={{ checked: value[key] === option.value, disabled }}
            selected={value[key] === option.value} disabled={disabled} style={styles.choice}
            onPress={() => onChange({ ...value, [key]: option.value })}>{option.label}</Chip>)}
        </View>
      </View>)}
    </View>
  </Card>;
}

const styles = StyleSheet.create({
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: 48, justifyContent: 'center' },
});
