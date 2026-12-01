import { useEffect, useState } from 'react';
import Animated from 'react-native-reanimated';
import { quickReveal } from './motion';
import { LoadingState } from './ui';

export function ModelActivity({ label }: { label: string }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 200);
    return () => clearTimeout(timer);
  }, []);
  return visible ? <Animated.View entering={quickReveal}><LoadingState label={label} icon="layers" /></Animated.View> : null;
}
