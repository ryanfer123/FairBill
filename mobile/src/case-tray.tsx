import Svg, { G, Path, Rect } from 'react-native-svg';
import { useFairBillTheme } from './theme';

export function CaseTray() {
  const { color, dark } = useFairBillTheme();
  return <Svg width="100%" height={150} viewBox="0 0 280 150" accessible={false} importantForAccessibility="no">
    <Path d="M79 72a10 10 0 0 1 10-10h111a10 10 0 0 1 10 10v43a10 10 0 0 1-10 10H89a10 10 0 0 1-10-10Z" fill={color.stamp} />
    <G strokeLinejoin="round" strokeLinecap="round" stroke={color.ink} strokeWidth={2}>
      <Path d="M75 111V57a10 10 0 0 1 10-10h30l10 10h68a10 10 0 0 1 10 10v44Z"
        fill={dark ? color.surfaceContainer : color.secondaryContainer} />
      <Path d="m99 72-6-39 41-6 7 7 5 39Z" fill={color.card} />
      <Path d="m116 76 2-56 44 2 11 12-2 45Z" fill={color.card} />
      <Path d="m161 23-.5 12 12 .5m-44 8 17 .5m-17 8 30 1m-30 8 22 .7" fill="none" />
      <Path d="M75 71h48l8 9h21l8-9h43v39a10 10 0 0 1-10 10H85a10 10 0 0 1-10-10Z"
        fill={dark ? color.surfaceContainer : color.secondaryContainer} />
      <Rect x={120} y={94} width={39} height={11} rx={3} fill={dark ? color.card : color.action} />
      <Path d="M131 99.5h16" stroke={dark ? color.action : color.accentInk} />
    </G>
  </Svg>;
}
