import { radius, useFairBillTheme, themedStyles } from './theme';
import { AppIcon } from './icons';
import Animated from 'react-native-reanimated';
import { Illustration } from './illustrations';
import { evidenceReveal, surfaceReveal } from './motion';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Case, Finding, History, KINDS, Row, Source, money } from './api';
import { Disclosure } from './disclosure';
import { useAdvancedReview } from './review-display';
import { readSettlementAmounts, SettlementAmountRows } from './settlement-amounts';
import { font } from './typography';
import { Badge, Button, Card, CurrencyText, Divider, EmptyState, SectionHeader, Sheet } from './ui';

const RELATION: Record<Source['relation'], string> = {
  supports: 'Supports the question', contradicts: 'Challenges the question',
  context: 'Related evidence', patient_report: 'Patient report',
};

const RULES: Record<string, string> = {
  duplicates: 'Repeated charges and distinct service orders',
  quantities: 'Billed and documented quantities',
  settlement: 'Settlement deductions and cited policy clauses',
  patient_balance: 'Hospital bill and final cashless statement',
  patient_report: 'Patient-reported service receipt',
  line_arithmetic: 'Line quantity times unit price',
  net_payable_arithmetic: 'Gross total - advance paid',
  daily_unit_limit: 'Fictional daily unit limit',
  tariff: 'Fictional reference tariff',
  bill_total: 'Invoice total and sum of lines',
};

export interface EvidenceView {
  title: string;
  rule?: string;
  explanation: string;
  amount: number | null;
  evidence: Source[];
  status?: Finding['status'];
  selected?: number;
  settlement?: NonNullable<ReturnType<typeof readSettlementAmounts>> & { expected: number };
  patientBalances?: ReadonlyArray<readonly [string, number]>;
}

function sourceKey(source: Source) {
  return `${source.document_id}:${source.row_id}:${source.page}:${source.line}`;
}

function unique(sources: Source[]) {
  return [...new Map(sources.map((source) => [sourceKey(source), source])).values()];
}

const sourceNames: Record<Source['document_kind'], string> = {
  invoice: 'Invoice', policy: 'Policy', settlement: 'Settlement', service_record: 'Service record',
};

function sourceLabel(source: Source) {
  const name = source.document_id === 'second-order' ? 'Second lab order' : sourceNames[source.document_kind];
  return `${name} p.${source.page} · l.${source.line}`;
}

function SourceChips({ evidence, onPress }: { evidence: Source[]; onPress: (index: number) => void }) {
  const { color, ui } = useFairBillTheme();
  const styles = useStyles();
  if (!evidence.length) return null;
  return <View style={styles.chips}>
    {evidence.map((source, index) => <Pressable key={sourceKey(source)} accessibilityRole="button"
      accessibilityLabel={`View ${KINDS[source.document_kind]}, page ${source.page}, line ${source.line}`}
      onPress={() => onPress(index)} style={styles.chip}>
      <AppIcon name="file-text" size={14} color={color.primary} />
      <Text style={[ui.small, styles.chipLabel]}>{sourceLabel(source)}</Text>
    </Pressable>)}
  </View>;
}

function LedgerLine({ entry, subtract = false, supportingText, onEvidence }:
  { entry: EvidenceView; subtract?: boolean; supportingText?: string; onEvidence: (entry: EvidenceView) => void }) {
  const { ui, color } = useFairBillTheme();
  const styles = useStyles();
  const amount = subtract && entry.amount !== null ? money(-entry.amount) : money(entry.amount);
  return <View style={styles.ledgerLine}>
    <View style={ui.between}>
      <Text style={[ui.label, ui.grow]}>{entry.title}</Text>
      <Text selectable style={[ui.money, styles.value]}>{amount}</Text>
    </View>
    {!!supportingText && <CurrencyText style={ui.small}>{supportingText}</CurrencyText>}
    {entry.amount !== null && entry.evidence.length > 0 && <Pressable accessibilityRole="button"
      accessibilityLabel={`View sources for ${entry.title}`} onPress={() => onEvidence(entry)} style={styles.ledgerSource}>
      <AppIcon name="file-text" size={14} color={color.primary} />
      <Text style={styles.chipLabel}>{entry.evidence.length === 1 ? sourceLabel(entry.evidence[0]!)
        : `${entry.evidence.length} sources`}</Text>
    </Pressable>}
  </View>;
}

