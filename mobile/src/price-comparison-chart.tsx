import { StyleSheet, View, type DimensionValue } from 'react-native';
import { money } from './api';
import { themedStyles, useFairBillTheme } from './theme';
import { CurrencyText } from './ui';

export function PriceComparisonChart({ billed, reference, difference, referenceLabel }:
  { billed: number; reference: number; difference: number; referenceLabel: string }) {
  const { ui, color } = useFairBillTheme();
  const styles = useStyles();
  const scale = Math.max(billed, reference, 1);
  const summary = difference === 0 ? 'The amounts match'
    : `${money(Math.abs(difference))} ${difference > 0 ? 'above' : 'below'} the reference price`;

  return <View style={ui.stack}>
    {[{ label: 'Billed', amount: billed, fill: color.primary },
      { label: referenceLabel, amount: reference, fill: color.outline }].map(bar => <View key={bar.label} style={styles.barGroup}>
      <CurrencyText style={ui.body}>{`${bar.label} · ${money(bar.amount)}`}</CurrencyText>
      <View style={styles.track} accessible={false} importantForAccessibility="no-hide-descendants">
        <View style={[styles.fill, { backgroundColor: bar.fill, width: `${100 * bar.amount / scale}%` as DimensionValue }]} />
      </View>
    </View>)}
    <CurrencyText accessibilityLiveRegion="polite" style={ui.label}>{summary}</CurrencyText>
  </View>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  barGroup: { gap: 4 },
  track: { height: 9, borderRadius: 5, overflow: 'hidden', backgroundColor: color.surfaceContainer },
  fill: { height: '100%', borderRadius: 5 },
}));
