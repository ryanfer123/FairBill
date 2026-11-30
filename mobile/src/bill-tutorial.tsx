import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { themedStyles, useFairBillTheme } from './theme';
import { ActionBar, Button, Card, CurrencyText, Sheet, SectionHeader } from './ui';

const tutorialSteps = [
  {
    title: 'Start with the itemised bill',
    detail: 'This practice stays on your device. Add the fictional bill to see the charges FairBill would ask you to confirm.',
    action: 'Add practice bill',
  },
  {
    title: 'Check what FairBill read',
    detail: 'Compare the amounts with the source. Both lab entries show ₹900. Confirm them so the review can start.',
    action: 'Confirm practice charges',
  },
  {
    title: 'Check the supporting evidence',
    detail: 'FairBill has two questions. Add the second lab order to see what changes.',
    action: 'Add the second lab order',
  },
  {
    title: 'See why the plan changed',
    detail: 'The new order explains one question. The next step is to ask billing about the remaining quantity difference.',
    action: 'Finish practice',
  },
] as const;

export function BillTutorialArt({ stage = 0, height = 132 }: { stage?: number; height?: number }) {
  const { color, dark } = useFairBillTheme();
  return <View accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none">
    <Svg width="100%" height={height} viewBox="0 0 272 132" fill="none" stroke={color.ink}
      strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" accessible={false}>
      <Path d="M39 108h195M57 104v-7m19-71v-8m-4 4h8m125 65h10m-5-5v10" opacity={0.48} />
      <Rect x={82} y={23} width={87} height={88} rx={9} fill={color.stamp} stroke="none" />
      <Rect x={78} y={19} width={87} height={88} rx={9} fill={color.card} />
      <Rect x={87} y={29} width={38} height={13} rx={3} fill={dark ? color.surfaceContainer : color.blue} />
      <Path d="M92 35h21m-22 21h32m-32 15h27m-27 15h27m16-30h11m-11 15h11m-11 15h11" />
      {stage < 2 ? <>
        <Circle cx={164} cy={77} r={24} fill={dark ? color.surfaceContainer : color.mint} />
        <Path d="m181 96 15 15" strokeWidth={7} stroke={color.ink} />
        <Path d={stage === 1 ? 'm152 77 8 8 15-16' : 'M154 77h20m-10-10v20'}
          stroke={dark ? color.mint : color.accentInk} strokeWidth={4} />
      </> : <>
        <Rect x={143} y={52} width={63} height={53} rx={7} fill={dark ? color.surfaceContainer : color.lavender} />
        <Path d="M153 65h36m-36 12h18m-19 11h13" />
        <Circle cx={196} cy={91} r={15} fill={color.mint} />
        <Path d="m189 91 5 5 8-9" stroke={color.accentInk} />
      </>}
    </Svg>
  </View>;
}

export function BillTutorial({ onClose }: { onClose: () => void }) {
  const { ui, color } = useFairBillTheme();
  const styles = useStyles();
  const [step, setStep] = useState(0);
  const scroller = useRef<ScrollView>(null);
  const data = tutorialSteps[step] ?? tutorialSteps[0];
  function advance() {
    if (step === tutorialSteps.length - 1) {
      onClose();
      return;
    }
    setStep(step + 1);
    scroller.current?.scrollTo({ y: 0, animated: false });
  }
  return <Sheet title="Try a bill review" onClose={onClose}>
    <ScrollView ref={scroller} contentContainerStyle={ui.content}>
      <View style={styles.plate}><BillTutorialArt stage={step} /></View>
      <View accessibilityLiveRegion="polite" style={ui.stack}>
        <Text style={ui.small}>{`Step ${step + 1} of ${tutorialSteps.length} · Fictional bill`}</Text>
        <SectionHeader>{data.title}</SectionHeader>
        <CurrencyText style={ui.body}>{data.detail}</CurrencyText>
      </View>
      {step < 2 ? <Card>
        <SectionHeader>{step === 0 ? 'Itemised bill' : 'Confirm two lab entries'}</SectionHeader>
        {['Lab panel · line 4', 'Lab panel · line 5'].map((label) => <View key={label} style={styles.row}>
          <Text style={[ui.body, styles.rowLabel]}>{label}</Text>
          <CurrencyText style={ui.label}>₹900</CurrencyText>
        </View>)}
      </Card> : <Card>
        <SectionHeader>Questions for billing</SectionHeader>
        <Text style={[ui.label, { color: color.primary }]}>{step === 2 ? 'Repeated lab charge · Check supporting order' : 'Repeated lab charge · Withdrawn'}</Text>
        <Text style={ui.body}>{step === 2 ? 'Two charges look alike. A second order could explain why.' : 'A second lab order explains the second charge.'}</Text>
        <Text style={ui.label}>Billed quantity · Still open</Text>
        <Text style={ui.body}>The documented units still differ from the bill.</Text>
      </Card>}
    </ScrollView>
    <ActionBar><Button label={data.action} icon={step === 3 ? 'check' : 'arrow-right'} onPress={advance} /></ActionBar>
  </Sheet>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  plate: { borderRadius: 12, backgroundColor: color.surfaceContainer, paddingHorizontal: 16, borderWidth: 1, borderColor: color.line },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', alignItems: 'center' },
  rowLabel: { flexShrink: 1 },
}));