function invoiceSources(data: Case): Source[] {
  return data.documents.flatMap((doc) => doc.confirmed && doc.kind === 'invoice'
    ? doc.rows.filter((row) => row.type === 'invoice_total').map((row) => ({
      document_id: doc.id, document_kind: doc.kind, sha256: doc.sha256,
      page: row.page, line: row.line, row_id: row.id,
      quote: doc.pages[row.page - 1]?.split(/\r?\n/)[row.line - 1] ?? '',
      relation: 'context',
      basis: doc.edited_rows?.includes(row.id) ? 'patient_confirmed' : 'document',
    })) : []);
}

const conditionalTitle = 'Total if the questions are resolved';

export function isInsuranceFinding(finding: Finding) {
  return finding.check === 'settlement' || finding.check === 'patient_balance';
}

export function ReviewHeadline({ data, animate, detailed = true }: { data: Case; animate: boolean; detailed?: boolean }) {
  const { ui } = useFairBillTheme();
  const styles = useStyles();
  const active = data.findings.filter((finding) => !isInsuranceFinding(finding) && finding.status === 'active');
  const insurance = data.findings.filter((finding) => isInsuranceFinding(finding) && finding.status === 'active').length;
  const title = active.length ? `${active.length} open billing ${active.length === 1 ? 'question' : 'questions'}`
    : insurance ? `${insurance} insurance ${insurance === 1 ? 'question' : 'questions'} to review` : 'No open billing questions';
  const detail = active.length ? 'Open a question to see the charges and records behind it.'
    : insurance ? 'No open questions about the hospital charges.' : 'FairBill checked the confirmed charges.';
  return <Animated.View entering={animate ? surfaceReveal : undefined} style={styles.reviewHeadline}>
    <View style={ui.between}>
      <View style={[ui.grow, styles.headlineCopy]}>
        {detailed && <Text style={ui.label}>Review complete</Text>}
        <Text accessibilityRole="header" style={ui.heading}>{title}</Text>
        {detailed && <Text style={ui.body}>{detail}</Text>}
      </View>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Illustration name={!active.length && insurance ? 'evidence' : 'balance'} size={52} />
      </View>
    </View>
  </Animated.View>;
}

