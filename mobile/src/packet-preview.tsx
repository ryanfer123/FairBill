import { StyleSheet, Text, View } from 'react-native';
import { Illustration } from './illustrations';
import { themedStyles, useFairBillTheme } from './theme';
import { Card, CurrencyText, Divider, SectionHeader } from './ui';

const sectionNames = ['Evidence review', 'Revision history', 'Approved letter | Simulation only'];

export function PacketPreview({ lines, revision, live }: { lines: string[]; revision: number; live: boolean }) {
  const { ui } = useFairBillTheme();
  const styles = useStyles();
  const summary = { title: 'Invoice and deductions', lines: [] as string[] };
  const details: typeof summary[] = [];
  let section = summary;
  for (const line of lines.slice(2)) {
    if (sectionNames.includes(line)) {
      section = { title: line, lines: [] };
      details.push(section);
    } else {
      section.lines.push(line);
    }
  }
  const amounts = summary.lines.flatMap((line) => {
    const parts = /^([^:]+): (₹.*|Unavailable|−₹.*)$/.exec(line);
    return parts?.[1] && parts[2] ? [{ line, label: parts[1], amount: parts[2] }] : [];
  });
  const listed = new Set(amounts.map(({ line }) => line));
  return <>
    <Card tone="tonal">
      <View style={ui.row}>
        <Illustration name="packet" size={64} />
        <View style={[ui.grow, ui.stack]}>
          <Text style={ui.small}>{live ? `Case revision ${revision}` : lines[1]}</Text>
          <SectionHeader>Evidence you can share</SectionHeader>
        </View>
      </View>
      <Text style={ui.body}>{live
        ? 'The PDF includes billing questions, amounts and source locations. It leaves out your uploaded bills and draft letters.'
        : 'The PDF includes billing questions, amounts and source locations.'}</Text>
    </Card>
    {summary.lines.some((line) => line.trim()) && <Card>
      <SectionHeader>{summary.title}</SectionHeader>
      {amounts.map(({ label, amount }, index) => <View key={label} style={ui.stack}>
        {index > 0 && <Divider />}
        <View style={styles.amountRow}>
          <Text style={[ui.body, styles.amountLabel]}>{label}</Text>
          <CurrencyText selectable style={ui.label}>{amount}</CurrencyText>
        </View>
      </View>)}
      {summary.lines.filter((line) => line.trim() && !listed.has(line)).map((line, index) =>
        <CurrencyText key={index} selectable style={ui.small}>{line}</CurrencyText>)}
    </Card>}
    {details.map(({ title, lines: entries }) => {
      const blocks = entries.join('\n').split(/\n{2,}/).filter(block => block.trim());
      return <Card key={title}>
        <SectionHeader>{title === 'Evidence review' ? 'Questions and their sources' : title}</SectionHeader>
        {blocks.length === 0 && title === 'Evidence review'
          ? <Text style={ui.body}>There are no billing questions in this revision.</Text>
          : blocks.map((block, index) => <View key={index} style={ui.stack}>
            {index > 0 && <Divider />}
            <CurrencyText selectable style={ui.body}>{block.trim()}</CurrencyText>
          </View>)}
      </Card>;
    })}
  </>;
}

const useStyles = themedStyles(() => StyleSheet.create({
  amountRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  amountLabel: { flexShrink: 1 },
}));
