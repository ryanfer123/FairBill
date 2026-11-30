import * as Crypto from 'expo-crypto';
import type { Case } from './api';
import { billSuggestions } from './bill-checks';
import { accountUser } from './cloud-auth';
import { nativeBillChecks } from './native-bill-checks';

export const alertOwner = (owner: string) => digest(['review-alert-owner', owner]);
const alertCase = (id: string) => digest(['review-alert-case', id]);

function digest(values: (string | number)[]) {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, JSON.stringify(values));
}

export async function checkConfirmedBill(data: Case, accountId: string | undefined) {
  if (!accountId || !nativeBillChecks?.postReviewAlert || !billSuggestions(data).length) return;
  const [owner, caseKey, revisionKey] = await Promise.all([
    alertOwner(accountId), alertCase(data.id),
    digest(['review-alert-revision', accountId, data.id, data.revision]),
  ]);
  if (accountUser()?.id === accountId) {
    await nativeBillChecks.postReviewAlert(owner, caseKey, revisionKey, data.id);
  }
}

export async function dismissBillAlert(id: string) {
  if (nativeBillChecks?.dismissReviewAlert) await nativeBillChecks.dismissReviewAlert(await alertCase(id));
}
