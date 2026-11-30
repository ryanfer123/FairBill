import { requireNativeView } from 'expo';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform, type ViewProps } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useFairBillTheme } from './theme';

type ReviewArtName = 'casebook' | 'calendar' | 'evidence';
type Layer = { path: string; fill?: string; stroke?: string; strokeWidth?: number };

const NativeReviewArt = Platform.OS === 'android' && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient
  ? requireNativeView<ViewProps & { layers: Layer[] }>('FairBillReviewArt')
  : null;

function rounded(x: number, y: number, w: number, h: number, r: number) {
  return `M${x + r} ${y}h${w - 2*r}q${r} 0 ${r} ${r}v${h - 2*r}q0 ${r} -${r} ${r}h-${w - 2*r}q-${r} 0 -${r} -${r}v-${h - 2*r}q0 -${r} ${r} -${r}z`;
}

export function ReviewArt({ name }: { name: ReviewArtName }) {
  const { color, dark } = useFairBillTheme();
  const ink = dark ? color.ink : color.accentInk;
  const lavender = dark ? color.surfaceContainer : color.lavender;
  const mint = dark ? color.surfaceContainer : color.mint;
  const blue = dark ? color.surfaceContainer : color.blue;
  const marker = dark ? color.mint : mint;
  const markerOutline = dark ? color.mint : ink;

  const layer = (path: string, fill?: string, stroke: string | null = ink, strokeWidth?: number): Layer =>
    ({ path, fill, stroke: stroke ?? undefined, strokeWidth });

  let layers: Layer[];
  switch (name) {
    case 'casebook':
      layers = [
        layer(rounded(16, 18, 57, 55, 8), color.stamp, null),
        layer(rounded(11, 13, 57, 55, 8), mint),
        layer('M28 13h32a8 8 0 0 1 8 8v39a8 8 0 0 1-8 8H28z', color.card),
        layer('M48 10h12v25l-6-4-6 4z', lavender),
        layer('M36 43h22m-22 8h15m-15 8h19M19 26v28'),
      ];
      if (dark) layers.push(layer('M54 15v11', undefined, color.lavender));
      break;
    case 'calendar':
      layers = [
        layer(rounded(15, 20, 62, 51, 9), color.stamp, null),
        layer(rounded(10, 15, 62, 51, 9), color.card),
        layer('M19 15h44a9 9 0 0 1 9 9v7H10v-7a9 9 0 0 1 9-9z', lavender),
        layer('M25 8v13m32-13v13M21 41h7m7 0h7m-21 11h7m7 0h7'),
        layer(rounded(50, 38, 13, 15, 4), marker, markerOutline),
        layer('m53 45 2 2 4-4', undefined, color.accentInk, 2),
      ];
      break;
    case 'evidence':
      layers = [
        layer(rounded(27, 28, 47, 42, 8), color.stamp, null),
        layer(rounded(10, 12, 47, 39, 8), blue),
        layer('M19 23h27m-27 9h14'),
        layer(rounded(22, 23, 47, 42, 8), color.card),
        layer('M32 35h25m-25 9h15m-15 9h12'),
        layer(rounded(49, 44, 24, 20, 6), marker, markerOutline),
        layer('m55 54 4 4 8-8', undefined, color.accentInk),
      ];
      break;
  }

  if (NativeReviewArt) return <NativeReviewArt layers={layers} style={{ width: 76, height: 70 }}
    accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none" />;

  return <Svg width={76} height={70} viewBox="0 0 84 78" accessible={false}
    importantForAccessibility="no-hide-descendants" pointerEvents="none">
    {layers.map(({ path, fill, stroke, strokeWidth }) => <Path key={path} d={path} fill={fill ?? 'none'}
      stroke={stroke ?? 'none'} strokeWidth={strokeWidth ?? 2.8} strokeLinejoin="round" strokeLinecap="round" />)}
  </Svg>;
}
