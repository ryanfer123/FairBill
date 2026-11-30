import { StyleSheet, Text, View } from 'react-native';
import { Illustration } from './illustrations';
import { themedStyles, useFairBillTheme } from './theme';
import { Card, CurrencyText, Divider, SectionHeader } from './ui';

const sectionNames = ['Evidence review', 'Revision history', 'Approved letter | Simulation only'];

export function PacketPreview({ lines, revision, live }: { lines: string[]; revision: number; live: boolean }) {
  const { ui } = useFairBillTheme();
  const styles = useStyles();
  const summary = { title: 'Amounts at a glance', lines: [] as string[] };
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
    if (line === 'Conditional adjustments: ₹0.00') return [];
    const parts = /^([^:]+): (₹.*|Unavailable|−₹.*)$/.exec(line);
    return parts?.[1] && parts[2] ? [{ line, label: parts[1], amount: parts[2] }] : [];
  });
  const listed = new Set([...amounts.map(({ line }) => line), 'Conditional adjustments: ₹0.00']);
  const questions = details.find(({ title }) => title === 'Evidence review');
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
        ? 'Use this summary when you ask about a charge. The PDF leaves out uploaded bills and draft letters.'
        : 'Use this summary when you ask about a charge.'}</Text>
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
    {questions && <View style={ui.stack}>
      <SectionHeader>What to ask about</SectionHeader>
      {questions.lines.join('\n').split(/\n{2,}/).filter((block) => block.trim()).map((block, index) => {
        const [headline = '', ...notes] = block.trim().split('\n');
        const [title, status, amount] = headline.split('  |  ');
        const sources = notes.filter((line) => line.startsWith('Source: ') || /^  .+: page \d/.test(line));
        return <Card key={index}>
          {status ? <>
            <Text style={ui.small}>{status === 'Active' ? 'Open question' : 'Closed after review'}</Text>
            <Text style={ui.label}>{title}</Text>
            {amount && <CurrencyText style={ui.money}>{amount}</CurrencyText>}
          </> : <Text style={ui.body}>{headline}</Text>}
          {notes.filter((line) => !sources.includes(line)).map((line, pos) =>
            <CurrencyText key={pos} selectable style={ui.body}>{line.trim()}</CurrencyText>)}
          {!!sources.length && <>
            <Divider />
            <Text style={ui.label}>Where to look</Text>
            {sources.map((line, pos) => <Text key={pos} selectable style={ui.small}>
              {line.trim().replace(/^Source: /, '').split('  |  ')[0]}
            </Text>)}
          </>}
        </Card>;
      })}
    </View>}
    {details.filter(({ title }) => title !== 'Evidence review').map(({ title, lines: entries }) => <Card key={title}>
      <SectionHeader>{title === 'Revision history' ? 'Earlier reviews' : title}</SectionHeader>
      {entries.filter(line => line.trim()).map((line, index) =>
        <CurrencyText key={index} selectable style={ui.body}>{line}</CurrencyText>)}
    </Card>)}
  </>;
}

const useStyles = themedStyles(() => StyleSheet.create({
  amountRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  amountLabel: { flexShrink: 1 },
}));
