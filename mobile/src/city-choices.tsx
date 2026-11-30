import { StyleSheet, View } from 'react-native';
import { Chip } from 'react-native-paper';
import { cities, type City } from './india-cities';

export function CityChoices({ value, onChange, disabled = false }: {
  value?: City; onChange: (value: City) => void; disabled?: boolean;
}) {
  return <View accessibilityRole="radiogroup" style={styles.choices}>
    {cities.map(city => <Chip key={city.id} accessibilityLabel={city.name} accessibilityRole="radio"
      accessibilityState={{ checked: value === city.id, disabled }} selected={value === city.id}
      disabled={disabled} style={styles.choice} onPress={() => onChange(city.id)}>
      {city.name}
    </Chip>)}
  </View>;
}

const styles = StyleSheet.create({
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: 48, maxWidth: '100%', justifyContent: 'center' },
});