export function ScenarioCard({ data, stale, onEvidence }:
  { data: Case; stale: boolean; onEvidence: (entry: EvidenceView) => void }) {
  const styles = useStyles();
  const scenario = data.scenario;
  if (!scenario) return null;
  const invoices = scenario.sources?.billed ?? (stale ? [] : invoiceSources(data));
  const adjustments = data.findings.filter((finding) => scenario.included.includes(finding.id));
  const adjustmentSources = scenario.sources?.adjustments ?? unique(adjustments.flatMap((finding) => finding.evidence));
  const hasConditional = scenario.conditional !== null && scenario.conditional !== scenario.billed
    && scenario.adjustments !== null && scenario.adjustments > 0;
  const estimateExplanation = 'This estimate assumes billing agrees with the included questions.';
  return <View style={styles.ledger}>
    <SectionHeader>{stale ? 'Previous calculation' : 'Bill summary'}</SectionHeader>
    <LedgerLine onEvidence={onEvidence} entry={{
      title: 'Invoice total', amount: scenario.billed, explanation: 'Total from the confirmed hospital invoice.', evidence: invoices,
    }} />
    {hasConditional && <>
      <LedgerLine onEvidence={onEvidence} subtract entry={{
        title: 'Potential adjustment', amount: scenario.adjustments, explanation: 'Billing questions included in this calculation.',
        rule: [...new Set(adjustments.map((finding) => RULES[finding.check]).filter(Boolean))].join(' · '),
        evidence: adjustmentSources,
      }} />
      <LedgerLine onEvidence={onEvidence} supportingText={estimateExplanation} entry={{
        title: conditionalTitle, amount: scenario.conditional, explanation: estimateExplanation,
        rule: 'Invoice total and supported billing adjustments',
        evidence: scenario.sources?.conditional ?? unique([...invoices, ...adjustmentSources]),
      }} />
    </>}
    {!scenario.reconciled && <Text style={styles.ledgerNote}>Check that the printed total matches the confirmed charges before estimating adjustments.</Text>}
    {scenario.unresolved_deduction !== null && scenario.unresolved_deduction > 0 &&
      <LedgerLine onEvidence={onEvidence} supportingText="Kept separate from the bill calculation." entry={{
        title: 'Insurance deduction', amount: scenario.unresolved_deduction,
        explanation: 'This deduction appears on the insurance settlement statement.',
        evidence: scenario.sources?.unresolved_deduction ?? unique(data.findings.filter((finding) =>
          finding.check === 'settlement' && finding.status === 'active').flatMap((finding) => finding.evidence)),
      }} />}
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={styles.perforation}>
      {Array.from({ length: 12 }, (_, index) => <View key={index} style={styles.perforationHole} />)}
    </View>
  </View>;
}

function revisionChange(data: Case, item: History) {
  const previous = data.history[data.history.findIndex((revision) => revision.revision === item.revision) - 1];
  const before = new Map(previous?.findings.map((finding) => [finding.id, finding]));
  const withdrawn = item.findings.filter((finding) =>
    finding.status === 'withdrawn' && before.get(finding.id)?.status === 'active');
  const oldTotal = previous?.scenario.conditional;
  const total = item.scenario.conditional;
  const movement = oldTotal == null || total == null ? null : total - oldTotal;
  const secondOrder = withdrawn.some((finding) => finding.check === 'duplicates'
    && finding.evidence.some((source) => source.document_id === 'second-order' && source.relation === 'contradicts'));
  return { previous, withdrawn, movement, secondOrder };
}

function signedMoney(amount: number) {
  return amount > 0 ? `+${money(amount)}` : money(amount);
}

export function ReviewChange({ data, onEvidence, onRevision }:
  { data: Case; onEvidence: (entry: EvidenceView) => void; onRevision: (item: History) => void }) {
  const { ui } = useFairBillTheme();
  const styles = useStyles();
  const item = data.history.at(-1);
  if (!item) return null;
  const { previous, withdrawn, movement, secondOrder } = revisionChange(data, item);
  const [first] = withdrawn;
  const stillOpen = item.findings.filter(finding => finding.status === 'active' && !isInsuranceFinding(finding));
  const evidence = unique(withdrawn.flatMap((finding) => finding.evidence));
  if (!first) return null;
  return <Animated.View entering={evidenceReveal} style={styles.withdrawal}>
    <View style={ui.between}>
      <Illustration name="corrected" size={36} />
      <Text style={[ui.label, ui.grow]}>{withdrawn.length} {withdrawn.length === 1 ? 'question' : 'questions'} withdrawn</Text>
      {movement !== null && movement !== 0 && <Text style={[ui.money, styles.value]}>{signedMoney(movement)}</Text>}
    </View>
    <Text style={ui.body}>{secondOrder ? 'The second lab order explains the repeat test.' : first.explanation}
      {movement !== null && movement !== 0 ? ' This changed the conditional total.' : ''}</Text>
    {stillOpen.length > 0 && <Text style={ui.body}>Still open: {stillOpen[0]?.title}{stillOpen.length > 1
      ? ` and ${stillOpen.length - 1} more.` : '.'}</Text>}
    <SourceChips evidence={evidence} onPress={(selected) => onEvidence({
      title: 'Why the questions were withdrawn', explanation: withdrawn.map((finding) => finding.explanation).join(' '),
      amount: null, status: 'withdrawn', evidence, selected,
    })} />
    {previous && <Button label="See previous check" tone="ghost" onPress={() => onRevision(previous)} />}
    <Button label="See current check" tone="ghost" onPress={() => onRevision(item)} />
  </Animated.View>;
}

