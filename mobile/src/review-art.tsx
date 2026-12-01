import Svg, { Path } from 'react-native-svg';
import { useFairBillTheme } from './theme';
import { NativeArt, type ArtLayer } from './native-art';

type ReviewArtName = 'casebook' | 'calendar' | 'evidence' | 'scan-bill' | 'bill' | 'reviewed-bill' | 'price-check';
function rounded(x: number, y: number, w: number, h: number, r: number) {
  return `M${x + r} ${y}h${w - 2*r}q${r} 0 ${r} ${r}v${h - 2*r}q0 ${r} -${r} ${r}h-${w - 2*r}q-${r} 0 -${r} -${r}v-${h - 2*r}q0 -${r} ${r} -${r}z`;
}

export function ReviewArt({ name, size = 76 }: { name: ReviewArtName; size?: number }) {
  const { color, dark } = useFairBillTheme();
  const ink = dark ? color.ink : color.accentInk;
  const lavender = dark ? color.surfaceContainer : color.lavender;
  const mint = dark ? color.surfaceContainer : color.mint;
  const blue = dark ? color.surfaceContainer : color.blue;
  const marker = dark ? color.mint : mint;
  const markerOutline = dark ? color.mint : ink;

  const layer = (path: string, fill?: string, stroke: string | null = ink, strokeWidth?: number): ArtLayer =>
    ({ path, fill, stroke: stroke ?? undefined, strokeWidth });

  let layers: ArtLayer[];
  switch (name) {
    case 'bill':
    case 'reviewed-bill': {
      const reviewed = name === 'reviewed-bill';
      const receipt = 'M18 10h33l10 10v48l-7-4-7 4-7-4-7 4-7-4-7 4-7-4V16q0-6 6-6z';
      const tab = reviewed ? color.mint : color.action;
      layers = [
        layer(rounded(17, 16, 49, 55, 7), color.stamp, null),
        layer(receipt, color.card),
        layer('M50 10v11h11M23 29h27m-27 9h16m-16 9h13'),
        layer(rounded(41, 43, 32, 22, 7), dark ? color.surfaceContainer : tab),
        layer(reviewed ? 'm50 54 5 5 9-10' : 'M50 51h14m-14 6h8', undefined, dark ? tab : ink, 3),
      ];
      break;
    }
    case 'scan-bill': {
      const paper = 'M25 9h25l10 10v45l-6-3-6 3-6-3-6 3-6-3-6 3V16a7 7 0 0 1 1-7z';
      const corner = dark ? color.blue : ink;
      layers = [
        layer(rounded(11, 17, 64, 52, 13), color.stamp, null),
        layer(rounded(7, 13, 64, 52, 13), blue),
        layer(paper, color.card),
        layer('M49 9v11h11M32 28h17m-17 18h17m-17 7h11'),
        layer(rounded(31, 34, 22, 6, 3), dark ? color.mint : color.action, null),
        layer('M16 32v-6q0-3 3-3h4m39 0h5q3 0 3 3v6m0 17v7q0 3-3 3h-5m-39 0h-4q-3 0-3-3v-7',
          undefined, corner, 3),
      ];
      break;
    }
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
    case 'price-check':
      layers = [
        layer(rounded(13, 17, 60, 48, 9), color.stamp, null),
        layer(rounded(8, 12, 60, 48, 9), blue),
        layer('M18 24h39m-39 7h26'),
        layer(rounded(19, 37, 33, 7, 3), color.primary, null),
        layer(rounded(19, 48, 23, 7, 3), ink, null),
        layer(rounded(51, 46, 23, 23, 7), marker, markerOutline),
        layer('M58 56h9m-9 5h9', undefined, color.accentInk, 2.4),
      ];
      break;
  }

  const height = Math.round(size * 78 / 84);
  if (NativeArt) return <NativeArt layers={layers} style={{ width: size, height }}
    accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none" />;

  return <Svg width={size} height={height} viewBox="0 0 84 78" accessible={false}
    importantForAccessibility="no-hide-descendants" pointerEvents="none">
    {layers.map(({ path, fill, stroke, strokeWidth }) => <Path key={path} d={path} fill={fill ?? 'none'}
      stroke={stroke ?? 'none'} strokeWidth={strokeWidth ?? 2.8} strokeLinejoin="round" strokeLinecap="round" />)}
  </Svg>;
}
