import { radius, useFairBillTheme, themedStyles } from '../../src/theme';
import { AppIcon } from '../../src/icons';
import { PacketPreview } from '../../src/packet-preview';
import { ModelActivity } from '../../src/model-activity';
import { BillSuggestionCard, useBillSuggestion, useSupportingDocument } from '../../src/bill-suggestion';
import { checkConfirmedBill, dismissBillAlert } from '../../src/review-alerts';
import { supportsLocalPacketActions, performPacketAction, type PacketAction } from '../../src/redacted-pdf';
import Animated from 'react-native-reanimated';
import { evidenceReveal } from '../../src/motion';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import { EvidenceDocuments } from '../../src/evidence-documents';
import { documentPreview, forgetDocumentPreview, rememberDocumentPreview } from '../../src/document-preview';
import { importedDocument } from '../../src/import-result';
import type { ScanStage } from '../../src/scan-preview';
import { Illustration } from '../../src/illustrations';
import { ReviewArt } from '../../src/review-art';
import { Disclosure } from '../../src/disclosure';
import { CaseActions } from '../../src/case-actions';
import { CaseAssistant, resumeCaseGoal, type AssistantAction, type SavedPlan } from '../../src/case-assistant';
import { clearCaseGoal, loadCaseGoal, saveCaseGoal } from '../../src/case-goal';
import { Assistance, AssistanceSources } from '../../src/assistance';
import { useHospitalPolicyLookup } from '../../src/hospital-policy-lookup';
import { policyTaskLabel, policyTaskStatus } from '../../src/policy-lookup-tasks';
import { CoverageGuide } from '../../src/coverage-guide';
import { IndiaReview, PriceCheckDetails, type PriceCheck } from '../../src/india-review';
import { AutomaticPriceReview, usePriceLookup, type ManualFallback } from '../../src/auto-price-review';
import { priceReviewStatus } from '../../src/price-review-status';
import { ReviewTools, ReviewToolsButton } from '../../src/review-tools';
import { useAdvancedReview } from '../../src/review-display';
import { SuccessPopup, useSuccessPopup } from '../../src/success-popup';
import { SourceSuggestionCard } from '../../src/source-suggestion-card';
import type { PolicyVersion, SourceSuggestion, TreatmentSelection } from '../../src/source-suggestions';
import { ReportLinks } from '../../src/report-links';
import { FollowUps } from '../../src/follow-ups';
import { accountUser, cloudBuild } from '../../src/cloud-auth';
import { ConnectionStatus } from '../../src/connection';
import { Action, ApiError, Case, History, KINDS, Kind, Row, Source, getBackend, getCase, hostedBuild, newImportId, postCase, request } from '../../src/api';
import { documentForm, type PickedDocument } from '../../src/document-picker';
import { Intake, Review } from '../../src/intake';
import { Outreach, type SimulationStep } from '../../src/outreach';
import { matchesApprovedDraft } from '../../src/outreach-plan';
import { Evidence, type EvidenceView, FindingCard, isInsuranceFinding, ReviewChange, ReviewHeadline, RevisionComparison, ScenarioCard, Timeline, revisionTitle } from '../../src/results';
import { font } from '../../src/typography';
import { ActionBar, Badge, Button, Card, CurrencyText, Divider, EmptyState, IconButton, LoadingState, Message, Screen, SectionHeader, Sheet } from '../../src/ui';

type EvidenceOverlay = { type: 'evidence'; entry: EvidenceView; returnTo?: History };
type QuoteContinuation = { treatment?: TreatmentSelection };
type Overlay = { type: 'intake'; kind?: Kind; quote?: QuoteContinuation }
  | { type: 'review'; id: string; rowId?: string; returnTo?: EvidenceOverlay; quote?: QuoteContinuation } | EvidenceOverlay
  | { type: 'assistant' } | { type: 'assistance' } | { type: 'scheme-guide'; city?: TreatmentSelection['city']; hospital?: string }
  | { type: 'price-lookup'; quote?: QuoteContinuation; quoteId?: string } | { type: 'review-tools' }
  | { type: 'hospital-source'; treatment: TreatmentSelection }
  | { type: 'india-review'; uin?: PolicyVersion; initial?: 'insurance' | ManualFallback; quote?: QuoteContinuation; quoteId?: string; fallback?: ManualFallback } | { type: 'india-aid' }
  | { type: 'follow-ups'; initialTitle?: string; fromAssistance?: boolean } | { type: 'revision'; revision: History } | { type: 'action'; action: Action; animateDraft?: boolean } | { type: 'packet'; lines: string[]; revision: number };
type Tab = 'Review' | 'Evidence' | 'Timeline' | 'Act';
const tabLabel: Record<Tab, string> = { Review: 'Review', Evidence: 'Evidence', Timeline: 'Timeline', Act: 'Next steps' };
const caseID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