export function FindingCard({ finding, onPress, detailed = true, settlementRow, invoiceBalanceRow }:
  { finding: Finding; onPress: (entry: EvidenceView) => void; detailed?: boolean; settlementRow?: Row; invoiceBalanceRow?: Row }) {
  const { ui, color } = useFairBillTheme();
  const styles = useStyles();
  const withdrawn = finding.status === 'withdrawn';
  const isArithmetic = finding.check === 'net_payable_arithmetic' || finding.check === 'line_arithmetic';
  const entry: EvidenceView = { ...finding, rule: RULES[finding.check], evidence: unique(finding.evidence) };
  if (finding.status === 'active' && finding.check === 'patient_balance'
      && invoiceBalanceRow?.type === 'patient_balance' && invoiceBalanceRow.amount != null
      && settlementRow?.type === 'patient_balance' && settlementRow.amount != null
      && Math.abs(invoiceBalanceRow.amount - settlementRow.amount) === finding.amount) {
    entry.patientBalances = [['Hospital bill', invoiceBalanceRow.amount], ['Insurer statement', settlementRow.amount]];
    return <View style={styles.finding}>
      <Text style={ui.label}>{entry.title}</Text>
      <SettlementAmountRows rows={entry.patientBalances} />
      <View style={styles.settlementFooter}>
        <Badge tone="amber">{`${money(finding.amount)} difference`}</Badge>
        <Button label="View both sources" tone="ghost" icon="arrow-up-right" onPress={() => onPress(entry)} />
      </View>
      {detailed && <Text style={ui.small}>Both documents show the same bill number.</Text>}
    </View>;
  }
  const amounts = !withdrawn && finding.check === 'settlement' ? readSettlementAmounts(settlementRow) : undefined;
  if (amounts && settlementRow) {
    const expected = amounts.claimed - amounts.admitted;
    if (expected >= 0 && expected !== amounts.reported && Math.abs(expected - amounts.reported) === finding.amount) {
      entry.title = settlementRow.description;
      entry.rule = undefined;
      entry.settlement = { ...amounts, expected };
    }
  }
  if (entry.settlement) {
    const { expected, reported } = entry.settlement;
    const difference = `${money(Math.abs(expected - reported))} ${reported < expected ? 'less' : 'more'} than calculated`;
    return <View style={styles.finding}>
      <Text style={ui.label}>{entry.title}</Text>
      <SettlementAmountRows rows={[
        ['Deduction on statement', reported], ['Calculated deduction', expected],
      ]} />
      <View style={styles.settlementFooter}>
        <Badge tone="amber">{difference}</Badge>
        <Button label="View calculation" tone="ghost" icon="arrow-up-right" onPress={() => onPress(entry)} />
      </View>
    </View>;
  }
  return <View style={[styles.finding, withdrawn && styles.withdrawnFinding]}>
    {(detailed || withdrawn || finding.status === 'linked') && <View style={ui.row}>
      <AppIcon name={withdrawn ? 'check-circle' : finding.status === 'linked' ? 'link' : 'help-circle'} size={16} color={color.primary} />
      <Badge tone={withdrawn ? 'neutral' : finding.status === 'linked' ? 'green' : 'amber'}>
      {withdrawn ? 'Withdrawn' : finding.status === 'linked' ? 'Clause linked' : 'Ask billing'}
      </Badge>
    </View>}
    <Pressable onPress={() => onPress(entry)} accessibilityRole="button"
      accessibilityLabel={`${finding.title}, ${withdrawn ? 'withdrawn' : finding.amount === null ? finding.status : money(finding.amount)}. View evidence`}
      style={[ui.between, styles.findingHeading]}>
      <Text style={[ui.label, ui.grow]}>{finding.title}</Text>
      {!isArithmetic && finding.amount !== null && <Text style={[ui.money, styles.value]}>{money(finding.amount)}</Text>}
      <AppIcon name="arrow-up-right" size={17} color={color.primary} />
    </Pressable>
    {detailed && entry.rule && <Text style={ui.small}>{entry.rule}</Text>}
    {(detailed || (!withdrawn && (isArithmetic || isInsuranceFinding(finding)))) &&
      <CurrencyText style={ui.body}>{finding.explanation}</CurrencyText>}
    {detailed && <SourceChips evidence={entry.evidence} onPress={(selected) => onPress({ ...entry, selected })} />}
  </View>;
}

