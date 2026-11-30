import { requireNativeView } from 'expo';
import { Text, View, type ViewProps } from 'react-native';
import { useAndroidViews } from './native-art';
import { useFairBillTheme } from './theme';
import { Card, LoadingState } from './ui';

type PanelCopy = { stage?: string; title: string; detail?: string; metadata?: string; busy?: boolean };
type NativePanelContent = PanelCopy & {
  dark: boolean; ink: string; muted: string; accent: string; surface: string; outline: string;
};

const AndroidPanel = useAndroidViews
  ? requireNativeView<ViewProps & { content: NativePanelContent }>('FairBillPanel')
  : null;

export function NativePanel(copy: PanelCopy) {
  const { color, dark, ui } = useFairBillTheme();

  if (AndroidPanel) return <AndroidPanel style={{ minHeight: copy.stage || copy.detail || copy.busy ? 104 : 76 }} content={{
    ...copy, dark, ink: color.ink, muted: color.muted, accent: color.primary, surface: color.card, outline: color.outline,
  }} />;

  return <Card>
    {copy.stage && <Text style={ui.kicker}>{copy.stage}</Text>}
    <Text accessibilityRole="header" accessibilityLiveRegion={copy.busy ? 'polite' : 'none'} style={ui.heading}>{copy.title}</Text>
    {copy.detail && <Text style={ui.body}>{copy.detail}</Text>}
    {copy.metadata && <Text style={ui.label}>{copy.metadata}</Text>}
    {copy.busy && <View accessible={false} importantForAccessibility="no-hide-descendants"><LoadingState label="Reading document" /></View>}
  </Card>;
}
