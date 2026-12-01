import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import { AppIcon, type IconName } from './icons';
import { ReviewArt } from './review-art';
import { radius, themedStyles, useFairBillTheme } from './theme';
import { Sheet } from './ui';

type Tool = { label: string; icon: IconName; action: () => void };

export function ReviewToolsButton({ onPress, disabled }: { onPress: () => void; disabled: boolean }) {
  const { ui, color } = useFairBillTheme();
  const styles = useStyles();
  return <TouchableRipple accessibilityRole="button" accessibilityLabel="More review tools"
    style={styles.launch} disabled={disabled} onPress={onPress}>
    <View style={ui.row}>
      <ReviewArt name="evidence" size={43} />
      <Text style={[ui.label, ui.grow]}>More review tools</Text>
      <AppIcon name="chevron-right" size={18} color={color.primary} />
    </View>
  </TouchableRipple>;
}

export function ReviewTools({ tools, onClose, children }: { tools: Tool[]; onClose: () => void; children?: ReactNode }) {
  const { ui, color } = useFairBillTheme();
  const styles = useStyles();
  return <Sheet title="Review tools" onClose={onClose} bottom>
    <ScrollView contentContainerStyle={ui.content}>
      {tools.length > 0 && <View style={styles.list}>
        {tools.map(({ label, icon, action }, index) => <TouchableRipple key={label} accessibilityRole="button"
          accessibilityLabel={label} style={index > 0 && styles.divider} onPress={action}>
          <View style={styles.item}>
            <View style={styles.icon}><AppIcon name={icon} size={19} color={color.primary} /></View>
            <Text style={[ui.label, ui.grow]}>{label}</Text>
            <AppIcon name="chevron-right" size={17} color={color.primary} />
          </View>
        </TouchableRipple>)}
      </View>}
      {children}
    </ScrollView>
  </Sheet>;
}

const useStyles = themedStyles(({ color }) => StyleSheet.create({
  launch: { backgroundColor: color.card, borderWidth: 1, borderColor: color.outline,
    borderRadius: radius.card, minHeight: 48, paddingVertical: 8, paddingHorizontal: 12 },
  list: { backgroundColor: color.card, borderWidth: 1, borderColor: color.outline,
    borderRadius: radius.card, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', minHeight: 58, gap: 12, paddingHorizontal: 12, paddingVertical: 9 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  icon: { width: 36, height: 36, borderRadius: 10, backgroundColor: color.secondaryContainer,
    alignItems: 'center', justifyContent: 'center' },
}));