export function Evidence({ entry, canOpenSource, onSource, onClose }:
  { entry: EvidenceView; canOpenSource: (source: Source) => boolean;
    onSource: (source: Source) => void; onClose: () => void }) {
  const { ui } = useFairBillTheme();
  const styles = useStyles();
  const advancedReview = useAdvancedReview();
  const [opened, setOpened] = useState<number | null>(entry.selected ?? 0);
  const order = entry.evidence.map((source, index) => ({ source, index }));
  const selected = entry.selected;
  if (selected !== undefined) {
    const focused = order.splice(selected, 1)[0];
    if (focused) order.unshift(focused);
  }
  return <Sheet title="Linked evidence" onClose={onClose} bottom>
    <ScrollView contentContainerStyle={ui.content}>
      <Animated.View entering={evidenceReveal}>
      <Card tone="tonal">
        {entry.settlement ? <>
          <View style={ui.between}>
            <View style={ui.grow}><SectionHeader>Deduction calculation</SectionHeader><Text style={ui.body}>{entry.title}</Text></View>
            <Illustration name="evidence" size={38} />
          </View>
          <SettlementAmountRows rows={[
            ['Claimed', entry.settlement.claimed], ['Admitted', entry.settlement.admitted],
            ['Calculated deduction', entry.settlement.expected], ['Deduction on statement', entry.settlement.reported],
          ]} />
          <Badge tone="amber">{`${money(Math.abs(entry.settlement.expected - entry.settlement.reported))} difference`}</Badge>
          <Text style={ui.small}>Ask the insurer how it calculated the deduction.</Text>
        </> : <>
          <View style={ui.between}><View style={ui.grow}><SectionHeader>{entry.title}</SectionHeader></View><Illustration name="evidence" size={42} /></View>
          {entry.status === 'withdrawn' && <Badge tone="neutral">Finding withdrawn</Badge>}
          {entry.patientBalances && <SettlementAmountRows rows={entry.patientBalances} />}
          {entry.patientBalances ? <Badge tone="amber">{`${money(entry.amount)} difference`}</Badge>
            : entry.amount !== null && <Text style={[ui.money, styles.value]}>{money(entry.amount)}</Text>}
          {(!entry.patientBalances || advancedReview) && entry.rule && <Text style={ui.small}>Rule · {entry.rule}</Text>}
          {entry.patientBalances && !advancedReview
            ? <Text style={ui.body}>Ask billing and the insurer to explain the difference.</Text>
            : <CurrencyText style={ui.body}>{entry.explanation}</CurrencyText>}
        </>}
      </Card>
      </Animated.View>
      {order.length > 0 && <SectionHeader>Source records</SectionHeader>}
      {order.map(({ source, index }) => <Card key={sourceKey(source)}>
        <Badge tone={source.relation === 'contradicts' ? 'amber' : source.relation === 'supports' ? 'green' : 'neutral'}>
          {RELATION[source.relation]}
        </Badge>
        <Text style={ui.label}>{entry.rule === RULES.net_payable_arithmetic
          ? ['Gross total', 'Advance paid', 'Net payable'][index] ?? KINDS[source.document_kind]
          : KINDS[source.document_kind]}</Text>
        <Text style={ui.small}>Page {source.page} · Line {source.line}
          {source.basis === 'patient_confirmed' ? ' · Patient-edited row' : ''}</Text>
        {advancedReview ? <Disclosure label={opened === index ? 'Hide source line' : 'View source line'} open={opened === index}
          onToggle={() => setOpened(opened === index ? null : index)}>
          <Animated.View entering={evidenceReveal}>
            <CurrencyText selectable style={styles.excerpt}>{source.quote || 'No source excerpt is available for this row.'}</CurrencyText>
          </Animated.View>
          {canOpenSource(source) && <Button label="Open document at this line" icon="file-text" tone="ghost" onPress={() => onSource(source)} />}
          <Text selectable style={styles.hash}>Source fingerprint {source.sha256.slice(0, 12)}</Text>
        </Disclosure> : canOpenSource(source) && <Button label="Open document at this line" icon="file-text" tone="ghost" onPress={() => onSource(source)} />}
      </Card>)}
      {!entry.evidence.length && <EmptyState>No source excerpts are available for this finding.</EmptyState>}
    </ScrollView>
  </Sheet>;
}

