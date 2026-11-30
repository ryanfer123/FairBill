import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

export type ReviewAlertStatus = 'off' | 'on' | 'blocked';

export const nativeBillChecks = Platform.OS === 'android' ? requireOptionalNativeModule<{
  startReview(token: string, features: number[], weights: number[]): Promise<void>;
  readReview(token: string): Promise<number | null>;
  completeReview(token: string): Promise<number | null>;
  reviewAlertStatus(owner: string): Promise<ReviewAlertStatus>;
  setReviewAlerts(owner: string, enabled: boolean): Promise<ReviewAlertStatus>;
  postReviewAlert(owner: string, caseKey: string, revisionKey: string, caseId: string): Promise<void>;
  dismissReviewAlert(caseKey: string): Promise<void>;
  clearReview(): Promise<void>;
}>('FairBillChecks') : null;
