import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import type { City } from './india-cities';
import { useFairBillTheme } from './theme';

export type IllustrationName = 'receipt' | 'balance' | 'corrected' | 'evidence' | 'letter' | 'history' | 'settings'
  | 'cases' | 'confirm' | 'identity' | 'packet' | 'welcome' | 'signin' | 'scan' | 'alert' | 'account-delete' | 'status' | 'location' | City;

const accentByName: Record<IllustrationName, 'blue' | 'action' | 'mint' | 'lavender'> = {
  receipt: 'blue', balance: 'action', corrected: 'mint', evidence: 'blue', letter: 'action',
  history: 'lavender', settings: 'blue', cases: 'action', confirm: 'lavender',
  identity: 'blue', packet: 'blue', welcome: 'mint', signin: 'lavender', scan: 'blue', alert: 'action',
  'account-delete': 'lavender', status: 'blue', location: 'mint',
  hyderabad: 'lavender', bengaluru: 'mint', mumbai: 'blue', chennai: 'action', 'new-delhi': 'mint',
};

type ArtworkProps = {
  name: IllustrationName;
  paper: string;
  accent: string;
  detail: string;
  dark: boolean;
};

function Artwork({ name, paper, accent, detail, dark }: ArtworkProps) {
  const smallFill = dark ? paper : accent;
  switch (name) {
    case 'hyderabad': // Charminar
      return <>
        <Path d="M21 44V27h22v17Z" fill={smallFill} />
        <Path d="M14 44V22h8v22Zm28 0V22h8v22Z" fill={paper} />
        <Path d="M13 22c0-3 2-5 5-7 3 2 5 4 5 7Zm28 0c0-3 2-5 5-7 3 2 5 4 5 7Z" fill={smallFill} />
        <Path d="M27 44v-7c0-3 2-5 5-7 3 2 5 4 5 7v7Z" fill={paper} />
        <Path d="M14 31h8m20 0h8M12 45h40" />
      </>;
    case 'bengaluru': // Vidhana Soudha
      return <>
        <Path d="M14 44V30h9v-6h18v6h9v14Z" fill={paper} />
        <Path d="M24 24a8 8 0 0 1 16 0Z" fill={smallFill} />
        <Path d="M32 16v-3M22 29h20M26 32v11m6-11v11m6-11v11m-20-9v5m28-5v5M12 45h40m-36 4h32" />
      </>;
    case 'mumbai': // Gateway of India
      return <>
        <Path d="M14 42V25h6v-6h24v6h6v17Z" fill={smallFill} />
        <Path d="M12 25c0-3 2.5-5 5-6 2.5 1 5 3 5 6ZM42 25c0-3 2.5-5 5-6 2.5 1 5 3 5 6Z" fill={paper} />
        <Path d="M25 42V32c0-3 3-6 7-8 4 2 7 5 7 8v10Z" fill={paper} />
        <Path d="M12 46c4 0 4-2 8-2s4 2 8 2 4-2 8-2 4 2 8 2 4-2 8-2" stroke={detail} />
      </>;
    case 'chennai': // Chennai Central
      return <>
        <Path d="M14 44V32l5-6 5 6h16l5-6 5 6v12Z" fill={paper} />
        <Path d="M26 44V24h12v20ZM24 24l8-10 8 10Z" fill={smallFill} />
        <Circle cx={32} cy={29} r={3} fill={paper} />
        <Path d="M32 36v7m-13-7v3m26-3v3m-32 6h38" />
      </>;
    case 'new-delhi': // India Gate
      return <>
        <Path d="M18 45V27h3v-8h22v8h3v18Z" fill={smallFill} />
        <Path d="M24 19v-4h16v4Z" fill={paper} />
        <Path d="M26 45V33a6 6 0 0 1 12 0v12Z" fill={paper} />
        <Path d="M20 24h24m-30 21h36m-33 4h30" />
      </>;
    case 'location':
      return <>
        <Path d="m15 28 11-5 12 4 11-4v21l-11 5-12-4-11 4Z" fill={paper} />
        <Path d="M26 27v18m12-9v13" />
        <Path d="M33 38c-2-3-9-9-9-15a9 9 0 0 1 18 0c0 6-6 12-9 15Z" fill={smallFill} />
        <Circle cx={33} cy={23} r={3} fill={paper} stroke={detail} />
      </>;
    case 'status':
      return <>
        <Rect x={17} y={17} width={30} height={28} rx={5} fill={paper} />
        <Path d="M17 30.5h30M24 24h4m-4 14h4m6-14h6" />
        <Circle cx={43} cy={41} r={8} fill={smallFill} />
        <Path d="m39.5 41 2.5 2.5 4.5-5" stroke={detail} />
      </>;
    case 'account-delete':
      return <>
        <Rect x={17} y={16} width={26} height={31} rx={4} fill={paper} />
        <Path d="M23 24h14m-14 6h10m-10 6h5" />
        <Circle cx={41} cy={40} r={9} fill={smallFill} />
        <Path d="M37.5 40h7" stroke={detail} />
      </>;
    case 'alert':
      return <>
        <Path d="M19 39c4-3 4-6 4-12a9 9 0 0 1 18 0c0 6 0 9 4 12v3H19Z" fill={paper} />
        <Path d="M28 46c1.5 4 6.5 4 8 0M32 17v-2" />
        <Circle cx={43} cy={23} r={5} fill={accent} />
      </>;
    case 'scan':
      return <>
        <Path d="M23 19h13l6 6v20H23Z" fill={paper} />
        <Path d="M35 19v7h7M28 37h8" />
        <Rect x={27} y={29} width={11} height={4} rx={2} fill={accent} stroke="none" />
        <Path d="M15 25v-7a3 3 0 0 1 3-3h7m14 0h7a3 3 0 0 1 3 3v7m0 14v7a3 3 0 0 1-3 3h-7m-14 0h-7a3 3 0 0 1-3-3v-7" stroke={detail} />
      </>;
    case 'receipt':
      return <>
        <Path d="M21 17h22v29l-4-3-4 3-3-3-4 3-3-3-4 3Z" fill={paper} />
        <Rect x={25} y={22} width={14} height={4} rx={2} fill={accent} stroke="none" />
        <Path d="M26 31h5m4 0h3m-12 6h5m4 0h3" />
      </>;
    case 'confirm':
      return <>
        <Rect x={18} y={15} width={27} height={34} rx={4} fill={paper} />
        <Path d="m22 26 2 2 4-4m-6 10 2 2 4-4m3-5h9m-9 8h7" />
        <Rect x={23} y={40} width={15} height={4} rx={2} fill={accent} stroke="none" />
      </>;
    case 'evidence':
      return <>
        <Path d="M17 16h19l5 5v24H17Z" fill={paper} />
        <Path d="M35 16v6h6m-19 4h12m-12 6h6m-6 6h7" />
        <Circle cx={38} cy={37} r={8} fill={smallFill} />
        <Path d="m44 43 5 5" />
        <Path d="M34 37h8" stroke={detail} />
      </>;
    case 'corrected':
      return <>
        <Rect x={16} y={17} width={29} height={29} rx={4} fill={paper} />
        <Path d="M22 25h16m-16 6h10m-10 6h7" />
        <Circle cx={42} cy={41} r={9} fill={smallFill} />
        <Path d="m37.5 41 3 3 6-6" stroke={detail} />
      </>;
    case 'balance':
      return <>
        <Path d="M32 17v28m-10 2h20m-24-23h28" />
        <Path d="m21 24-7 13h14Zm22 0-7 13h14Z" fill={smallFill} />
        <Path d="M15 37h12m10 0h12" stroke={detail} />
        <Circle cx={32} cy={23} r={3} fill={paper} />
      </>;
    case 'history':
      return <>
        <Circle cx={33} cy={33} r={13} fill={paper} />
        <Path d="M33 25v8l6 3" />
        <Path d="M15 29c2-9 9-15 19-15m-19 7v8h8" stroke={detail} />
      </>;
    case 'settings':
      return <>
        <Path d="M16 22h32M16 32h32M16 42h32" />
        <Rect x={21} y={18} width={8} height={8} rx={2} fill={smallFill} />
        <Rect x={34} y={28} width={8} height={8} rx={2} fill={paper} />
        <Rect x={24} y={38} width={8} height={8} rx={2} fill={paper} />
      </>;
    case 'cases':
      return <>
        <Path d="M15 25v-5a3 3 0 0 1 3-3h9l4 4h14a4 4 0 0 1 4 4v3H15Z" fill={smallFill} />
        <Path d="M15 28h34v14a4 4 0 0 1-4 4H19a4 4 0 0 1-4-4Z" fill={paper} />
        <Path d="M22 36h16" stroke={detail} />
      </>;
    case 'letter':
      return <>
        <Rect x={14} y={23} width={36} height={23} rx={3} fill={paper} />
        <Path d="m15 26 14 10a5 5 0 0 0 6 0l14-10M16 44l10-8m22 8-10-8" />
        <Rect x={35} y={15} width={13} height={9} rx={2} fill={smallFill} />
        <Path d="M39 19.5h5" stroke={detail} />
      </>;
    case 'identity':
      return <>
        <Rect x={14} y={20} width={36} height={25} rx={4} fill={paper} />
        <Circle cx={24} cy={29} r={3.5} fill={smallFill} />
        <Path d="M18.5 39a5.5 5.5 0 0 1 11 0m5-11h10m-10 6h7" />
        <Path d="M35 34h6" stroke={detail} />
      </>;
    case 'signin':
      return <>
        <Path d="M23 27v-4a9 9 0 0 1 18 0v4" />
        <Rect x={17} y={26} width={30} height={21} rx={5} fill={paper} />
        <Circle cx={32} cy={35} r={2.5} fill={smallFill} />
        <Path d="M32 38v3m20-15h-3" stroke={detail} />
      </>;
    case 'packet':
      return <>
        <Path d="M21 15h23a3 3 0 0 1 3 3v23H21Z" fill={paper} />
        <Rect x={16} y={20} width={26} height={28} rx={3} fill={paper} />
        <Path d="M21 28h15m-15 12h8" />
        <Rect x={21} y={32} width={15} height={4} rx={1} fill={accent} stroke="none" />
        <Path d="M38 39l6-3 6 3v4a9 9 0 0 1-6 8 9 9 0 0 1-6-8Z" fill={smallFill} />
        <Path d="m41.5 43 2 2 3.5-4" stroke={detail} />
      </>;
    case 'welcome':
      return <>
        <Path d="M18 18h22l5 5v23H18Z" fill={paper} />
        <Path d="M39 18v6h6m-21 5h11m-11 6h8" />
        <Path d="M44 30c0 6 3 9 9 9-6 0-9 3-9 9 0-6-3-9-9-9 6 0 9-3 9-9Z" fill={smallFill} stroke={detail} />
      </>;
  }
}

export function Illustration({ name, size = 52 }: { name: IllustrationName; size?: number }) {
  const { color, dark } = useFairBillTheme();
  const accent = color[accentByName[name]];
  const detail = dark ? accent : color.accentInk;
  return <View style={styles.art} accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none">
    <Svg viewBox="0 0 64 64" width={size} height={size} fill="none" stroke={color.ink}
      strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" accessible={false}>
      <Rect x={9} y={10} width={49} height={49} rx={13} fill={color.stamp} stroke="none" />
      <Rect x={7} y={7} width={49} height={49} rx={13} fill={dark ? color.surfaceContainer : color.card}
        stroke={color.outline} strokeWidth={1.5} />
      <Artwork name={name} paper={color.card} accent={accent} detail={detail} dark={dark} />
    </Svg>
  </View>;
}

const styles = StyleSheet.create({ art: { flexShrink: 0 } });
