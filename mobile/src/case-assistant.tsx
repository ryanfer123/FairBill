import Animated from 'react-native-reanimated';
import { quickReveal } from './motion';
import { radius, themedStyles, useFairBillTheme } from './theme';
import { useEffect, useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, View } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import type { Action, Case, Kind } from './api';
import { classifyRequest, type CaseGoal, type Intent, type StoredCaseGoal } from './case-intent';
import { AppIcon, type IconName } from './icons';
import { Disclosure } from './disclosure';
import { ReviewArt } from './review-art';
import { policyTaskLabel, policyTaskStatus, type PolicyTask } from './policy-lookup-tasks';
import { Button, Card, Input, SectionHeader, Sheet } from './ui';

export type AssistantAction =
  | { type: 'intake'; kind: Kind }
  | { type: 'document'; id: string }
  | { type: 'prepare'; action: Action }
  | { type: 'finding'; id: string }
  | { type: 'evidence' | 'result' | 'investigate' | 'packet' | 'assistance' | 'prices' };

export type SavedPlan = { request: string; revision: number; intent: Intent };

type Props = {
  data: Case;
  busy: boolean;
  canAct: boolean;
  canAddEvidence: boolean;
  canReviewDocuments: boolean;
  supportsAssistance: boolean;
  supportsPolicyLookup: boolean;
  policyTask?: PolicyTask;
  supportsPriceChecks: boolean;
  priceStatus?: string;
  live: boolean;
  savedPlan?: SavedPlan;
  onPlan: (plan: SavedPlan) => void;
  onAction: (action: AssistantAction) => void;
  onClose: () => void;
};

const goals = {
  source: ['Find the bill source', 'Show the evidence behind a finding'],
  review: ['Check the extracted lines', 'Review the scanned charges'],
  investigate: ['Check the bill for issues', 'Check this bill for duplicate charges'],
  insurance: ['Understand an insurance deduction', 'Check my insurer’s settlement advice'],
  prices: ['Check hospital and medicine prices', 'Compare surgery and medicine prices'],
  letter: ['Draft a clarification letter', 'Draft a letter to billing'],
  packet: ['Prepare an evidence packet', 'Create a redacted PDF packet'],
  call: ['Prepare for a billing call', 'Prepare a billing call script'],
  assistance: ['Find help paying the bill', 'Find financial assistance'],
} as const;
type Goal = CaseGoal;
type Step = { label: string; action: AssistantAction };

const taskIcons: Record<Goal, IconName> = {
  source: 'file-text', review: 'check', investigate: 'search', insurance: 'shield',
  prices: 'receipt', letter: 'mail', packet: 'download', call: 'phone', assistance: 'heart',
};

