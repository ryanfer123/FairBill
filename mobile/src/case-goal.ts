import * as SecureStore from 'expo-secure-store';
import { readStoredCaseGoal, type StoredCaseGoal } from './case-intent';
import { accountUser, cloudBuild } from './cloud-auth';

function preferenceKey() {
  const owner = cloudBuild ? accountUser()?.id : 'device';
  return owner ? `fairbill.last_case_goal.${owner}` : undefined;
}

export async function loadCaseGoal(caseId: string) {
  const key = preferenceKey();
  return key ? readStoredCaseGoal(await SecureStore.getItemAsync(key), caseId) : undefined;
}

export async function saveCaseGoal(goal: StoredCaseGoal) {
  const key = preferenceKey();
  if (key) await SecureStore.setItemAsync(key, JSON.stringify(goal));
}

export async function clearCaseGoal(caseId?: string) {
  const key = preferenceKey();
  if (key && (caseId === undefined || readStoredCaseGoal(await SecureStore.getItemAsync(key), caseId))) {
    await SecureStore.deleteItemAsync(key);
  }
}
