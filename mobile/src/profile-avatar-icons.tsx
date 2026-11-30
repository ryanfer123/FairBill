import { useSyncExternalStore } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { accountUser, listenAccount, readProfileIcon, type ProfileIcon } from './cloud-auth';
import { AppIcon } from './icons';
import { radius, useFairBillTheme } from './theme';
import { font } from './typography';

export const profileIconLabels = {
  default: 'Default',
  ari: 'Ari',
  mira: 'Mira',
  noor: 'Noor',
  sam: 'Sam',
  tara: 'Tara',
} satisfies Record<ProfileIcon, string>;

type Persona = Exclude<ProfileIcon, 'default'>;
const portraits = {
  ari: { backdrop: 'action', skin: '#B77550', cheeks: '#C78668', hair: '#362625', shirt: '#53936F' },
  mira: { backdrop: 'mint', skin: '#E9AD77', cheeks: '#D8866B', hair: '#3E3130', shirt: '#518B9B' },
  noor: { backdrop: 'lavender', skin: '#B87A67', cheeks: '#CD887B', hair: '#7D69AF', shirt: '#4F8C85' },
  sam: { backdrop: 'blue', skin: '#F1C2A0', cheeks: '#E69F92', hair: '#899DAA', shirt: '#646EAD' },
  tara: { backdrop: 'action', skin: '#D69466', cheeks: '#CE7968', hair: '#743F35', shirt: '#AA575A' },
} as const;