export function RevisionComparison({ data, item }: { data: Case; item: History }) {
  const { ui, color } = useFairBillTheme();
  const styles = useStyles();
  const { previous, movement } = revisionChange(data, item);
  const oldFindings = new Map(previous?.findings.map((finding) => [finding.id, finding]));
  const changed = item.findings.filter((finding) => {
    const before = oldFindings.get(finding.id);
    return before?.status !== finding.status || before.amount !== finding.amount;
  });
  const priorSources = new Set(previous?.findings.flatMap((finding) => finding.evidence.map((source) => source.document_id)));
  const addedSources = previous ? [...new Map(item.findings.flatMap((finding) => finding.evidence)
    .filter((source) => !priorSources.has(source.document_id))
    .map((source) => [source.document_id, source])).values()] : [];
  const addedDocs = data.timeline.some((event) => previous && event.revision > previous.revision
    && event.revision <= item.revision && event.title === 'Document added');

  return <View style={ui.stack}>
    <Text style={ui.small}>Conditional total</Text>
    <View style={styles.comparison}>
      {previous && <><Text style={ui.money}>{money(previous.scenario.conditional)}</Text>
        <AppIcon name="arrow-right" size={15} color={color.muted} /></>}
      <Text style={[ui.money, styles.value]}>{money(item.scenario.conditional)}</Text>
      {movement !== null && movement !== 0 && <Text style={ui.money}>({signedMoney(movement)})</Text>}
    </View>
    {addedSources.map((source) => <Text key={source.document_id} style={ui.small}>
      Evidence linked · {source.document_id === 'second-order' ? 'Second lab order' : KINDS[source.document_kind]}
    </Text>)}
    {addedDocs && !addedSources.length && <Text style={ui.small}>Document added since the previous investigation.</Text>}
    {previous && changed.map((finding) => <Text key={finding.id} style={ui.small}>
      {finding.status === 'withdrawn' ? 'Withdrawn' : finding.status === 'linked' ? 'Clause linked' : 'Updated'} · {finding.title}
    </Text>)}
  </View>;
}

export function revisionTitle(data: Case, item: History) {
  const { previous, withdrawn, secondOrder } = revisionChange(data, item);
  if (secondOrder) return 'Second lab order reviewed';
  if (withdrawn.length) return 'Billing questions withdrawn';
  return previous ? 'Billing review updated' : 'First billing review';
}