function TaskList({ tasks, busy, onSelect }: {
  tasks: Goal[]; busy: boolean; onSelect: (task: Goal) => void;
}) {
  const { color, ui } = useFairBillTheme();
  const styles = useAssistantStyles();
  return <View style={styles.taskList}>
    {tasks.map((task, index) => <TouchableRipple key={task} accessibilityRole="button"
      accessibilityLabel={goals[task][0]} disabled={busy} onPress={() => onSelect(task)}
      style={index > 0 && styles.taskDivider}>
      <View style={[ui.row, styles.taskRow]}>
        <View style={styles.taskIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <AppIcon name={taskIcons[task]} size={19} color={color.primary} />
        </View>
        <Text style={[ui.label, ui.grow]}>{goals[task][0]}</Text>
        <AppIcon name="chevron-right" size={17} color={color.primary} />
      </View>
    </TouchableRipple>)}
  </View>;
}

export function resumeCaseGoal(goal: StoredCaseGoal): SavedPlan {
  return { request: goals[goal.intent][1], revision: goal.revision, intent: goal.intent };
}

function makePlan(goal: Goal, props: Props): { next?: Step; explanation?: string } {
  const { data, canReviewDocuments, canAddEvidence, canAct, supportsAssistance, supportsPolicyLookup, supportsPriceChecks, live } = props;
  const invoice = data.documents.find((doc) => doc.kind === 'invoice');
  const pending = data.documents.find((doc) => !doc.confirmed);
  const reviewed = data.investigated_revision === data.revision;
  const addBill = canAddEvidence ? { label: 'Add a bill', action: { type: 'intake', kind: 'invoice' } as const } : undefined;
  const pendingStep = pending && canReviewDocuments ? { label: 'Confirm the document lines',
    action: { type: 'document', id: pending.id } as const } : undefined;
  const run = { label: data.history.length ? 'Recheck with new evidence' : 'Run bill checks',
    action: { type: 'investigate' } as const };

  if (goal === 'assistance') {
    if (supportsPolicyLookup && props.policyTask) return {
      next: { label: policyTaskLabel(props.policyTask), action: { type: 'assistance' } },
      explanation: policyTaskStatus(props.policyTask),
    };
    return {
      next: supportsAssistance ? { label: live ? 'View assistance resources' : 'Check financial assistance',
        action: { type: 'assistance' } } : undefined,
      explanation: supportsPolicyLookup ? 'Choose the campus to check its published assistance page.'
        : supportsAssistance ? undefined : 'Assistance resources are unavailable for this case.' };
  }
  if (goal === 'source' || goal === 'review') {
    const doc = pending ?? invoice ?? data.documents[0];
    if (!doc) return { next: addBill };
    return { next: goal === 'review' && canReviewDocuments
      ? { label: 'Open document lines', action: { type: 'document', id: doc.id } }
      : { label: 'Open evidence', action: { type: 'evidence' } } };
  }

  const finalStep: Step = goal === 'letter' ? { label: 'Draft a letter', action: { type: 'prepare', action: 'letter' } }
    : goal === 'call' ? { label: 'Prepare a call script', action: { type: 'prepare', action: 'call' } }
    : goal === 'packet' ? { label: 'Preview redacted PDF', action: { type: 'packet' } }
    : { label: 'Open review results', action: { type: 'result' } };
  if (!invoice) return { next: addBill, explanation: addBill ? undefined : 'This case has no invoice.' };
  if (pending) return { next: pendingStep, explanation: pendingStep ? undefined : 'This case has unconfirmed evidence.' };
  if (goal === 'prices') return supportsPriceChecks
    ? { next: { label: 'Open price check', action: { type: 'prices' } },
      explanation: props.priceStatus ?? 'Check a published rate, hospital quote or printed medicine pack price.' }
    : { explanation: 'Price checks are unavailable for this case.' };
  if (goal === 'insurance' && !data.documents.some((doc) => doc.kind === 'settlement' && doc.confirmed)) {
    return { next: canAddEvidence ? { label: 'Add final settlement advice', action: { type: 'intake', kind: 'settlement' } } : undefined,
      explanation: 'The final settlement advice shows what the insurer allowed and deducted.' };
  }
  if (!reviewed) return { next: run };
  if (goal === 'insurance') {
    const balance = data.findings.find((finding) => finding.check === 'patient_balance' && finding.status === 'active');
    if (balance) return { next: { label: 'Compare the hospital and insurer amounts', action: { type: 'finding', id: balance.id } } };
    const question = data.findings.find((finding) => finding.check === 'settlement' && finding.status === 'active');
    return question ? { next: { label: 'Open the deduction evidence', action: { type: 'finding', id: question.id } } }
      : { next: finalStep, explanation: 'There is no open insurance question in the current review.' };
  }
  if (goal !== 'investigate' && !canAct) return { explanation: 'This case cannot prepare outreach or exports.' };

  const noFindings = data.findings.every((item) => item.status !== 'active');
  return { next: finalStep, explanation: noFindings && (goal === 'letter' || goal === 'call')
    ? 'The current review has no open findings. You can still request an itemised bill.' : undefined };
}

export function CaseAssistant(props: Props) {
  const { ui } = useFairBillTheme();
  const styles = useAssistantStyles();
  const [showMore, setShowMore] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState(false);
  const [request, setRequest] = useState(props.savedPlan?.request ?? '');
  const saved = props.savedPlan;
  useEffect(() => {
    if (saved) setRequest(current => current || saved.request);
  }, [saved]);
  const matching = saved?.request === request.trim() ? saved : undefined;
  const intent = matching?.intent;
  const confirmed = props.data.documents.filter(doc => doc.confirmed).length;
  const pending = props.data.documents.length - confirmed;
  const checked = props.data.investigated_revision === props.data.revision;
  const openFindings = props.data.findings.filter(finding => finding.status === 'active').length;
  const withdrawn = props.data.findings.filter(finding => finding.status === 'withdrawn').length;
  const previous = props.data.history.slice().reverse().find(item => !!matching && item.revision <= matching.revision);
  const closedSinceGoal = checked && previous ? props.data.findings.filter(finding => finding.status === 'withdrawn'
    && previous.findings.some(original => original.id === finding.id && original.status === 'active')) : [];
  const plan = intent && intent !== 'unknown' ? makePlan(intent, props) : undefined;

  const available = (Object.keys(goals) as Goal[]).filter(goal => goal !== intent &&
    (goal !== 'prices' || props.supportsPriceChecks) && (goal !== 'assistance' || props.supportsAssistance));
  const preferred: Goal[] = [pending ? 'review' : 'investigate', 'prices', 'insurance', 'letter'];
  const suggested = preferred.filter(goal => available.includes(goal)).slice(0, 3);
  const more = available.filter(goal => !suggested.includes(goal));

  function submit(text: string, goal?: Goal) {
    if (props.busy || !text.trim()) return;
    Keyboard.dismiss();
    setEditingQuestion(false);
    setRequest(text);
    const intent = goal ?? classifyRequest(text).intent;
    props.onPlan({ request: text.trim(), revision: props.data.revision, intent });
  }

  const selectTask = (goal: Goal) => submit(goals[goal][1], goal);

  if (plan && intent && intent !== 'unknown' && !editingQuestion) {
    const next = plan.next;
    return <Sheet title="Case assistant" onClose={props.onClose}>
      <ScrollView key="plan" contentInsetAdjustmentBehavior="automatic" contentContainerStyle={ui.content}>
        <View style={ui.stack}>
          <Text accessibilityRole="header" style={ui.title}>Your plan</Text>
          <Text style={ui.body}>{goals[intent][0]}</Text>
        </View>
        <Animated.View key={intent} entering={quickReveal}>
          <Card tone="tonal">
            <SectionHeader>{next ? 'Next action' : 'Before you continue'}</SectionHeader>
            {plan.explanation && <Text accessibilityLiveRegion="polite" style={ui.body}>{plan.explanation}</Text>}
            {next && <Button label={next.label} icon="arrow-right" disabled={props.busy}
              onPress={() => props.onAction(next.action)} />}
          </Card>
        </Animated.View>
        <Card>
          <SectionHeader>Case evidence</SectionHeader>
          <Text style={ui.small}>{confirmed} {confirmed === 1 ? 'document confirmed' : 'documents confirmed'}
            {pending ? ` · ${pending} awaiting confirmation` : ''}
            {checked ? ` · ${openFindings} open ${openFindings === 1 ? 'question' : 'questions'}` : ''}
            {checked && withdrawn ? ` · ${withdrawn} withdrawn after review` : ''}</Text>
          {matching && matching.revision !== props.data.revision &&
            <Text style={ui.small}>{pending ? 'New evidence needs confirmation. Review those lines before continuing.'
              : checked ? 'FairBill checked the updated case. The remaining steps use the current findings.'
              : 'The confirmed evidence changed. Run the checks again before continuing.'}</Text>}
          {closedSinceGoal.length > 0 && <Text style={ui.small}>Closed after new evidence: {closedSinceGoal.map(item => item.title).join(', ')}.</Text>}
        </Card>
        <Button label="Edit question" icon="edit-2" tone="ghost" disabled={props.busy}
          onPress={() => setEditingQuestion(true)} />
      </ScrollView>
    </Sheet>;
  }

  return <Sheet title="Case assistant" onClose={props.onClose}>
    <ScrollView key="question" contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={ui.content}>
      <View style={[ui.row, styles.intro]}>
        <Text accessibilityRole="header" style={[ui.title, ui.grow]}>{editingQuestion ? 'Edit your question' : 'What would you like to do?'}</Text>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <ReviewArt name="evidence" size={58} />
        </View>
      </View>
      <Card>
        <Input label="Ask about this case" accessibilityLabel="Ask about this case" value={request}
          placeholder="e.g. Can I check this medicine price?" maxLength={240} onChangeText={setRequest}
          returnKeyType="go" onSubmitEditing={() => submit(request)} />
        <Button label="Make a plan" icon="arrow-right" disabled={!request.trim() || props.busy}
          onPress={() => submit(request)} />
        {intent === 'unknown'
          ? <Text accessibilityLiveRegion="polite" style={ui.small}>Try a specific question or choose a task below.</Text>
          : <Text style={ui.small}>Your request is processed on this device.</Text>}
      </Card>
      {editingQuestion && saved?.intent && saved.intent !== 'unknown' && <Button label="Back to plan" tone="ghost"
        onPress={() => {
          Keyboard.dismiss();
          setRequest(saved.request);
          setEditingQuestion(false);
        }} />}
      {suggested.length > 0 && <View style={ui.stack}>
        <SectionHeader>Suggested tasks</SectionHeader>
        <TaskList tasks={suggested} busy={props.busy} onSelect={selectTask} />
      </View>}
      {more.length > 0 && <Disclosure label="More case tasks" open={showMore} onToggle={() => setShowMore(open => !open)}>
        <TaskList tasks={more} busy={props.busy} onSelect={selectTask} />
      </Disclosure>}
    </ScrollView>
  </Sheet>;
}

const useAssistantStyles = themedStyles(({ color }) => StyleSheet.create({
  intro: { paddingVertical: 4 },
  taskList: { backgroundColor: color.card, borderWidth: 1, borderColor: color.outline,
    borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden' },
  taskDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  taskRow: { minHeight: 56, paddingHorizontal: 12, paddingVertical: 8 },
  taskIcon: { width: 36, height: 36, borderRadius: radius.control, backgroundColor: color.secondaryContainer,
    alignItems: 'center', justifyContent: 'center' },
}));
