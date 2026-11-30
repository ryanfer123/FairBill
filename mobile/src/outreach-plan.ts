import type { Draft } from './api';

const address = /^[a-z0-9_%+-]+(?:\.[a-z0-9_%+-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i;

export function prepareHandoff(draft: Draft, destination: string) {
  const call = draft.action === 'call';
  const target = call ? destination.replace(/[ ()-]/g, '') : destination.trim();
  if (call ? !/^\+?\d{6,15}$/.test(target) : !address.test(target)) {
    throw new Error(call ? 'Enter the billing desk’s phone number.' : 'Enter one billing email address.');
  }
  return { draft, target };
}

export type Handoff = ReturnType<typeof prepareHandoff>;
export const billingSubject = 'Hospital bill clarification';

export function emailUrl(handoff: Handoff) {
  const [local, domain] = handoff.target.split('@');
  return `mailto:${encodeURIComponent(local!)}@${domain}?subject=${encodeURIComponent(billingSubject)}&body=${encodeURIComponent(handoff.draft.text)}`;
}

export function matchesApprovedDraft(approved: boolean, current: Draft | undefined, requested: Draft) {
  return approved && current?.action === requested.action && current.revision === requested.revision
    && current.hash === requested.hash && current.text === requested.text;
}

export const callPaths = {
  reached: { label: 'I reached billing', title: 'Ask for a review and a reference number', detail: 'Use the questions in your script. Ask when you should expect a written response and note the reference number.' },
  documents: { label: 'They asked for evidence', title: 'Check where to send the evidence', detail: 'Ask which document they need and confirm the right channel. Preview the redacted packet before deciding what to share.' },
  reference: { label: 'They gave me a reference', title: 'Set a follow-up date', detail: 'Keep the reference and any date billing gave you. If they promised a correction, ask for a revised itemised bill.' },
  unavailable: { label: 'I couldn’t reach billing', title: 'Find the right desk or try again', detail: 'Ask the hospital switchboard for accounts or patient billing. If you prefer a written record, prepare a clarification letter.' },
} as const;