export function Timeline({ data, onRevision }: { data: Case; onRevision: (revision: History) => void }) {
  const { ui, color } = useFairBillTheme();
  const styles = useStyles();
  return <>
    <SectionHeader>Case revisions</SectionHeader>
    {!data.history.length && <EmptyState>Run an investigation to record the first revision.</EmptyState>}
    <View style={ui.stack}>
      {[...data.history].reverse().map((item, index) => <View key={item.revision} style={styles.revisionRow}>
        <View style={styles.rail} importantForAccessibility="no">
          <View style={[styles.dot, index === 0 && styles.currentDot]} />
          {index < data.history.length - 1 && <View style={styles.railLine} />}
        </View>
        <Pressable accessibilityRole="button" onPress={() => onRevision(item)} style={[ui.card, ui.grow]}>
          <View style={ui.between}>
            <View style={ui.grow}><Text style={ui.label}>{revisionTitle(data, item)}</Text>
              <Text style={ui.small}>Revision {item.revision}</Text></View>
            {index === 0 && <Badge>Latest</Badge>}
            <AppIcon name="chevron-right" color={color.primary} size={17} />
          </View>
          <RevisionComparison data={data} item={item} />
        </Pressable>
      </View>)}
    </View>
    <SectionHeader>Activity</SectionHeader>
    <Card>
      {[...data.timeline].reverse().map((item, index) => <View key={item.id} style={ui.stack}>
        {index > 0 && <Divider />}
        <Text style={ui.kicker}>{item.role.toUpperCase()} · REVISION {item.revision}</Text>
        <Text style={ui.label}>{item.title}</Text>
        <Text style={ui.small}>{item.detail}</Text>
      </View>)}
    </Card>
  </>;
}

const useStyles = themedStyles(({ color, ui }) => StyleSheet.create({
  revisionRow: { flexDirection: 'row', gap: 10 },
  rail: { alignItems: 'center', width: 16, paddingTop: 22 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: color.primary },
  currentDot: { backgroundColor: color.primary },
  railLine: { width: 1, flex: 1, backgroundColor: color.line, marginBottom: -10 },
  reviewHeadline: { ...ui.card, backgroundColor: color.primaryContainer },
  headlineCopy: { gap: 4 },
  ledger: { gap: 4, padding: 14, paddingBottom: 0, backgroundColor: color.card, borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  ledgerNote: { ...ui.small, paddingBottom: 10 },
  ledgerSource: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: 48, gap: 6 },
  perforation: { flexDirection: 'row', justifyContent: 'space-between' },
  perforationHole: { width: 8, height: 5, borderTopLeftRadius: 5, borderTopRightRadius: 5, backgroundColor: color.paper },
  excerpt: { ...ui.body, fontFamily: font.mono, fontSize: 13, lineHeight: 20, padding: 10,
    borderRadius: 8, backgroundColor: color.surfaceContainer },
  ledgerLine: { gap: 6, paddingVertical: 10, borderTopColor: color.line, borderTopWidth: StyleSheet.hairlineWidth },
  finding: { ...ui.card, gap: 7 },
  withdrawnFinding: { backgroundColor: color.surfaceContainer, paddingHorizontal: 12, paddingBottom: 10 },
  withdrawal: { ...ui.card, backgroundColor: color.secondaryContainer, borderRadius: radius.card },
  hash: { color: color.muted, fontSize: 12, fontVariant: ['tabular-nums'] },
  value: { fontSize: 17, maxWidth: '56%', flexShrink: 1, textAlign: 'right' },
  comparison: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  findingHeading: { minHeight: 44 },
  settlementFooter: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { minHeight: 44, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 8, paddingVertical: 5, borderWidth: 1, borderRadius: 6, borderColor: color.line },
  chipLabel: { flexShrink: 1, color: color.primary },
}));
