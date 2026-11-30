import { useSyncExternalStore } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { accountUser, listenAccount, readProfileIcon, type ProfileIcon } from './cloud-auth';
import { AppIcon } from './icons';
import { radius, useFairBillTheme } from './theme';
import { font } from './typography';

export const profileIconLabels = {
  default: 'Default',
  sunrise: 'Sunrise',
  sprout: 'Sprout',
  moon: 'Moon',
  mountain: 'Peak',
  kite: 'Kite',
} satisfies Record<ProfileIcon, string>;

const accents = {
  sunrise: 'action',
  sprout: 'mint',
  moon: 'lavender',
  mountain: 'blue',
  kite: 'action',
} as const;

function Motif({ icon, accent, dark }: { icon: Exclude<ProfileIcon, 'default'>; accent: string; dark: boolean }) {
  switch (icon) {
    case 'sunrise': return <>
      <Path d="M8.5 21a7.5 7.5 0 1 1 15 0Z" fill={dark ? 'none' : '#FFFAED'} />
      <Path d="M4.5 21h23M10 25h12M16 7V4m-9.2 8.8L4.7 10.7m20.5 2.1 2.1-2.1" />
    </>;
    case 'sprout': return <>
      <Path d="M15.6 24c.4-5.9.8-10.4 5.2-13.1M16 19.2c.2-7.4-3.6-10.5-10.2-10.1.2 6.2 3.5 9.9 10.2 10.1Zm.3-3.1c6.8.4 10.1-3.2 10.1-9.7-6.1.1-9.8 2.9-10.1 9.7Z" />
      <Path d="M8.8 25.5c3.8-2.3 10.6-2.3 14.4 0" />
    </>;
    case 'moon': return <>
      <Path d="M20.6 18.8a8.8 8.8 0 0 1-8-12.5A10 10 0 1 0 25 17.6a8.7 8.7 0 0 1-4.4 1.2Z"
        fill={dark ? 'none' : '#FAF5FF'} />
      <Path d="M22.4 5.8v6.8m-3.4-3.4h6.8" />
      <Circle cx={26} cy={13.9} r={0.9} fill={accent} stroke="none" />
    </>;
    case 'mountain': return <>
      <Path d="m4.8 24.2 9.9-16.6 9.9 16.6H4.8Zm15.6-8.4 2.8-4.6 4.8 8.2" fill={dark ? 'none' : '#F2FCFE'} />
      <Path d="m11.9 12.8 2.8 3 2.8-3M25.4 6.1h2.3m-1.2-1.2v2.4" />
    </>;
    case 'kite': return <>
      <Path d="m21.1 5.8 5.4 9.7-9.7 5.3-5.4-9.6 9.7-5.4Z" fill={dark ? 'none' : '#FFFAED'} />
      <Path d="m21.1 5.8-4.3 15m-5.4-9.6 15.1 4.3m-9.7 5.3c-2.3 6.8-7.9-1-10.4 4.8m6-2.5-1.3-2.4m-3.5 3.1-1.7-1.4" />
    </>;
  }
}

export function ProfileAvatar({ icon, size, initial, plainDefault = false }:
  { icon: ProfileIcon; size: number; initial?: string; plainDefault?: boolean }) {
  const { color, dark } = useFairBillTheme();
  if (icon === 'default') {
    if (plainDefault) return <AppIcon name="user" color={color.ink} size={size - 2} />;
    return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{
      width: size, height: size, borderRadius: Math.min(radius.card, size / 4), backgroundColor: color.primaryContainer,
      alignItems: 'center', justifyContent: 'center', flexShrink: 0,
    }}>
      {initial ? <Text maxFontSizeMultiplier={1.35}
        style={{ color: color.onPrimaryContainer, fontFamily: font.semibold, fontSize: size * 0.48 }}>{initial}</Text>
        : <AppIcon name="user" color={color.onPrimaryContainer} size={size / 2} />}
    </View>;
  }
  const accent = color[accents[icon]];
  const foreground = dark ? accent : color.accentInk;
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
    <Svg width={size} height={size} viewBox="0 0 40 40" accessible={false}>
      <Rect x={1} y={1} width={38} height={38} rx={size >= 40 ? 9 : 10}
        fill={dark ? color.primaryContainer : accent} stroke={dark ? color.outline : color.accentInk} strokeWidth={1.25} />
      <G transform="translate(4 4)" fill="none" stroke={foreground} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
        <Motif icon={icon} accent={dark ? accent : color.accentInk} dark={dark} />
      </G>
    </Svg>
  </View>;
}

export function AccountProfileAvatar({ size }: { size: number }) {
  const user = useSyncExternalStore(listenAccount, accountUser, accountUser);
  return <ProfileAvatar icon={readProfileIcon(user?.user_metadata?.profile_icon)} size={size} plainDefault />;
}
