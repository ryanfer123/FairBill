import { StyleSheet, Text, View } from 'react-native';
import { money, type Row } from './api';
import { radius, themedStyles, useFairBillTheme } from './theme';

export function readSettlementAmounts(row?: Row) {
  if (row?.type !== 'deduction' || row.amount == null || row.claimed_amount == null || row.admitted_amount == null) return;
  return { claimed: row.claimed_amount, admitted: row.admitted_amount, reported: row.amount };
}

export function SettlementAmountRows({ rows }: { rows: ReadonlyArray<readonly [string, number]> }) {
  const { ui } = useFairBillTheme();
  const styles = useStyles();
  return <View style={styles.panel}>
    {rows.map(([label, amount], index) => <View key={label} style={[styles.row, index > 0 && styles.divider]}>
      <Text style={[ui.small, styles.label]}>{label}</Text>
      <Text style={[ui.money, styles.amount]}>{money(amount)}</Text>
    </View>)}
  </View>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  panel: { borderColor: color.line, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.control,
    backgroundColor: color.card, paddingHorizontal: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between',
    columnGap: 12, rowGap: 2, paddingVertical: 7 },
  divider: { borderTopColor: color.line, borderTopWidth: StyleSheet.hairlineWidth },
  label: { flexShrink: 1 },
  amount: { flexShrink: 0, fontSize: 16 },
}));
