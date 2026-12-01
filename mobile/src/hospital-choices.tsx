import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from './icons';
import { hospitalDirectory } from './india-coverage';
import type { City } from './india-cities';
import { radius, themedStyles, useFairBillTheme } from './theme';

export function HospitalChoices({ city, value, onChange, includeOther = true }:
  { city: City; value: string; onChange: (id: string) => void; includeOther?: boolean }) {
  const { ui, color } = useFairBillTheme();
  const styles = useStyles();
  const [expanded, setExpanded] = useState(false);
  const entries = hospitalDirectory[city];
  const options = includeOther ? [...entries, { id: 'other', name: 'Other hospital or not decided' }] : entries;
  const current = options.find(item => item.id === value);
  return <View style={styles.control}>
    <Pressable accessibilityRole="button" accessibilityLabel={current ? `Hospital: ${current.name}` : 'Choose a hospital'}
      accessibilityState={{ expanded }} onPress={() => setExpanded(open => !open)} style={styles.row}>
      <Text style={[ui.label, ui.grow]}>{current?.name || 'Choose a hospital'}</Text>
      <View style={expanded && styles.rotated}><AppIcon name="chevron-down" size={19} color={color.primary} /></View>
    </Pressable>
    {expanded && <View accessibilityRole="radiogroup">
      {options.map(item => <Pressable key={item.id} accessibilityRole="radio" accessibilityLabel={item.name}
        accessibilityState={{ checked: item.id === value }} onPress={() => {
          onChange(item.id);
          setExpanded(false);
        }} style={({ pressed }) => [styles.row, styles.option, pressed && styles.pressed]}>
        <Text style={[ui.body, ui.grow]}>{item.name}</Text>
        {item.id === value && <AppIcon name="check" size={17} color={color.primary} />}
      </Pressable>)}
    </View>}
  </View>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  control: { borderWidth: 1, borderColor: color.outline, borderRadius: radius.control, overflow: 'hidden', backgroundColor: color.card },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 13, paddingVertical: 9 },
  option: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  pressed: { backgroundColor: color.surfaceContainer },
  rotated: { transform: [{ rotate: '180deg' }] },
}));
