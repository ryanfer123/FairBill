import { requireNativeView } from 'expo';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform, type ViewProps } from 'react-native';

export const useAndroidViews = Platform.OS === 'android' && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

export type ArtLayer = { path: string; fill?: string; stroke?: string; strokeWidth?: number };
export const NativeArt = useAndroidViews
  ? requireNativeView<ViewProps & { layers: ArtLayer[]; compact?: boolean }>('FairBillReviewArt')
  : null;
