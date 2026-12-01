import { useFairBillTheme, themedStyles } from './theme';
import { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import type { PhotoReadStage, PickedDocument } from './document-picker';
import { AppIcon } from './icons';
import { Illustration } from './illustrations';
import { quickReveal, surfaceReveal } from './motion';
import { ActionBar, Badge, Button, Card, LoadingState, Message, SectionHeader } from './ui';

export type ScanStage = 'preparing' | PhotoReadStage | 'processing';

const copy = {
  preparing: { title: 'Preparing the document', detail: 'Getting the selected file ready.' },
  reading: { title: 'Reading the photo on your phone', detail: 'Looking for item names, quantities and amounts.' },
  'choosing-reader': { title: 'Choosing how to read the photo', detail: 'Comparing straightening and a closer table read on this phone.' },
  checking: { title: 'Taking a closer look', detail: 'FairBill is re-reading the table on your phone to check for missing charges.' },
  processing: { title: 'Finding document lines', detail: 'Organising the charges so you can compare them with the original.' },
  discarding: { title: 'Discarding the import', detail: 'Closing this import safely.' },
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
  const { height } = useWindowDimensions();
  const [failedPreview, setFailedPreview] = useState('');
  const status = discarding ? 'discarding' : stage;
  const { title, detail } = copy[status];
  const image = asset.type.startsWith('image/');
  const showPhoto = image && failedPreview !== asset.uri;
  const pdf = asset.type === 'application/pdf';
  const duplicate = !!recovery && /already in the case/i.test(recovery.message);
  const previewHeight = Math.min(360, Math.max(185, height * 0.38));
  return <View style={ui.grow}>
    <ScrollView contentContainerStyle={[ui.content, styles.content]}>
      <Card tone="tonal">
        <View style={ui.between}>
          <View style={[ui.grow, ui.stack]}>
            <Badge tone={recovery ? 'amber' : 'neutral'}>{pdf ? 'PDF' : image ? 'Photo' : 'Document'}</Badge>
            <SectionHeader>{recovery ? recoveryTitle(recovery.message) : 'Read your bill'}</SectionHeader>
          </View>
          <Illustration name={recovery ? 'receipt' : 'scan'} size={58} />
        </View>
        {!recovery && <LoadingState label={title} detail={detail} animateLabel
          icon={status === 'discarding' ? 'trash-2' : status === 'processing' ? 'file-text' : 'search'} />}
        {showPhoto && <Animated.View key={asset.uri} entering={surfaceReveal} style={[styles.frame, { height: previewHeight }]}
          accessibilityLabel="Preview of the selected bill" accessible>
          <Image source={{ uri: asset.uri }} resizeMode="contain" style={styles.photo} onError={() => setFailedPreview(asset.uri)} />
          <View pointerEvents="none" style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants"><ViewfinderCorners /></View>
        </Animated.View>}
        <View style={styles.file}>
          <AppIcon name={image ? 'image' : 'file-text'} size={19} color={color.primary} />
          <Text style={[ui.small, ui.grow]} numberOfLines={2} ellipsizeMode="middle">{asset.name}</Text>
        </View>
        {image && <Text style={ui.small}>FairBill may resize large photos for upload. The full page stays in view.</Text>}
        {recovery && <Animated.View entering={quickReveal}><Message text={recovery.message} /></Animated.View>}
      </Card>
      {recovery && !duplicate && <>
        <Button label={recovery.replaceLabel} tone="light" onPress={recovery.onReplace} />
        <Button label="Type it manually" icon="edit-2" tone="light" onPress={recovery.onPaste} />
      </>}
    </ScrollView>
    <ActionBar>{recovery
      ? <Button label={duplicate ? recovery.replaceLabel : 'Retry this file'} icon={duplicate ? 'upload' : 'refresh-cw'}
        onPress={duplicate ? recovery.onReplace : recovery.onRetry} />
      : <Button label="Discard import" icon="x" tone="light" disabled={discarding} onPress={onDiscard} />}</ActionBar>
  </View>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  content: { maxWidth: 540 },
  file: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  frame: { backgroundColor: color.scanFrame, borderRadius: 10,
    borderWidth: 1, borderColor: color.outline,
    overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  photo: { width: '91%', height: '91%' },
}));
