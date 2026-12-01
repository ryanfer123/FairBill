import { accountUser } from './cloud-auth';
import { releaseDocumentCopy } from './document-cache';
import type { PickedDocument } from './document-picker';

let latest: { caseId: string; documentId: string; owner: string | undefined; asset: PickedDocument } | undefined;

export function rememberDocumentPreview(caseId: string, documentId: string, asset: PickedDocument) {
  if (latest?.asset.uri !== asset.uri) forgetDocumentPreview();
  latest = { caseId, documentId, owner: accountUser()?.id, asset };
}

export function forgetDocumentPreview(caseId?: string, documentId?: string) {
  if (!latest || (caseId && latest.caseId !== caseId) || (documentId && latest.documentId !== documentId)) return;
  releaseDocumentCopy(latest.asset);
  latest = undefined;
}

export function documentPreview(caseId: string, documentId: string) {
  if (latest?.caseId === caseId && latest.documentId === documentId && latest.owner === accountUser()?.id) {
    return latest.asset;
  }
}
