import type { components } from './generated/fairbill-v1';

type PriceLookup = components['schemas']['PriceLookup'];

export function priceReviewStatus(result: PriceLookup | undefined, failed: boolean, saved: number) {
  const comparisons = (result?.matches ?? []).reduce((total, item) => total + item.result.findings.length, saved);
  if (comparisons) return `${comparisons} price ${comparisons === 1 ? 'comparison' : 'comparisons'}`;
  if (!result) return failed ? 'Price lookup unavailable' : 'Checking official prices…';
  if (result.source_unavailable) return 'Official prices could not be verified';
  return 'No verified price match';
}