function Portrait({ persona, dark }: { persona: Persona; dark: boolean }) {
  const { skin, hair, cheeks, shirt } = portraits[persona];
  const hairOutline = dark ? '#999494' : '#514747';
  const faceInk = '#3A2C29';
  return <>
    {persona === 'mira' && <Path d="M9 37c3.2-4.1 1.2-10.4 1.5-16.9C10.9 12.3 16.4 7.3 24 7.3c8.9 0 14.3 5.6 14.3 15.1 0 6.1.1 11 2.7 14.4-5.5 5.2-28.4 5.4-32 .2Z"
      fill={hair} stroke={hairOutline} strokeWidth={0.65} />}
    {persona === 'noor' && <Path d="M8 31.8c0-5.1 2.1-8.7 2.5-13.1C11.1 12.3 15.7 6 24 6c8.9 0 13.2 7.2 13.6 14.5.2 4.8 3.2 9.1 3.2 15.1 0 5.2-4.2 7.1-8.9 7.1H15.7C8.7 42.7 8 36.6 8 31.8Z"
      fill={hair} stroke={hairOutline} strokeWidth={0.65} />}
    {persona === 'tara' && <Path d="M24.1 10.4c-.7-5 2.9-7 6.2-6.6 3.9.4 5.3 3.4 4 6.6-2.3 2.3-6.8 3.4-10.2 0Z"
      fill={hair} stroke={hairOutline} strokeWidth={0.65} />}
    <Path d="M8.5 43.3c1.7-4.7 7.3-7.5 12.2-7.5h6.6c5 0 10.5 2.8 12.2 7.5v2.5h-31Z" fill={shirt} />
    {persona !== 'noor' && <Path d="M20.4 33.2h7.2v4.5c0 2.5-2 3.6-3.6 3.6s-3.6-1.1-3.6-3.6Z" fill={skin} />}
    {(persona === 'ari' || persona === 'sam' || persona === 'tara') &&
      <Path d="M14.2 23.1c-2.6-1.5-4.2.2-4.2 2.3 0 2.4 1.7 4.1 4.3 4.4m19.4-6.7c2.6-1.5 4.3.2 4.3 2.3 0 2.4-1.7 4.1-4.3 4.4Z" fill={skin} />}
    <Path d="M12.7 22.1c0-6.6 4.6-11.3 11.2-11.3 6.7 0 11.4 4.7 11.4 11.3v4.5c0 6.8-4.8 11.4-11.4 11.4S12.7 33.4 12.7 26.6Z" fill={skin} />
    <G stroke={hairOutline} strokeWidth={0.65} strokeLinejoin="round">
      {persona === 'ari' && <Path d="M12 23Q9 21 11 17c-1.2-2.2.2-4.7 2.3-5.3.8-2.8 3.4-4 5.8-3.2 1.3-2.4 4.4-2.9 6.3-1.2 2.2-1.7 5.4-.9 6.3 1.4 2.6-.3 4.6 1.6 4.6 3.9 2.4 1.3 3 4.3 1 6.3.4 2.1-.4 3.5-2 4.1l-.8-4.6c-2.7.4-5.2-.9-6.1-3.1-1.8 2.1-5.3 2.6-7.4.5-1.1 2.3-3.9 3.4-6.1 2.8l-1.1 4.6Z" fill={hair} />}
      {persona === 'mira' && <Path d="M12.2 24.6c-1.5-6.8.9-14.6 8.1-16.4 7.7-2 15.2 1.8 15.7 9.3l-.2 6.1-2.4-3.2c-3.9-.6-7.8-3.7-9.3-7-2.2 3.1-6.1 5.1-9.3 6.2Z" fill={hair} />}
      {persona === 'noor' && <Path d="M12.2 19.7c1-6.5 5.5-10.9 11.8-10.9 7 0 11.8 5.3 12.3 11.5-4.4-.8-8-3.1-10.3-6.6-2.5 3.8-8 5.5-13.8 6Z" fill={hair} />}
      {persona === 'sam' && <Path d="M12.2 22.3c-2.1-1.4-2.8-5.9-.2-8.3-.3-3.3 3.6-5.1 7.3-5 2.3-2.3 7-2.6 10.4-.7 4.6-.5 8.8 1.8 8.5 5.9 1.4 2.3 0 6.1-2.7 7.9l-1.3-5.5c-3.9.7-7.3-1.4-8.6-3.7-2.5 2.9-6.6 4.1-11.4 3.6Z" fill={hair} />}
      {persona === 'tara' && <Path d="M12.1 23.2c-3.3-7.4 1.9-13.7 7.5-15.2 6.1-1.7 13.8.5 15.8 6.8 1.1 3.2.7 6.2.1 8.3l-2.4-4.4c-4.7-.4-8.4-2.5-10.4-5.1-1.7 4-4.1 5.9-8.4 6.7Z" fill={hair} />}
    </G>
    {persona === 'sam' && <Path d="M15 24.4c1.6-1.9 5.3-1.9 6.9 0v2c0 1.8-1.4 3.1-3.4 3.1S15 28.2 15 26.4Zm11 0c1.7-1.9 5.4-1.9 7 0v2c0 1.8-1.4 3.1-3.5 3.1S26 28.2 26 26.4Zm-4.1.6c1.1-.9 3-.9 4.1 0" fill="none" stroke="#46506F" strokeWidth={1.35} />}
    <Circle cx={18.8} cy={25.5} r={1.07} fill={faceInk} />
    <Circle cx={29.2} cy={25.5} r={1.07} fill={faceInk} />
    <Ellipse cx={16.8} cy={30.4} rx={1.8} ry={1.05} fill={cheeks} />
    <Ellipse cx={31.2} cy={30.4} rx={1.8} ry={1.05} fill={cheeks} />
    <Path d="M21.6 31.7c1.2 1.6 3.7 1.6 4.8 0" fill="none" stroke={faceInk} strokeWidth={1.2} strokeLinecap="round" />
    {persona === 'noor' && <>
      <Path d="M36.7 24.2c2.2 5.9.6 11.7-2.3 15.5-2.1 2.7-5.3 3.9-7.1 4.3l-3.1-3.7 6.2-5.4c3.4-3 5.1-6.2 6.3-10.7Z" fill={hair} />
      <Path d="M10.9 24.9c-1.3 6.7.2 13.5 7.8 18.5l3.6-3.4c-4.8-3.4-7.7-8.7-9.2-15.5Z" fill={hair} />
    </>}
    {persona === 'ari' && <Path d="M17.5 37.8c1.5 3.1 4 4.1 6.5 4.1 2.4 0 5-1 6.5-4.1" fill="none" stroke="#DCEBD8" strokeWidth={1.25} strokeLinecap="round" />}
    {persona === 'tara' && <Circle cx={34.8} cy={32.4} r={1.15} fill="#FFD372" />}
  </>;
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
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
    <Svg width={size} height={size} viewBox="0 0 48 48" accessible={false}>
      <Rect x={1} y={1} width={46} height={46} rx={11}
        fill={dark ? color.primaryContainer : color[portraits[icon].backdrop]}
        stroke={dark ? color.outline : color.accentInk} strokeWidth={1.25} />
      <Portrait persona={icon} dark={dark} />
    </Svg>
  </View>;
}

export function AccountProfileAvatar({ size }: { size: number }) {
  const user = useSyncExternalStore(listenAccount, accountUser, accountUser);
  return <ProfileAvatar icon={readProfileIcon(user?.user_metadata?.profile_icon)} size={size} plainDefault />;
}
