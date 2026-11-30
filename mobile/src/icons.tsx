import Svg, { Path } from 'react-native-svg';
import { processColor } from 'react-native';
import { NativeArt } from './native-art';

const paths = {
  archive: 'M4 8h16v11H4zM3 4h18v4H3zM10 12h4',
  restore: 'M9 5 4 10l5 5M4 10h10a5 5 0 0 1 0 10h-3',
  more: 'M5 12h.1m6.9 0h.1m6.9 0h.1',
  'alert-circle': 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 5v5m0 3h.1',
  'arrow-left': 'M20 12H4m7-7-7 7 7 7',
  'arrow-right': 'M4 12h16m-7-7 7 7-7 7',
  'arrow-up-right': 'M5 19 19 5M9 5h10v10',
  camera: 'M4 7h4l2-3h4l2 3h4a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Zm8 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  check: 'm5 12 4 4L19 6',
  'check-circle': 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM8 12l3 3 5-6',
  'check-square': 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm3 8 3 3 5-6',
  'chevron-down': 'm6 9 6 6 6-6',
  'chevron-right': 'm9 5 7 7-7 7',
  'chevron-up': 'm6 15 6-6 6 6',
  circle: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
  download: 'M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4',
  'edit-2': 'm4 16 11-11a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L8 20H4zm9-9 4 4',
  'external-link': 'M13 4h7v7m0-7-9 9m7-1v7H5V6h7',
  'file-plus': 'M6 3h8l4 4v14H6zM14 3v5h4m-9 6h6m-3-3v6',
  'file-text': 'M6 3h8l4 4v14H6zM14 3v5h4m-9 4h6m-6 4h6',
  folder: 'M3 7V5h7l2 2h8a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Zm0 3h18',
  heart: 'M12 20 4 12a4.5 4.5 0 0 1 6-6l2 2 2-2a4.5 4.5 0 0 1 6 6Z',
  'help-circle': 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM10 9a2 2 0 1 1 3 2l-1 1v1m0 3h.1',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 4M15 9h.1',
  key: 'M14 6a4 4 0 1 1 0 8h-2l-6 6H3v-3l7-7V9a4 4 0 0 1 4-3Zm1 4h.1',
  layers: 'm12 3 9 5-9 5-9-5Zm-9 9 9 5 9-5m-18 4 9 5 9-5',
  link: 'm10 8 3-3a4 4 0 0 1 6 6l-3 3m-2 2-3 3a4 4 0 0 1-6-6l3-3m1 5 6-6',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3m-12 0h14v10H5zm7 4v3',
  'log-out': 'M11 4H4v16h7m-2-8h12m-4-4 4 4-4 4',
  mail: 'M3 5h18v14H3zm0 2 9 7 9-7',
  maximize: 'M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5m5-3h8',
  'message-circle': 'M4 5h16v11h-9l-5 4v-4H4zm4 5h8m-8 3h5',
  phone: 'M7 4 4 6c-1 5 7 14 13 14l3-3-5-4-2 2a14 14 0 0 1-4-4l2-2Z',
  'phone-call': 'M7 4 4 6c-1 5 7 14 13 14l3-3-5-4-2 2a14 14 0 0 1-4-4l2-2ZM15 4a7 7 0 0 1 5 5m-5-2a3 3 0 0 1 2 2',
  plus: 'M12 5v14M5 12h14',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zm3 5h6m-6 4h6m-6 4h3',
  'refresh-cw': 'M20 10a8 8 0 1 0 .1 4m0-9v5h-5',
  'scan-bill': 'M3 7V4h3m12 0h3v3m0 10v3h-3m-12 0H3v-3M6.5 9h2.7l1.2-2h3.2l1.2 2h2.7v8h-11zm5.5 1.5a2.25 2.25 0 1 0 0 4.5 2.25 2.25 0 0 0 0-4.5Z',
  search: 'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm5 11 5 5',
  send: 'm3 10 18-7-7 18-3-8Zm8 3L21 3',
  settings: 'M3 6h5m4 0h9M3 12h10m4 0h4M3 18h3m4 0h11M8 4h4v4H8zm5 6h4v4h-4zm-7 6h4v4H6z',
  'share-2': 'M12 15V3m-4 4 4-4 4 4M7 11H4v10h16V11h-3',
  shield: 'm12 3 8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6zm-4 9 3 3 5-6',
  square: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z',
  'trash-2': 'M4 6h16m-14 0 1 14h10l1-14M9 6V3h6v3m-5 4v6m4-6v6',
  upload: 'M9 18H6a4 4 0 0 1-1-8 7 7 0 0 1 13-1 4.5 4.5 0 0 1 0 9h-3m-3 2V10m-3 3 3-3 3 3',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm-8 16a8 6 0 0 1 16 0Z',
  'user-check': 'M10 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm-7 16a7 6 0 0 1 12-4m1 2 2 2 4-5',
  x: 'm5 5 14 14M19 5 5 19',
} as const;

export type IconName = keyof typeof paths;

export function AppIcon({ name, size, color, selected }: { name: IconName; size: number; color: string; selected?: boolean }) {
  const strokeWidth = name === 'more' ? 2.6 : selected ? 2.1 : 1.75;
  const nativeColor = NativeArt ? processColor(color) : undefined;
  if (NativeArt && typeof nativeColor === 'number') return <NativeArt compact
    layers={[{ path: paths[name], stroke: `#${(nativeColor >>> 0).toString(16).padStart(8, '0')}`, strokeWidth }]}
    style={{ width: size, height: size }} accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none" />;
  return <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none">
    <Path d={paths[name]} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}
