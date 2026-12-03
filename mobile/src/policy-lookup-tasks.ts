import type { components } from './generated/fairbill-v1';

export type PolicyResult = components['schemas']['PolicyLookup'];
export type PolicyScope = { owner: string; caseId: string; revision: number };
type PolicyResponse = { phase: 'result'; result: PolicyResult } | { phase: 'refresh' };
type Outcome = PolicyResponse | { phase: 'retry' };
export type PolicyTask = { hospital: string } & (Outcome | { phase: 'checking' });
type ReadPolicy = (signal: AbortSignal) => Promise<PolicyResponse>;
type Entry = { revision: number; task: PolicyTask; control: AbortController };
const entryKey = ({ owner, caseId }: PolicyScope) => JSON.stringify([owner, caseId]);

export function createPolicyLookupTasks() {
  const entries = new Map<string, Entry>();
  const listeners = new Set<() => void>();
  const verifiedListeners = new Set<(scope: PolicyScope) => void>();
  const notify = () => listeners.forEach(listener => listener());

  function find(scope: PolicyScope) {
    const entry = entries.get(entryKey(scope));
    return entry?.revision === scope.revision ? entry : undefined;
  }

  function remove(key: string) {
    const entry = entries.get(key);
    if (!entry) return;
    entries.delete(key);
    entry.control.abort();
    notify();
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    subscribeVerified(listener: (scope: PolicyScope) => void) {
      verifiedListeners.add(listener);
      return () => { verifiedListeners.delete(listener); };
    },
    get(scope: PolicyScope) { return find(scope)?.task; },
    invalidate(scope: PolicyScope) {
      const key = entryKey(scope);
      const entry = entries.get(key);
      if (entry && entry.revision < scope.revision) remove(key);
    },
    cancel(scope: PolicyScope) {
      if (find(scope)?.task.phase === 'checking') remove(entryKey(scope));
    },
    dropCase(owner: string, caseId: string) {
      remove(JSON.stringify([owner, caseId]));
    },
    clear() {
      const previous = [...entries.values()];
      entries.clear();
      previous.forEach(entry => entry.control.abort());
      if (previous.length) notify();
    },
    async start(scope: PolicyScope, hospital: string, read: ReadPolicy) {
      const key = entryKey(scope);
      const previous = entries.get(key);
      if (previous && (previous.revision > scope.revision ||
        (previous.revision === scope.revision && previous.task.phase === 'checking'))) return;
      previous?.control.abort();
      const entry: Entry = { revision: scope.revision, task: { hospital, phase: 'checking' }, control: new AbortController() };
      entries.set(key, entry);
      notify();
      let outcome: Outcome = { phase: 'retry' };
      try {
        const value = await read(entry.control.signal);
        if (value.phase === 'refresh' || value.result.revision !== scope.revision) {
          outcome = { phase: 'refresh' };
        } else if ((!value.result.source || value.result.source.id === hospital) &&
          (value.result.status !== 'verified' || (value.result.source && value.result.excerpt?.trim()))) {
          outcome = value;
        }
      } catch {
        // Transport failures remain retryable.
      }
      if (entries.get(key) === entry && !entry.control.signal.aborted) {
        entry.task = { hospital, ...outcome };
        notify();
        if (entries.get(key) === entry && outcome.phase === 'result' && outcome.result.status === 'verified') {
          verifiedListeners.forEach(listener => listener(scope));
        }
      }
    },
  };
}

export const hospitalPolicyTasks = createPolicyLookupTasks();

export function policyTaskLabel(task: PolicyTask) {
  if (task.phase === 'checking') return 'View policy check';
  if (task.phase === 'result') return 'View policy result';
  return task.phase === 'refresh' ? 'Reload policy check' : 'Retry policy check';
}

export function policyTaskStatus(task: PolicyTask) {
  if (task.phase === 'checking') return 'Checking the hospital’s published page';
  if (task.phase === 'result') {
    return {
      verified: 'Policy excerpt verified',
      stale: 'Published wording changed',
      failed: 'Source could not be reached',
      unsupported: 'Hospital policy is unavailable',
    }[task.result.status];
  }
  return task.phase === 'refresh' ? 'The case changed during the check' : 'The check could not finish';
}
