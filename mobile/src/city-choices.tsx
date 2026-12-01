import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { quickReveal } from './motion';
import { AppIcon } from './icons';
import { Illustration } from './illustrations';
import { cities, type City } from './india-cities';
import { radius, themedStyles, useFairBillTheme } from './theme';

export function CityChoice({ city, name, region, selected, onPress, disabled = false, inset = false }: {
  city?: City; name: string; region?: string; selected: boolean; onPress: () => void;
  disabled?: boolean; inset?: boolean;
}) {
  const { color, ui } = useFairBillTheme();
  const styles = useStyles();

  return <Pressable accessibilityRole="radio" accessibilityLabel={region ? `${name}, ${region}` : name}
    accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.row, inset ? styles.inset : styles.card, selected && styles.selected,
      (pressed || disabled) && styles.dimmed]}>
    <Illustration name={city ?? 'location'} size={48} />
    <View style={styles.copy}>
      <Text style={ui.label}>{name}</Text>
      {!!region && <Text style={ui.small}>{region}</Text>}
    </View>
    <View style={[styles.radio, selected && styles.checked]}>
      {selected && <Animated.View entering={quickReveal} importantForAccessibility="no">
        <AppIcon name="check" color={color.onPrimary} size={15} />
      </Animated.View>}
    </View>
  </Pressable>;
}

export function CityChoices({ value, onChange, disabled = false }: {
  value?: City; onChange: (value: City) => void; disabled?: boolean;
}) {
  return <View accessibilityRole="radiogroup" accessibilityLabel="Treatment city options" style={styles.choices}>
    {cities.map(city => <CityChoice key={city.id} city={city.id} name={city.name} region={city.state}
      selected={value === city.id} disabled={disabled} onPress={() => onChange(city.id)} />)}
  </View>;
}

const styles = StyleSheet.create({ choices: { gap: 8 } });

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingStart: 8, paddingEnd: 11, gap: 9 },
  card: { borderWidth: 1, borderColor: color.outline, borderRadius: radius.control, backgroundColor: color.card },
  inset: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  selected: { backgroundColor: color.surfaceContainer },
  dimmed: { opacity: 0.75 },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  radio: { width: 21, height: 21, borderWidth: 1.5, borderColor: color.outline, borderRadius: 11,
    alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: color.primary, borderColor: color.primary },
}));
