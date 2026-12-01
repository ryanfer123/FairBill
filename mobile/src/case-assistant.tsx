import Animated from 'react-native-reanimated';
import { quickReveal } from './motion';
import { useFairBillTheme } from './theme';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { Action, Case, Kind } from './api';
import { classifyRequest, type CaseGoal, type Intent, type StoredCaseGoal } from './case-intent';
import { Badge, Button, Card, Input, SectionHeader, Sheet } from './ui';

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
    const question = data.findings.find((finding) => finding.check === 'settlement' && finding.status === 'active');
    return question ? { next: { label: 'Open the deduction evidence', action: { type: 'finding', id: question.id } } }
      : { next: finalStep, explanation: 'There is no open deduction question in the current review.' };
  }
  if (goal !== 'investigate' && !canAct) return { explanation: 'This case cannot prepare outreach or exports.' };

  const noFindings = data.findings.every((item) => item.status !== 'active');
  return { next: finalStep, explanation: noFindings && (goal === 'letter' || goal === 'call')
    ? 'The current review has no open findings. You can still request an itemised bill.' : undefined };
}

export function CaseAssistant(props: Props) {
  const { ui } = useFairBillTheme();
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

  function submit(text: string, goal?: Goal) {
    setRequest(text);
    const intent = goal ?? classifyRequest(text).intent;
    props.onPlan({ request: text.trim(), revision: props.data.revision, intent });
  }

  return <Sheet title="Case assistant" onClose={props.onClose}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={ui.content}>
      <Text accessibilityRole="header" style={ui.title}>What would you like to do?</Text>
      {!matching && <View style={ui.stack}>
        <Button label={pending ? 'Check the extracted lines' : 'Check the bill for issues'}
          icon="check" tone="light" onPress={() => submit(pending ? goals.review[1] : goals.investigate[1], pending ? 'review' : 'investigate')} />
        <Button label="Request an itemised bill" icon="mail" tone="ghost"
          onPress={() => submit('Ask the hospital for an itemised bill', 'letter')} />
        <Button label="Understand an insurance deduction" icon="receipt" tone="ghost"
          onPress={() => submit(goals.insurance[1], 'insurance')} />
      </View>}
      <Text style={ui.small}>Your request is processed on this device.</Text>
      <Input label="Ask about this case" accessibilityLabel="Ask about this case" value={request}
        maxLength={240} onChangeText={setRequest}
        onSubmitEditing={() => { if (request.trim()) submit(request); }} />
      <Button label="Make a plan" icon="arrow-right" disabled={!request.trim() || props.busy}
        onPress={() => submit(request)} />
      {intent === 'unknown' && <Text style={ui.body}>Choose a task below or try a more specific request.</Text>}
      {plan && intent && intent !== 'unknown' && <Animated.View key={intent} entering={quickReveal}><Card>
        <Badge tone="neutral">Current goal</Badge>
        <Text accessibilityRole="header" style={ui.heading}>{goals[intent][0]}</Text>
        {matching && matching.revision !== props.data.revision &&
          <Text style={ui.small}>{pending ? 'New evidence needs confirmation. Review those lines before continuing.'
            : checked ? 'FairBill checked the updated case. The remaining steps use the current findings.'
            : 'The confirmed evidence changed. Run the checks again before continuing.'}</Text>}
        <SectionHeader>Evidence checked</SectionHeader>
        <Text style={ui.body}>{confirmed} {confirmed === 1 ? 'document confirmed' : 'documents confirmed'}
          {pending ? ` · ${pending} awaiting confirmation` : ''}</Text>
        {checked && <Text style={ui.small}>{openFindings} open {openFindings === 1 ? 'question' : 'questions'}
          {withdrawn ? ` · ${withdrawn} withdrawn after review` : ''}</Text>}
        {closedSinceGoal.length > 0 && <Text style={ui.body}>Closed after new evidence: {closedSinceGoal.map(item => item.title).join(', ')}.</Text>}
        <SectionHeader>Next action</SectionHeader>
        {!!plan.explanation && <Text style={ui.body}>{plan.explanation}</Text>}
        {plan.next && <Button label={plan.next.label} disabled={props.busy}
          onPress={() => { if (plan.next) props.onAction(plan.next.action); }} />}
      </Card></Animated.View>}
      <View style={ui.stack}>
        <Text accessibilityRole="header" style={ui.label}>Case tasks</Text>
        {(Object.keys(goals) as Goal[]).filter(goal => goal !== intent && (goal !== 'prices' || props.supportsPriceChecks)).map((goal) => <Button key={goal} label={goals[goal][0]}
          tone="ghost" onPress={() => submit(goals[goal][1], goal)} />)}
      </View>
    </ScrollView>
  </Sheet>;
}