export default function CaseScreen() {
  const { ui, color } = useFairBillTheme();
  const styles = useStyles();
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 335;
  const params = useLocalSearchParams<{ id: string; document?: string; section?: string }>();
  const id = typeof params.id === 'string' && caseID.test(params.id) ? params.id : '';
  const [data, setData] = useState<Case>();

  const [versioned, setVersioned] = useState(false);
  const [indiaReview, setIndiaReview] = useState(false);
  const [indiaPriceChecks, setIndiaPriceChecks] = useState(false);
  const [autoPriceLookup, setAutoPriceLookup] = useState(false);
  const [policyLookup, setPolicyLookup] = useState(false);
  const hospitalLookup = useHospitalPolicyLookup(id, policyLookup && data?.id === id ? data.revision : undefined);
  const [reportLinks, setReportLinks] = useState(false);
  const [followUps, setFollowUps] = useState(false);
  const [outreachConsent, setOutreachConsent] = useState(false);
  const [canSendEmail, setCanSendEmail] = useState(false);
  const [busy, setBusy] = useState('');
  const packetSuccess = useSuccessPopup();
  const working = useRef(false);
  const cancelRequested = useRef(false);
  const uploadControl = useRef<AbortController | null>(null);
  const fileAttempt = useRef<{ id: string; revision: number } | undefined>(undefined);
  const [discarding, setDiscarding] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('Review');
  const advancedReview = useAdvancedReview();
  const [calculationOpen, setCalculationOpen] = useState<boolean>();
  const [resolvedOpen, setResolvedOpen] = useState<boolean>();
  const [priceDetailsOpen, setPriceDetailsOpen] = useState<boolean>();
  const [priceResults, setPriceResults] = useState<PriceCheck[]>([]);
  const suggestion = useBillSuggestion(data?.id === id ? data : undefined);
  const preferredEvidence = accountUser()?.user_metadata?.preferred_evidence;
  const nextDocument = useSupportingDocument(!hostedBuild && data?.id === id ? data : undefined,
    preferredEvidence, tab === 'Evidence');
  const [overlay, setOverlay] = useState<Overlay>();
  const [selection, setSelection] = useState<{ caseId: string; revision: number; treatment: TreatmentSelection }>();
  const treatment = selection?.caseId === id && selection.revision === data?.revision ? selection.treatment : undefined;
  const [assistantPlan, setAssistantPlan] = useState<SavedPlan>();
  const [directed, setDirected] = useState(false);
  const [revealedRevision, setRevealedRevision] = useState<number>();

  useEffect(() => {
    if (!id) return;
    let disposed = false;
    setAssistantPlan(undefined);
    void loadCaseGoal(id).then(goal => {
      if (goal && !disposed) setAssistantPlan(current => current ?? resumeCaseGoal(goal));
    }).catch(() => undefined);
    return () => { disposed = true; };
  }, [id]);

  function rememberGoal(plan: SavedPlan) {
    setAssistantPlan(plan);
    if (plan.intent === 'unknown') void clearCaseGoal(id).catch(() => undefined);
    else void saveCaseGoal({ caseId: id, revision: plan.revision, intent: plan.intent }).catch(() => undefined);
  }

  useEffect(() => {
    if (!data || directed) return;
    setDirected(true);
    if (params.document && data.documents.some((doc) => doc.id === params.document && !doc.confirmed)) {
      setOverlay({ type: 'review', id: params.document });
    } else if (params.section === 'aid' && versioned && (policyLookup || data.investigated_revision === data.revision)) {
      setOverlay({ type: 'assistance' });
    } else if (params.section === 'act' && data.investigated_revision === data.revision) {
      setTab('Act');
    }
  }, [data, directed, params.document, params.section, policyLookup, versioned]);

  const refresh = useCallback(async () => {
    setError('');
    if (!id) { setError('This case link is invalid.'); return; }
    try {
      const [snapshot, backend] = await Promise.all([getCase(id), getBackend()]);
      setVersioned(backend.prefix === '/v1');
      setIndiaReview(backend.indiaReview === true);
      setIndiaPriceChecks(backend.indiaPriceChecks === true);
      setAutoPriceLookup(backend.autoPriceLookup === true);
      setPolicyLookup(backend.policyLookup === true);
      setReportLinks(backend.reportLinks === true);
      setFollowUps(backend.followUps === true);
      setOutreachConsent(backend.outreachConsent === true);
      setCanSendEmail(snapshot.email_delivery_available === true);
      setData(snapshot);
    } catch (cause) { setError((cause as Error).message); }
  }, [id]);
  useEffect(() => { void refresh(); }, [refresh]);
  const reviewId = overlay?.type === 'review' ? overlay.id : undefined;
  useEffect(() => {
    if (reviewId) return () => forgetDocumentPreview(id, reviewId);
  }, [id, reviewId]);
  const lookupRevision = autoPriceLookup && cloudBuild && data?.id === id && !data.sample &&
    data.documents.some(doc => doc.kind === 'invoice') && data.documents.every(doc => doc.confirmed) ? data.revision : undefined;
  const priceLookup = usePriceLookup(id, lookupRevision);

  async function update(label: string, suffix: string, body: object | FormData, method: 'POST' | 'PATCH' = 'POST') {
    if (working.current) throw new Error('An action is already in progress.');
    working.current = true;
    setError('');
    setBusy(label);
    try {
      const path = `/cases/${id}${suffix}`;
      const next = method === 'PATCH' ? await request<Case>(path, {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      }) : await postCase(path, body);
      setData(next);
      return next;
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        try { setData(await getCase(id)); } catch { /* Keep the operation error. */ }
      }
      throw cause;
    } finally {
      setBusy('');
      working.current = false;
    }
  }

  function report(cause: unknown) { setError((cause as Error).message); }
  function close() { if (!busy) { setError(''); setOverlay(undefined); } }

  if (!data) return <Screen>
    <View style={ui.content}>
      <IconButton label="Back to FairBill" icon="arrow-left" onPress={() => router.back()} />
      {error ? <><Message text={error} /><Button label="Retry" icon="refresh-cw" onPress={() => void refresh()} /></>
        : <Card tone="tonal"><LoadingState label="Opening your case" icon="file-text" /></Card>}
    </View>
  </Screen>;

  const revision = data.revision;
  const ready = revision === data.investigated_revision;
  const canExportPacket = ready && overlay?.type === 'packet' && overlay.revision === revision && overlay.lines.length > 0;
  const canAct = ready && (!cloudBuild || !data.sample);
  const activeTab = !canAct && tab === 'Act' ? 'Review' : tab;
  const pending = data.documents.find((doc) => !doc.confirmed);
  const hasBill = data.documents.some((doc) => doc.kind === 'invoice');
  const hasInvoice = data.documents.some((doc) => doc.kind === 'invoice' && doc.confirmed);
  const hasSettlement = data.documents.some((doc) => doc.kind === 'settlement' && doc.confirmed);
  const billingFindings = data.findings.filter((item) => !isInsuranceFinding(item));
  const insuranceFindings = data.findings.filter(isInsuranceFinding);
  const canAddOrder = !cloudBuild && data.sample && !data.documents.some((doc) => doc.id === 'second-order');
  const reviewing = overlay?.type === 'review' ? data.documents.find((doc) => doc.id === overlay.id) : undefined;
  const action = overlay?.type === 'action' ? overlay.action : null;
  const candidateDraft = action ? data.drafts[action] : undefined;
  const draft = candidateDraft?.revision === revision && ready ? candidateDraft : undefined;
  const approval = draft ? data.approvals[draft.action] : undefined;
  const approved = !!draft && approval?.revision === revision && approval.hash === draft.hash;
  const receipt = draft ? data.receipts[`${draft.revision}:${draft.action}:${draft.hash}`] : undefined;

  function openSource(suggestion: SourceSuggestion) {
    if (!canAct || working.current) return;
    const { action } = suggestion;
    if (action.type === 'tariff') {
      if (autoPriceLookup) openPrices();
      else setOverlay({ type: 'india-review' });
    }
    else if (action.type === 'insurance') setOverlay({ type: 'india-review', uin: action.uin });
    else if (action.type === 'schemes') setOverlay({ type: 'scheme-guide', city: action.city, hospital: action.hospital });
    else if (action.type === 'hospital') setOverlay({ type: 'hospital-source', treatment: action });
    else if (action.type === 'intake') setOverlay({ type: 'intake', kind: action.kind });
    else setTab('Evidence');
  }

  async function run() {
    try {
      const next = await update('investigate', '/investigate', { revision });
      setRevealedRevision(next.revision);
      setTab('Review');
    } catch (cause) { report(cause); }
  }

  function reviewNew(next: Case) {
    const doc = next.documents.at(-1);
    if (doc) setOverlay({ type: 'review', id: doc.id });
  }

  async function importEvidence(kind: Kind, source: string | PickedDocument, onStage?: (stage: ScanStage) => void, importId = newImportId()) {
    if (working.current) return false;
    working.current = true;
    cancelRequested.current = false;
    setDiscarding(false);
    setBusy('import');
    const previousAttempt = fileAttempt.current;
    const retrying = previousAttempt?.id === importId;
    const importRevision = retrying ? previousAttempt.revision : revision;
    if (typeof source !== 'string') fileAttempt.current = { id: importId, revision: importRevision };
    let submitted = false;
    let upload: Awaited<ReturnType<typeof documentForm>> | undefined;
    try {
      upload = typeof source === 'string' ? undefined : await documentForm(kind, importRevision, source,
        onStage);
      if (cancelRequested.current) return false;
      if (upload) onStage?.('processing');
      submitted = true;
      uploadControl.current = new AbortController();
      const signal = uploadControl.current.signal;
      const uploaded = upload
        ? await postCase(`/cases/${id}/documents/file`, upload.form, importId, signal)
        : await postCase(`/cases/${id}/documents/text`, { kind, revision, text: source }, importId, signal);
      // A replay can return the earlier snapshot, before changes on another device.
      const result = retrying && versioned && !cancelRequested.current ? await getCase(id) : uploaded;
      void dismissBillAlert(id).catch(() => undefined);
      if (!cancelRequested.current) {
        fileAttempt.current = undefined;
        const imported = importedDocument(result.documents, kind, importId, versioned);
        setData(result);
        if (!imported) {
          setOverlay(undefined);
          setError('The case changed during import. Check Evidence for the current documents.');
          return false;
        }
        const keepPreview = typeof source !== 'string' && source.type.startsWith('image/');
        if (keepPreview) rememberDocumentPreview(result.id, imported.id, source);
        setOverlay({ type: 'review', id: imported.id,
          quote: kind === 'service_record' && overlay?.type === 'intake' ? overlay.quote : undefined });
        return keepPreview;
      }
    } catch (cause) {
      if (!cancelRequested.current) {
        if (cause instanceof ApiError && cause.status === 409) await refresh();
        throw cause;
      }
    } finally {
      upload?.release();
      try {
        if (cancelRequested.current) {
          if (submitted) {
            const current = await postCase(`/cases/${id}/imports/${importId}/cancel`, { revision });
            setData(current);
          }
          fileAttempt.current = undefined;
          setOverlay(undefined);
        }
      } catch {
        await refresh();
        throw new Error('Could not confirm discard. Check Evidence for the pending document before trying again.');
      } finally {
        uploadControl.current = null;
        setBusy('');
        setDiscarding(false);
        working.current = false;
      }
    }
    return false;
  }

  async function confirm(rows: Row[]) {
    if (!reviewing) return;
    const owner = accountUser()?.id;
    const quoteText = indiaPriceChecks && reviewing.kind === 'service_record' && !rows.length;
    const confirmed = await update('confirm', `/documents/${reviewing.id}/confirm`,
      { revision, rows, ...(quoteText ? { confirm_quote_text: true } : {}) });
    if (reviewing.kind === 'invoice') void checkConfirmedBill(confirmed, owner).catch(() => undefined);
    if (reviewing.kind === 'service_record' && overlay?.type === 'review' && overlay.quote) {
      setOverlay(autoPriceLookup
        ? { type: 'price-lookup', quote: overlay.quote, quoteId: reviewing.id }
        : { type: 'india-review', initial: 'hospital_quote', quote: overlay.quote, quoteId: reviewing.id });
    } else setOverlay(undefined);
    setTab('Review');
  }

  async function prepare(nextAction: Action) {
    if (working.current) return;
    if (data?.drafts[nextAction]?.revision === revision) {
      setError('');
      setOverlay({ type: 'action', action: nextAction });
      return;
    }
    setOverlay({ type: 'action', action: nextAction, animateDraft: true });
    try {
      await update(`draft-${nextAction}`, '/drafts', { revision, action: nextAction });
    } catch (cause) { report(cause); }
  }

  async function simulate(step: SimulationStep) {
    if (!draft) return;
    try {
      await update('simulation', '/simulations', { revision, action: draft.action, hash: draft.hash, step });
    } catch (cause) { report(cause); }
  }

  async function handlePacket(action: PacketAction) {
    if (working.current || !canExportPacket || overlay?.type !== 'packet') return;
    working.current = true;
    setBusy(action);
    setError('');
    packetSuccess.clear();
    try {
      const saved = await performPacketAction(id, overlay.revision, action);
      if (saved) packetSuccess.show('PDF saved to the selected location');
    } catch (cause) { report(cause); }
    finally { setBusy(''); working.current = false; }
  }

  async function previewPacket() {
    if (working.current) return;
    working.current = true;
    setBusy('preview');
    setError('');
    packetSuccess.clear();
    try {
      const result = await request<{ lines: string[] }>(`/cases/${id}/packet?revision=${revision}&preview=true`);
      setOverlay({ type: 'packet', lines: result.lines, revision });
    } catch (cause) {
      report(cause);
    } finally {
      setBusy('');
      working.current = false;
    }
  }

  const live = cloudBuild && !data.sample;
  const canAddEvidence = !hostedBuild && !(cloudBuild && data.sample);
  const savedPriceResults = priceResults.filter(item => item.caseId === id && item.result.revision === revision);
  const currentPriceResults = [...priceLookup.matches, ...savedPriceResults];
  const automaticPriceStatus = autoPriceLookup ? priceReviewStatus(priceLookup.result, priceLookup.failed,
    savedPriceResults.reduce((total, item) => total + item.result.findings.length, 0)) : undefined;
  const openQuestions = billingFindings.filter(finding => finding.status !== 'withdrawn');
  const resolvedQuestions = billingFindings.filter(finding => finding.status === 'withdrawn');
  const policyTask = live && policyLookup ? hospitalLookup.task : undefined;
  const assistanceLookup = live && policyLookup && hospitalLookup.scope
    ? { scope: hospitalLookup.scope, task: policyTask, onRefreshCase: () => {
      setOverlay(undefined);
      void refresh();
    } } : undefined;
  const showAssistance = (ready || (live && policyLookup)) && versioned && (!cloudBuild || !data.sample);
  const canCheckPolicy = ready && live && indiaReview;
  const canAddSettlement = ready && !hasSettlement && canAddEvidence;
  const sourceDocument = (source: Source) => data.documents.find((doc) => doc.id === source.document_id
    && doc.sha256 === source.sha256 && doc.rows.some((row) =>
      row.id === source.row_id && row.page === source.page && row.line === source.line));
  const sourceRow = (source?: Source) => {
    const doc = source && sourceDocument(source);
    return doc?.confirmed ? doc.rows.find(row => row.id === source?.row_id) : undefined;
  };
  const openEvidence = (entry: EvidenceView) => setOverlay({ type: 'evidence', entry });
  const addEvidence = () => setOverlay({ type: 'intake', kind: hasInvoice &&
    (preferredEvidence === 'service_record' || preferredEvidence === 'settlement' || preferredEvidence === 'policy')
    ? preferredEvidence : undefined });
  const showAssistant = () => {
    if (!working.current) setOverlay({ type: 'assistant' });
  };
  const takeAssistantAction = (item: AssistantAction) => {
    if (working.current) return;
    setError('');
    switch (item.type) {
      case 'intake': setOverlay({ type: 'intake', kind: item.kind }); break;
      case 'document': setOverlay({ type: 'review', id: item.id }); break;
      case 'evidence': setOverlay(undefined); setTab('Evidence'); break;
      case 'finding': {
        const finding = data.findings.find(entry => entry.id === item.id);
        if (ready && finding) openEvidence(finding);
        break;
      }
      case 'result': setOverlay(undefined); setTab('Review'); break;
      case 'investigate': setOverlay(undefined); void run(); break;
      case 'prepare': setOverlay(undefined); void prepare(item.action); break;
      case 'packet': setOverlay(undefined); void previewPacket(); break;
      case 'assistance': setOverlay({ type: 'assistance' }); break;
      case 'prices':
        if (indiaPriceChecks && !data.sample && hasInvoice && !pending) openPrices();
        break;
    }
  };

  function openPrices() {
    setOverlay(autoPriceLookup ? { type: 'price-lookup' }
      : { type: 'india-review', initial: treatment?.hospital === 'tata-parel' ? undefined : 'hospital_quote' });
  }

  function rememberPriceCheck(check: PriceCheck) {
    if (check.caseId !== id || check.result.revision !== revision) return;
    setPriceResults(current => [check, ...current.filter(item => item.caseId === id &&
      item.result.revision === revision && item.key !== check.key)]);
  }

  const planPolicyFollowUp = live && followUps ? () => setOverlay({
    type: 'follow-ups',
    initialTitle: 'Ask the hospital about financial assistance',
    fromAssistance: true,
  }) : undefined;
  const manageFollowUps = live && followUps && <Button label="Manage follow-ups" icon="receipt" tone="light" disabled={!!busy}
    onPress={() => setOverlay({ type: 'follow-ups' })} />;
  const suggestedSources = live && canAct && <SourceSuggestionCard data={data}
    supportsReview={indiaReview} priceChecks={indiaPriceChecks} busy={!!busy} treatment={treatment} policyTask={policyTask}
    onTreatmentChange={(choice) => setSelection({ caseId: id, revision, treatment: choice })}
    onOpen={openSource} />;

  return <Screen>
    <View style={[ui.between, styles.toolbar]}>
      <IconButton label="Back to FairBill" icon="arrow-left" onPress={() => { if (!busy) router.back(); }} />
      <View style={ui.grow}>
        <Text accessibilityRole="header" style={ui.label}>{data.sample ? 'Sample case' : 'Hospital bill'}</Text>
        {!data.sample && <Text style={ui.small}>{`Case\u00a0${data.id.slice(-6).toUpperCase()}`}</Text>}
      </View>
      <IconButton label="Case assistant" icon="message-circle" onPress={showAssistant} />
      {canAddEvidence && <IconButton label="Add evidence" icon="plus" disabled={!!busy} onPress={addEvidence} />}
    </View>
    <ConnectionStatus problemsOnly />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabBar}
      contentContainerStyle={styles.tabs} accessibilityRole="tablist">
      {((canAct ? ['Review', 'Evidence', 'Timeline', 'Act'] : ['Review', 'Evidence', 'Timeline']) as Tab[]).map((name) => <TouchableRipple key={name} accessibilityRole="tab" accessibilityLabel={tabLabel[name]}
        accessibilityState={{ selected: activeTab === name }} onPress={() => { setRevealedRevision(undefined); setTab(name); }}
        style={[styles.tab, compact && styles.compactTab, name === activeTab && styles.tabActive]}>
        <Text style={[styles.tabLabel, name === activeTab && styles.tabLabelActive]}>{tabLabel[name]}</Text>
      </TouchableRipple>)}
    </ScrollView>
    <ScrollView key={activeTab === 'Review' ? `review-${revision}` : activeTab} contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
      {error && !overlay ? <Message text={error} onClose={() => setError('')} /> : null}
      {activeTab === 'Review' && <>
        {policyTask && <TouchableRipple accessibilityRole="button" accessibilityLabel={policyTaskLabel(policyTask)}
          disabled={!!busy} onPress={() => setOverlay({ type: 'assistance' })} style={styles.reviewShortcut}>
          <View accessibilityLiveRegion="polite" style={ui.row}>
            <AppIcon name="heart" color={color.primary} size={21} />
            <View style={ui.grow}>
              <Text style={ui.label}>{policyTaskLabel(policyTask)}</Text>
              <Text style={ui.small}>{policyTaskStatus(policyTask)}</Text>
            </View>
            <AppIcon name="chevron-right" color={color.primary} size={17} />
          </View>
        </TouchableRipple>}
        {busy === 'investigate' ? <Card tone="tonal">
          <LoadingState label="Checking the confirmed evidence" detail="This check uses the lines you reviewed." icon="search" />
        </Card> : ready ? <ReviewHeadline data={data} animate={revealedRevision === revision} detailed={advancedReview} /> :
          <Card tone="tonal">
            <View style={ui.between}>
              <View style={ui.grow}>
                <Text accessibilityRole="header" style={ui.heading}>{pending ? `Confirm ${KINDS[pending.kind].toLowerCase()}`
                  : hasInvoice ? 'Charges confirmed' : 'Add your hospital invoice'}</Text>
              </View>
              <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <ReviewArt name={hasInvoice && !pending ? 'reviewed-bill' : 'bill'} size={48} />
              </View>
            </View>
            {advancedReview && <Text style={ui.body}>{pending ? 'Compare the extracted lines with the original and correct any misreads.' : hasInvoice
              ? data.history.length ? 'Run the check again to include the new evidence.' : 'Check the confirmed charges for billing questions.'
              : 'Scan a printed invoice, import a file, or paste the text to start.'}</Text>}
            {pending ? <Button label={pending.kind === 'invoice' ? 'Check extracted charges' : 'Check this document'} icon="arrow-right" disabled={!!busy}
                onPress={() => setOverlay({ type: 'review', id: pending.id })} />
              : hasInvoice ? <Button label={data.history.length ? 'Check again with new evidence' : 'Check for billing issues'} icon="search"
                disabled={!!busy} onPress={() => void run()} />
                : canAddEvidence && <Button label="Add invoice" icon="plus" onPress={addEvidence} />}
          </Card>}
        {ready && <ReviewChange data={data} onEvidence={openEvidence}
          onRevision={item => setOverlay({ type: 'revision', revision: item })} />}
        {ready && openQuestions.length > 0 && <>
          <SectionHeader>Questions to ask billing</SectionHeader>
          {openQuestions.map(finding => <FindingCard key={finding.id} finding={finding} detailed={advancedReview} onPress={openEvidence} />)}
        </>}
        {ready && (hasSettlement || insuranceFindings.length > 0) && <>
          <SectionHeader>Insurance review</SectionHeader>
          {insuranceFindings.map(finding => {
            const confirmedRow = (kind: 'invoice' | 'settlement') => sourceRow(finding.evidence.find(item =>
              item.document_kind === kind && item.relation === 'supports'));
            return <FindingCard key={finding.id} finding={finding} detailed={advancedReview}
              settlementRow={confirmedRow('settlement')}
              invoiceBalanceRow={finding.check === 'patient_balance' ? confirmedRow('invoice') : undefined}
              onPress={openEvidence} />;
          })}
          {hasSettlement && !insuranceFindings.length &&
            <Text style={ui.body}>No insurance questions were flagged in the confirmed statement.</Text>}
        </>}
        {canAct && <Button label="See next steps" icon="arrow-right" tone="light" disabled={!!busy}
          onPress={() => { setRevealedRevision(undefined); setTab('Act'); }} />}
        {live && indiaPriceChecks && hasInvoice && !pending && <TouchableRipple
          accessibilityRole="button" accessibilityLabel="Price check"
          disabled={!!busy} onPress={openPrices} style={styles.reviewShortcut}>
          <View style={ui.row}>
            <ReviewArt name="price-check" size={52} />
            <View style={ui.grow}>
              <Text style={ui.label}>Price check</Text>
              {automaticPriceStatus && <Text style={ui.small}>{automaticPriceStatus}</Text>}
              {!autoPriceLookup && advancedReview && <Text style={ui.small}>Published rates, hospital quotes and medicine packs</Text>}
            </View>
            <AppIcon name="chevron-right" size={18} color={color.primary} />
          </View>
        </TouchableRipple>}
        {live && indiaPriceChecks && currentPriceResults.length > 0 && (advancedReview || !autoPriceLookup) && <View style={ui.stack}>
          <Disclosure label="See price comparisons" open={priceDetailsOpen ?? advancedReview}
            onToggle={() => setPriceDetailsOpen(value => !(value ?? advancedReview))}>
            {currentPriceResults.map(item => <PriceCheckDetails key={item.key} result={item.result} mode={item.mode} />)}
          </Disclosure>
        </View>}
        {suggestion && <BillSuggestionCard suggestion={suggestion.suggestion} coordinated={suggestion.coordinated} checking={suggestion.checking}
          busy={!!busy} detailed={advancedReview} onOpen={() => {
          if (working.current) return;
          const action = suggestion.suggestion.action;
          if (action.type === 'finding') takeAssistantAction(action);
          else setOverlay({ type: 'review', id: action.location.documentId, rowId: action.location.rowId });
        }} />}
        {advancedReview && data.scenario && <Disclosure label={ready ? 'See bill calculation' : 'See previous calculation'}
          open={calculationOpen ?? advancedReview} onToggle={() => setCalculationOpen(value => !(value ?? advancedReview))}>
          <ScenarioCard data={data} stale={!ready} onEvidence={openEvidence} />
        </Disclosure>}
        {ready && resolvedQuestions.length > 0 && <Disclosure label={`Resolved questions (${resolvedQuestions.length})`}
          open={resolvedOpen ?? advancedReview} onToggle={() => setResolvedOpen(value => !(value ?? advancedReview))}>
          {resolvedQuestions.map(finding => <FindingCard key={finding.id} finding={finding} detailed={advancedReview} onPress={openEvidence} />)}
        </Disclosure>}
        {ready && canAddOrder && <Card tone="tonal">
          <View style={ui.row}>
            <AppIcon name="file-plus" color={color.primary} size={21} />
            <Text style={[ui.label, ui.grow]}>A second lab order is available</Text>
          </View>
          <Text style={ui.small}>Add it to see how new evidence changes the calculation.</Text>
          <Button label="Add second lab order" icon="plus" tone="ghost" busy={busy === 'sample-order'} disabled={!!busy}
            onPress={() => { void update('sample-order', '/documents/sample-order', { revision }).then(reviewNew).catch(report); }} />
        </Card>}
        {(showAssistance || canCheckPolicy || canAddSettlement || manageFollowUps || suggestedSources) &&
          <ReviewToolsButton disabled={!!busy} onPress={() => setOverlay({ type: 'review-tools' })} />}
      </>}
      {live && followUps && activeTab === 'Act' && <Card tone="tonal">
        <SectionHeader>Follow-ups</SectionHeader>
        <Text style={ui.body}>Set a date to check back and record what happened.</Text>
        {manageFollowUps}
      </Card>}
      {activeTab === 'Act' && canAct && <CaseActions data={data} busy={busy} live={live}
        prepare={(item) => void prepare(item)} preview={() => void previewPacket()} />}
      {activeTab === 'Act' && suggestedSources}
      {activeTab === 'Evidence' && <>
        <Text accessibilityRole="header" style={ui.title}>Evidence</Text>
        {nextDocument && <Card tone="tonal">
          <View style={ui.between}>
            <View style={ui.grow}>
              <Text style={ui.small}>{nextDocument.coordinated ? 'Suggested by the on-device assistant' : 'Suggested supporting document'}</Text>
              <SectionHeader>{nextDocument.title}</SectionHeader>
            </View>
            <Illustration name="evidence" size={50} />
          </View>
          {nextDocument.checking && <ModelActivity label="Comparing supporting documents on your phone" />}
          <Text style={ui.body}>{nextDocument.detail}</Text>
          <Button label={nextDocument.kind === 'policy' ? 'Add insurance policy' : 'Add service record'}
            icon="file-plus" disabled={!!busy} onPress={() => setOverlay({ type: 'intake', kind: nextDocument.kind })} />
          <Button label={`View sources for ${nextDocument.question}`} tone="ghost" disabled={!!busy}
            onPress={() => takeAssistantAction({ type: 'finding', id: nextDocument.findingId })} />
        </Card>}
        <EvidenceDocuments data={data} busy={!!busy} onOpen={(documentId, rowId) =>
          setOverlay({ type: 'review', id: documentId, rowId })} />
        {canAddEvidence && <Button label="Add evidence" icon="plus" onPress={addEvidence} disabled={!!busy} />}
      </>}
      {activeTab === 'Timeline' && <>
        <View style={ui.between}><Text accessibilityRole="header" style={[ui.title, ui.grow]}>Timeline</Text><ReviewArt name="calendar" /></View>
        <Timeline data={data} onRevision={(entry) => setOverlay({ type: 'revision', revision: entry })} />
      </>}
    </ScrollView>
    {overlay?.type === 'assistant' && <CaseAssistant data={data} busy={!!busy} canAct={canAct}
      canAddEvidence={canAddEvidence} canReviewDocuments={!hostedBuild && !(cloudBuild && data.sample)}
      supportsAssistance={versioned && (!cloudBuild || !data.sample)} supportsPolicyLookup={live && policyLookup} policyTask={policyTask}
      supportsPriceChecks={live && indiaPriceChecks} priceStatus={automaticPriceStatus}
      live={live} savedPlan={assistantPlan} onPlan={rememberGoal} onAction={takeAssistantAction} onClose={close} />}
    {canAddEvidence && overlay?.type === 'intake' && <Intake busy={!!busy} startKind={overlay.kind ?? (hasInvoice ? 'service_record' : 'invoice')} onClose={close}
      discarding={discarding} onDiscard={() => { cancelRequested.current = true; uploadControl.current?.abort(); setDiscarding(true); }}
      onPaste={async (kind, text) => { await importEvidence(kind, text); }} onFile={importEvidence} />}
    {reviewing && overlay?.type === 'review' && <Review key={reviewing.id} doc={reviewing}
      initialRowId={overlay.rowId} original={documentPreview(data.id, reviewing.id)}
      allowQuoteSourceText={indiaPriceChecks}
      readOnly={hostedBuild || !!overlay.rowId || !!overlay.returnTo || (cloudBuild && data.sample)} busy={!!busy}
      onClose={() => { if (overlay.returnTo) setOverlay(overlay.returnTo); else close(); }} onConfirm={confirm}
      onDiscard={async () => {
        await update('discard', `/documents/${reviewing.id}/discard`, { revision });
        setOverlay(undefined);
      }} onReplace={async () => {
        await update('discard', `/documents/${reviewing.id}/discard`, { revision });
        setOverlay({ type: 'intake', kind: reviewing.kind });
      }} />}
    {overlay?.type === 'evidence' && <Evidence entry={overlay.entry} onSource={(source) => {
      const doc = sourceDocument(source);
      if (doc) setOverlay({ type: 'review', id: doc.id, rowId: source.row_id, returnTo: overlay });
    }} canOpenSource={(source) => !!sourceDocument(source)} onClose={() => {
      if (overlay.returnTo) setOverlay({ type: 'revision', revision: overlay.returnTo });
      else close();
    }} />}
    {overlay?.type === 'revision' && <Sheet title={revisionTitle(data, overlay.revision)} onClose={close}>
      <ScrollView contentContainerStyle={ui.content}>
        <RevisionComparison data={data} item={overlay.revision} />
        {overlay.revision.findings.map((finding) => <FindingCard key={finding.id} finding={finding}
          onPress={(entry) => setOverlay({ type: 'evidence', entry, returnTo: overlay.revision })} />)}
      </ScrollView>
    </Sheet>}
    {live && followUps && overlay?.type === 'follow-ups' &&
      <FollowUps data={data} initialTitle={overlay.initialTitle} onUpdate={setData}
        onClose={overlay.fromAssistance ? () => setOverlay({ type: 'assistance' }) : close} />}
    {live && overlay?.type === 'scheme-guide' && <CoverageGuide onClose={close}
      initialCity={overlay.city} initialHospital={overlay.hospital} />}
    {live && overlay?.type === 'hospital-source' && <AssistanceSources onClose={close} treatment={overlay.treatment}
      lookup={assistanceLookup} onPolicyFollowUp={planPolicyFollowUp}
      onCategoryReview={indiaReview ? () => setOverlay({ type: 'india-aid' }) : undefined} />}
    {overlay?.type === 'review-tools' && <ReviewTools onClose={close} tools={[
      ...(showAssistance ? [{ label: live ? 'Help with paying' : 'Check assistance', icon: 'heart' as const,
        action: () => setOverlay({ type: 'assistance' }) }] : []),
      ...(canAddSettlement ? [{ label: 'Add settlement advice', icon: 'file-plus' as const,
        action: () => setOverlay({ type: 'intake', kind: 'settlement' }) }] : []),
      ...(canCheckPolicy ? [{ label: indiaPriceChecks ? 'Check issued policy' : 'Check hospital prices and policy',
        icon: 'shield' as const, action: () => setOverlay({ type: 'india-review', initial: indiaPriceChecks ? 'insurance' : undefined }) }] : []),
      ...(manageFollowUps ? [{ label: 'Manage follow-ups', icon: 'receipt' as const,
        action: () => setOverlay({ type: 'follow-ups' }) }] : []),
    ]}>{suggestedSources}</ReviewTools>}
    {live && overlay?.type === 'price-lookup' && <AutomaticPriceReview lookup={priceLookup} saved={savedPriceResults} onClose={close}
      onFallback={kind => setOverlay({ type: 'india-review', initial: kind, fallback: kind,
        quote: overlay.quote, quoteId: overlay.quoteId })} />}
    {live && overlay?.type === 'india-review' && <IndiaReview data={data}
      initial={overlay.initial ?? (overlay.uin ? 'insurance' : 'tariff')}
      priceChecks={indiaPriceChecks} initialUin={overlay.uin} initialTreatment={overlay.quote?.treatment ?? treatment}
      initialQuoteId={overlay.quoteId}
      fallback={overlay.fallback ? (priceLookup.result?.fallback ?? []).filter(item => item.kind === overlay.fallback) : undefined}
      onAddQuote={(quoteTreatment) => setOverlay({ type: 'intake', kind: 'service_record', quote: { treatment: quoteTreatment } })}
      onPriceCheck={rememberPriceCheck}
      onClose={overlay.fallback ? () => setOverlay({ type: 'price-lookup', quote: overlay.quote, quoteId: overlay.quoteId }) : close} />}
    {live && overlay?.type === 'india-aid' && <IndiaReview data={data} initial="aid"
      onClose={() => setOverlay({ type: 'assistance' })} />}
    {overlay?.type === 'assistance' && (live ? (policyLookup
      ? <AssistanceSources onClose={close} lookup={assistanceLookup} onPolicyFollowUp={planPolicyFollowUp}
        onCategoryReview={indiaReview ? () => setOverlay({ type: 'india-aid' }) : undefined} />
      : indiaReview ? <IndiaReview data={data} initial="aid" onClose={close} /> : <AssistanceSources onClose={close} />)
      : <Assistance caseId={id} revision={revision} onClose={close} />)}
    {overlay?.type === 'action' && action && <Outreach key={`${id}:${action}`} action={action} draft={draft}
      approved={approved} receipt={receipt} busy={busy} live={live} animateDraft={overlay.animateDraft}
      error={error} onDismissError={() => setError('')} onClose={() => {
        if (busy === `draft-${action}`) setOverlay(undefined);
        else close();
      }}
      onApprove={() => {
        if (draft) void update('approve', '/approvals', { action, revision, hash: draft.hash }).catch(report);
      }}
      onAuthorize={live ? async (expected) => {
        try {
          const current = outreachConsent ? await request<Case>(`/cases/${id}/handoffs/authorize`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': `handoff-${newImportId()}` },
            body: JSON.stringify({ action, revision: expected.revision, hash: expected.hash, confirmed: true }),
          }) : await getCase(id);
          setData(current);
          const grant = current.approvals[action];
          if (current.sample || current.revision !== expected.revision || current.investigated_revision !== expected.revision
              || !matchesApprovedDraft(grant?.revision === expected.revision && grant.hash === expected.hash, current.drafts[action], expected)) {
            throw new Error('This approval is no longer current. Review the case before opening a phone app.');
          }
        } catch (cause) {
          if (cause instanceof ApiError && cause.status === 409) await refresh();
          throw cause;
        }
      } : undefined}
      emailStatus={action === 'letter' && draft ? data.email_deliveries?.[`${draft.revision}:${draft.hash}`]?.status : undefined}
      onSendApprovedEmail={live && canSendEmail && action === 'letter' && draft ? async (expected, recipient) => {
        const delivery = await request<NonNullable<Case['email_deliveries']>[string]>(`/cases/${id}/deliveries/email`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'letter', revision: expected.revision, hash: expected.hash, recipient, confirmed: true }),
        });
        setData(current => current?.id === id ? { ...current, email_deliveries: {
          ...current.email_deliveries, [`${delivery.revision}:${delivery.hash}`]: delivery,
        } } : current);
      } : undefined}
      onPreview={live && canAct ? () => void previewPacket() : undefined}
      onFollowUp={live && followUps ? () => setOverlay({ type: 'follow-ups', initialTitle: 'Check back with hospital billing' }) : undefined}
      onLetter={live && canAct ? () => void prepare('letter') : undefined}
      onWithdrawApproval={live && outreachConsent && draft ? () => {
        void update('withdraw-approval', '/approvals/withdraw', { action, revision, hash: draft.hash }).catch(report);
      } : undefined}
      onSimulate={(step) => void simulate(step)}
      onEdit={versioned && !hostedBuild && action === 'letter' ? async (text) => {
        try { await update('edit-letter', '/drafts/letter', { revision, text }, 'PATCH'); }
        catch (cause) { report(cause); throw cause; }
      } : undefined} />}
    {overlay?.type === 'packet' && <Sheet title="Redacted PDF preview" onClose={close}>
      <View style={ui.grow}>
      <ScrollView contentContainerStyle={ui.content}>
        {error ? <Message text={error} /> : null}
        {overlay.lines.length
          ? <Animated.View entering={evidenceReveal} style={ui.stack}>
            <PacketPreview lines={overlay.lines} revision={overlay.revision} live={live} />
          </Animated.View>
          : <EmptyState>The preview is empty. Close this view and try again.</EmptyState>}
        {live && reportLinks && overlay.revision === revision && overlay.lines.length > 0 &&
          <ReportLinks key={`${id}:${revision}`} caseId={id} revision={revision} />}
      </ScrollView>
      <SuccessPopup notice={packetSuccess.notice} />
      </View>
      <ActionBar>
        {supportsLocalPacketActions && <Button label="Open PDF" icon="file-text" busy={busy === 'open'}
          disabled={!canExportPacket || !!busy} onPress={() => void handlePacket('open')} />}
        <View style={supportsLocalPacketActions && !compact ? ui.row : ui.stack}>
          {supportsLocalPacketActions && <View style={!compact && ui.grow}>
            <Button label="Save a copy" icon="download" tone="light" busy={busy === 'save'}
              disabled={!canExportPacket || !!busy} onPress={() => void handlePacket('save')} />
          </View>}
          <View style={supportsLocalPacketActions && !compact && ui.grow}>
            <Button label={supportsLocalPacketActions ? 'Share PDF' : 'Share redacted PDF'} icon="share-2"
              tone={supportsLocalPacketActions ? 'ghost' : 'primary'} busy={busy === 'share'}
              disabled={!canExportPacket || !!busy} onPress={() => void handlePacket('share')} />
          </View>
        </View>
      </ActionBar>
    </Sheet>}
  </Screen>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  toolbar: { paddingHorizontal: 16, paddingVertical: 6, gap: 8 },
  tabBar: { flexGrow: 0, borderBottomWidth: 1, borderBottomColor: color.line },
  tabs: { flexGrow: 1, flexDirection: 'row', paddingHorizontal: 8 },
  tab: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingVertical: 8,
    paddingHorizontal: 3, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  compactTab: { flexGrow: 1, flexShrink: 0, flexBasis: 'auto', paddingHorizontal: 12 },
  tabActive: { borderBottomColor: color.primary },
  tabLabel: { color: color.muted, fontFamily: font.medium, fontSize: 14, lineHeight: 20, letterSpacing: 0.1, textAlign: 'center' },
  tabLabelActive: { color: color.ink },
  reviewShortcut: { padding: 12, minHeight: 48, borderRadius: radius.card, borderWidth: 1,
    borderColor: color.outline, backgroundColor: color.card },
}));
