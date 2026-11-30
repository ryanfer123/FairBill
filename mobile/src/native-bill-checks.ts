import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

export const nativeBillChecks = Platform.OS === 'android' ? requireOptionalNativeModule<{
  startReview(token: string, features: number[], weights: number[]): Promise<void>;
  readReview(token: string): Promise<number | null>;
  completeReview(token: string): Promise<number | null>;
  clearReview(): Promise<void>;
}>('FairBillChecks') : null;
