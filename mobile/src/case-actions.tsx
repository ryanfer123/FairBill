import { useFairBillTheme, themedStyles } from './theme';
import { Illustration } from './illustrations';
import { AppIcon, type IconName } from './icons';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Action, Case } from './api';
import { Badge, Card } from './ui';

type Icon = IconName;

function ActionRow({ title, label, detail, status, icon, busy, disabled, onPress }:
  { title: string; label: string; detail: string; status?: string; icon: Icon; busy: boolean; disabled: boolean; onPress: () => void }) {
  const { color, ui } = useFairBillTheme();
  const styles = useStyles();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={detail}
    accessibilityValue={status ? { text: status } : undefined}
    accessibilityState={{ busy, disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
    <View style={styles.icon}><AppIcon name={icon} size={20} color={color.primary} /></View>
    <View style={ui.grow}>
      <Text style={ui.label}>{title}</Text>
      <Text style={ui.small}>{detail}</Text>
      {status && <View style={styles.status}><Badge tone="neutral">{status}</Badge></View>}
    </View>
    {busy ? <ActivityIndicator color={color.primary} /> : <AppIcon name="chevron-right" size={20} color={color.primary} />}
  </Pressable>;
}

function outreachStatus(data: Case, action: Action) {
  const draft = data.drafts[action];
  const approved = !!draft && data.approvals[action]?.hash === draft.hash;
  const receipt = draft ? data.receipts[`${draft.revision}:${action}:${draft.hash}`] : undefined;
  return { draft, approved, receipt };
}

export function CaseActions({ data, busy, live, prepare, preview }:
  { data: Case; busy: string; live: boolean; prepare: (action: Action) => void; preview: () => void }) {
  const { ui } = useFairBillTheme();
  const letter = outreachStatus(data, 'letter');
  const call = outreachStatus(data, 'call');
  const letterSent = letter.receipt?.state === 'completed';
  const letterState = letterSent ? 'Simulated send complete' : letter.approved ? 'Wording approved' : letter.draft ? 'Draft saved' : undefined;
  const callState = call.receipt?.outcome === 'identity_failed' ? 'Ended before identity verification'
    : call.receipt?.state === 'completed' ? 'Call complete'
    : call.receipt?.state === 'awaiting_identity' ? 'Identity verification required'
    : call.receipt ? 'Call in progress'
    : call.approved ? 'Wording approved' : call.draft ? 'Draft saved' : undefined;
  return <>
    <Card tone="tonal">
      <View style={ui.between}>
        <View style={ui.grow}>
          <Text accessibilityRole="header" style={ui.heading}>Next steps</Text>
          <Text style={ui.body}>{live ? 'Prepare an email, plan a call, or review what you want to share with billing.' : 'Practise following up on this case.'}</Text>
        </View>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Illustration name="letter" size={50} />
        </View>
      </View>
      {!live && <Badge tone="amber">Simulated outreach</Badge>}
    </Card>
    <ActionRow title="Clarification letter" label={letter.draft ? 'Review exact letter' : 'Draft clarification letter'} icon="mail"
      detail={live ? 'Review the wording and the hospital email before opening Mail.' : 'Put your questions to billing in writing.'} status={letterState}
      disabled={!!busy} busy={busy === 'draft-letter'} onPress={() => prepare('letter')} />
    <ActionRow title={live ? 'Billing call script' : 'Three-way call'} label={live ? 'Review billing call script' : 'Review three-way call plan'} icon="phone-call"
      detail={live ? 'Find the right desk, read a script, and get a next step based on the reply.' : 'Rehearse the call and identity check.'} status={callState}
      disabled={!!busy} busy={busy === 'draft-call'} onPress={() => prepare('call')} />
    <ActionRow title="Redacted evidence packet" label="Preview evidence packet" icon="file-text"
      detail="Preview a copy of the case with private details removed." disabled={!!busy} busy={busy === 'preview'} onPress={preview} />
  </>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  row: { minHeight: 72, flexDirection: 'row', gap: 12, alignItems: 'center', padding: 12,
    backgroundColor: color.card, borderWidth: 1, borderColor: color.line, borderRadius: 12 },
  status: { marginTop: 6 },
  icon: { backgroundColor: color.secondaryContainer, borderRadius: 12, padding: 10 },
  pressed: { opacity: 0.7 },
}));
