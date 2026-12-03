import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOut, ReduceMotion } from 'react-native-reanimated';
import { AppIcon } from './icons';
import { evidenceReveal } from './motion';
import { radius, themedStyles, useFairBillTheme } from './theme';

const confirmationTime = 5_000;
const fadeOut = FadeOut.duration(140).reduceMotion(ReduceMotion.System);
type Notice = { text: string };

export function useSuccessPopup() {
  const [notice, setNotice] = useState<Notice>();
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(undefined), confirmationTime);
    return () => clearTimeout(timeout);
  }, [notice]);
  return {
    notice,
    show: useCallback((text: string) => setNotice({ text }), []),
    clear: () => setNotice(undefined),
  };
}

export function SuccessPopup({ notice, topInset = 0 }: { notice?: Notice; topInset?: number }) {
  const { color, ui } = useFairBillTheme();
  const styles = useStyles();
  if (!notice) return null;

  return <View pointerEvents="none" style={[styles.anchor, { top: topInset + 10 }]}>
    <Animated.View entering={evidenceReveal} exiting={fadeOut} style={styles.popup}>
      <View style={styles.mark} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <AppIcon name="check" size={17} color={color.accentInk} />
      </View>
      <Text accessibilityLiveRegion="polite" style={[ui.label, ui.grow]}>{notice.text}</Text>
    </Animated.View>
  </View>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  anchor: { position: 'absolute', zIndex: 10, left: 16, right: 16, alignItems: 'center' },
  popup: { flexDirection: 'row', alignItems: 'center', minHeight: 50, gap: 10,
    paddingHorizontal: 12, paddingVertical: 8, maxWidth: 440, alignSelf: 'stretch',
    backgroundColor: color.card, borderColor: color.outline, borderWidth: 1.5,
    borderRadius: radius.card, borderCurve: 'continuous', boxShadow: `2px 3px 0px ${color.stamp}` },
  mark: { width: 29, height: 29, borderRadius: radius.control, backgroundColor: color.mint,
    justifyContent: 'center', alignItems: 'center' },
}));
