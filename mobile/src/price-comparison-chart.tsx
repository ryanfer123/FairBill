import { StyleSheet, View, type DimensionValue } from 'react-native';
import { money } from './api';
import { themedStyles, useFairBillTheme } from './theme';
import { CurrencyText } from './ui';

export function PriceComparisonChart({ billed, reference, difference, referenceLabel }:
  { billed: number; reference: number; difference: number; referenceLabel: string }) {
  const { ui, color } = useFairBillTheme();
  const styles = useStyles();
  const scale = Math.max(billed, reference, 100);
  const summary = difference === 0 ? 'The amounts match'
    : `${money(Math.abs(difference))} ${difference > 0 ? 'above' : 'below'} the reference price`;
  const bars = [
    { label: 'Billed', amount: billed, fill: color.primary, gap: Math.max(difference, 0) },
    { label: referenceLabel, amount: reference, fill: color.outline, gap: Math.max(-difference, 0) },
  ];

  return <View style={ui.stack}>
    {bars.map(bar => <View key={bar.label} style={styles.barGroup}>
      <CurrencyText style={ui.body}>{`${bar.label} · ${money(bar.amount)}`}</CurrencyText>
      <View style={styles.track} accessible={false} importantForAccessibility="no-hide-descendants">
        <View style={[styles.fill, { backgroundColor: bar.fill, width: `${100 * bar.amount / scale}%` as DimensionValue }]} />
        {bar.gap > 0 && <View style={[styles.gap, {
          left: `${100 * (bar.amount - bar.gap) / scale}%`,
          width: `${100 * bar.gap / scale}%`,
        }]} />}
      </View>
    </View>)}
    <View style={styles.scale} accessible={false} importantForAccessibility="no-hide-descendants">
      <CurrencyText style={ui.small}>{money(0)}</CurrencyText>
      <CurrencyText style={ui.small}>{money(scale)}</CurrencyText>
    </View>
    <CurrencyText accessibilityLiveRegion="polite" style={ui.label}>{summary}</CurrencyText>
  </View>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  barGroup: { gap: 4 },
  track: { height: 11, borderRadius: 6, overflow: 'hidden', backgroundColor: color.surfaceContainer },
  fill: { height: '100%', borderRadius: 6 },
  gap: {
    position: 'absolute', height: '100%', backgroundColor: color.question,
    borderLeftWidth: 2, borderLeftColor: color.card,
  },
  scale: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 8,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.outline, paddingTop: 4,
  },
}));
