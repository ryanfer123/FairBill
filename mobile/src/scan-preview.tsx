import { useFairBillTheme, themedStyles } from './theme';
import { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import type { PickedDocument } from './document-picker';
import { ReviewArt } from './review-art';
import { surfaceReveal } from './motion';
import { ActionBar, Button, Card, LoadingState, Message } from './ui';

export type ScanStage = 'preparing' | 'reading' | 'processing';

const copy = {
  preparing: { title: 'Preparing the file', detail: undefined },
  reading: { title: 'Reading the photo on this phone', detail: 'Looking for the itemised lines.' },
  processing: { title: 'Finding document lines', detail: 'You’ll compare the extracted lines with your document next.' },
  discarding: { title: 'Discarding the import', detail: undefined },
};

export type ImportRecovery = {
  message: string;
  onRetry: () => void;
  onReplace: () => void;
  replaceLabel: string;
  onPaste: () => void;
};

function recoveryTitle(message: string) {
  if (/already in the case/i.test(message)) return 'Document already added';
  if (/could not reach|connection|offline/i.test(message)) return 'Connection interrupted';
  if (/no readable|unreadable|invalid (?:image|pdf)|could not decode/i.test(message)) return 'The file couldn’t be read';
  return 'The import couldn’t finish';
}

function ViewfinderCorners() {
  const { color } = useFairBillTheme();
  return <Svg viewBox="0 0 256 256" width="100%" height="100%" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
    <Path d="M14 39V22Q14 14 22 14H39M217 14H234Q242 14 242 22V39M242 217V234Q242 242 234 242H217M39 242H22Q14 242 14 234V217"
      fill="none" stroke={color.scanCorners} strokeWidth={2} strokeLinecap="round" />
  </Svg>;
}

export function ScanPreview({ asset, stage, discarding, onDiscard, recovery }:
  { asset: PickedDocument; stage: ScanStage; discarding: boolean; onDiscard: () => void; recovery?: ImportRecovery }) {
  const { color, ui } = useFairBillTheme();
  const styles = useStyles();
  const [failedPreview, setFailedPreview] = useState(false);
  const status = discarding ? 'discarding' : stage;
  const { title, detail } = copy[status];
  const showPhoto = asset.type.startsWith('image/') && !failedPreview;
  const pdf = asset.type === 'application/pdf';
  const duplicate = !!recovery && /already in the case/i.test(recovery.message);
  return <View style={ui.grow}>
    <ScrollView contentContainerStyle={[ui.content, styles.content]}>
      <Card tone="tonal">
        {recovery
          ? <Text accessibilityRole="header" style={ui.heading}>{recoveryTitle(recovery.message)}</Text>
          : <LoadingState label={title} detail={detail} icon={status === 'discarding' ? 'trash-2' : 'file-text'} />}
      </Card>
      {showPhoto ? <Animated.View entering={surfaceReveal} style={styles.frame} accessibilityLabel="Selected bill image" accessible>
        <Image source={{ uri: asset.uri }} resizeMode="contain" style={styles.photo} onError={() => setFailedPreview(true)} />
        <View pointerEvents="none" style={StyleSheet.absoluteFill}><ViewfinderCorners /></View>
      </Animated.View> : <View style={styles.file}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <ReviewArt name="bill" size={44} />
        </View>
        <View style={ui.grow}>
          <Text style={ui.label} numberOfLines={2} ellipsizeMode="middle">{asset.name}</Text>
          <Text style={[ui.small, { color: color.muted }]}>{pdf ? 'PDF document' : 'Selected file'}</Text>
        </View>
      </View>}
      {recovery && <>
        <Message text={recovery.message} />
        {!duplicate && <>
          <Button label={recovery.replaceLabel} tone="light" onPress={recovery.onReplace} />
          <Button label="Type it manually" tone="ghost" onPress={recovery.onPaste} />
        </>}
      </>}
    </ScrollView>
    <ActionBar>{recovery
      ? <Button label={duplicate ? recovery.replaceLabel : 'Retry this file'} icon={duplicate ? 'upload' : 'refresh-cw'}
        onPress={duplicate ? recovery.onReplace : recovery.onRetry} />
      : <Button label="Discard import" icon="x" tone="ghost" disabled={discarding} onPress={onDiscard} />}</ActionBar>
  </View>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  content: { maxWidth: 500, paddingTop: 24 },
  file: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14,
    backgroundColor: color.card, borderWidth: 1, borderColor: color.line, borderRadius: 12 },
  frame: { aspectRatio: 1.24, maxHeight: 260, backgroundColor: color.scanFrame, borderRadius: 12,
    borderWidth: 1, borderColor: color.outline,
    overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  photo: { width: '91%', height: '91%' },
}));
