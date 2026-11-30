import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

export const nativeCoverageReminder = Platform.OS === 'android' ? requireOptionalNativeModule<{
  schedule(timestamp: number): Promise<boolean>;
  read(): Promise<number | null>;
  cancel(): Promise<void>;
}>('FairBillCoverageReminder') : null;
