import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

export function useDraftReveal(text: string | undefined, animate: boolean) {
  const reduced = useReducedMotion();
  const [screenReader, setScreenReader] = useState(true);
  const [finished, setFinished] = useState(!animate);
  const [visibleEnd, setVisibleEnd] = useState(0);

  useEffect(() => {
    if (!animate) return;
    let active = true;
    const reader = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReader);
    void AccessibilityInfo.isScreenReaderEnabled().then(value => {
      if (active) setScreenReader(value);
    }).catch(() => undefined);
    return () => { active = false; reader.remove(); };
  }, [animate]);

  useEffect(() => {
    if (!text || finished) return;
    if (reduced || screenReader) { setFinished(true); return; }

    // Reveal complete words from the returned draft. The approved text is always the original.
    const ends = Array.from(text.matchAll(/\S+\s*/g), match => match.index + match[0].length);
    if (ends.length < 4) { setFinished(true); return; }
    const wordsPerStep = Math.ceil(ends.length / 17);
    let words = wordsPerStep;
    setVisibleEnd(ends[words - 1] ?? text.length);
    const timer = setInterval(() => {
      words += wordsPerStep;
      if (words >= ends.length) {
        clearInterval(timer);
        setFinished(true);
      } else {
        setVisibleEnd(ends[words - 1] ?? text.length);
      }
    }, 40);
    return () => clearInterval(timer);
  }, [finished, reduced, screenReader, text]);

  const revealing = !!text && !finished && !reduced && !screenReader;
  return { revealing, text: revealing ? text.slice(0, visibleEnd) : text, showFull: () => setFinished(true) };
}
