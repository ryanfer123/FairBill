import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';
import { useFairBillTheme } from './theme';

export function PaperGrain() {
  const { color, dark } = useFairBillTheme();
  if (dark) return null;
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
    <Svg width="100%" height="100%">
      <Defs>
        <Pattern id="paper-grain" width={17} height={17} patternUnits="userSpaceOnUse">
          <Circle cx={8.5} cy={8.5} r={0.65} fill={color.ink} opacity={0.16} />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#paper-grain)" />
    </Svg>
  </View>;
}
