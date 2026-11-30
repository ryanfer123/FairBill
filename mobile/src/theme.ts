import { createContext, useContext } from 'react';
import { StyleSheet } from 'react-native';
import { MD3DarkTheme, MD3LightTheme as base } from 'react-native-paper';
import { font } from './typography';

const materialFonts: typeof base.fonts = { ...base.fonts, default: { ...base.fonts.default, fontFamily: font.regular } };
for (const key of Object.keys(materialFonts) as (keyof typeof materialFonts)[]) {
  if (key === 'default') continue;
  const variant = base.fonts[key];
  materialFonts[key] = { ...variant, fontFamily: variant.fontWeight === '500' ? font.medium : font.regular, fontWeight: 'normal' };
}

const lightMaterial = {
  ...base,
  fonts: materialFonts,
  roundness: 4,
  colors: {
    ...base.colors,
    primary: '#31563D',
    onPrimary: '#FFFFFF',
    primaryContainer: '#B9E9A2',
    onPrimaryContainer: '#21271F',
    secondary: '#414F40',
    onSecondary: '#FFFFFF',
    secondaryContainer: '#D9EEF5',
    onSecondaryContainer: '#21271F',
    tertiary: '#7A4B00',
    onTertiary: '#FFFFFF',
    tertiaryContainer: '#FFDB75',
    onTertiaryContainer: '#694100',
    background: '#F6F2E5',
    onBackground: '#21271F',
    surface: '#FFFDF4',
    onSurface: '#21271F',
    surfaceVariant: '#E4E7D6',
    onSurfaceVariant: '#414F40',
    outline: '#21271F',
    outlineVariant: '#BDC3B1',
    surfaceDisabled: 'rgba(29, 27, 32, 0.12)',
    onSurfaceDisabled: 'rgba(29, 27, 32, 0.38)',
    error: '#B3261E',
    onError: '#FFFFFF',
    errorContainer: '#F9DEDC',
    onErrorContainer: '#410E0B',
    inverseSurface: '#2F2B25',
    inverseOnSurface: '#FBF7EF',
    inversePrimary: '#A8D5BE',
    backdrop: 'rgba(50, 47, 53, 0.40)',
    elevation: {
      level0: 'transparent',
      level1: '#F3EFE7',
      level2: '#F4EFE4',
      level3: '#EAE3D7',
      level4: '#E5DED1',
      level5: '#E5DED1',
    },
  },
};

const darkMaterial = {
  ...MD3DarkTheme,
  fonts: materialFonts,
  roundness: 4,
  colors: {
    ...MD3DarkTheme.colors,
    background: '#000000',
    onBackground: '#F4F4F4',
    surface: '#151515',
    onSurface: '#F4F4F4',
    surfaceVariant: '#242424',
    onSurfaceVariant: '#BCBCBC',
    primary: '#B9E9A2',
    onPrimary: '#21271F',
    primaryContainer: '#B9E9A2',
    onPrimaryContainer: '#21271F',
    secondary: '#B1CBBC',
    onSecondary: '#172D23',
    secondaryContainer: '#252525',
    onSecondaryContainer: '#E3E3E3',
    tertiary: '#F1CB83',
    onTertiary: '#3C2A04',
    tertiaryContainer: '#392B14',
    onTertiaryContainer: '#F5DAA2',
    outline: '#858585',
    outlineVariant: '#454545',
    surfaceDisabled: 'rgba(242, 244, 242, 0.12)',
    onSurfaceDisabled: 'rgba(242, 244, 242, 0.44)',
    error: '#FFB4AA',
    onError: '#601610',
    errorContainer: '#471E1A',
    onErrorContainer: '#FFDAD4',
    inverseSurface: '#E2E7E2',
    inverseOnSurface: '#272C28',
    inversePrimary: '#396B55',
    backdrop: 'rgba(0, 0, 0, 0.72)',
    elevation: {
      level0: 'transparent',
      level1: '#121212',
      level2: '#1B1B1B',
      level3: '#222222',
      level4: '#282828',
      level5: '#2D2D2D',
    },
  },
};

export const space = { screen: 16, section: 20, panel: 16, row: 10 };
export const radius = { card: 12, control: 11, sheet: 16 };

function makeTheme(material: typeof lightMaterial | typeof darkMaterial) {
  const md = material.colors;
  const dark = material.dark;
  const color = {
    paper: md.background,
    question: md.tertiary,
    card: md.surface,
    action: '#FFDB75',
    mint: '#B9E9A2',
    blue: dark ? '#B8DCE5' : '#D9EEF5',
    lavender: dark ? '#CBBBE3' : '#E9E0F9',
    accentInk: '#21271F',
    focus: dark ? '#A7CFFF' : '#1859A5',
    stamp: dark ? '#080808' : '#21271F',
    ink: md.onSurface,
    muted: md.onSurfaceVariant,
    primary: md.primary,
    onPrimary: md.onPrimary,
    line: md.outlineVariant,
    outline: md.outline,
    secondaryContainer: md.secondaryContainer,
    onSecondaryContainer: md.onSecondaryContainer,
    primaryContainer: dark ? '#222222' : '#E2F0D9',
    onPrimaryContainer: dark ? '#E8E8E8' : '#21271F',
    tertiaryContainer: md.tertiaryContainer,
    onTertiaryContainer: md.onTertiaryContainer,
    danger: dark ? md.error : md.onErrorContainer,
    errorContainer: md.errorContainer,
    onErrorContainer: md.onErrorContainer,
    surfaceContainer: md.elevation.level2,
    inverseSurface: md.inverseSurface,
    inverseOnSurface: md.inverseOnSurface,
    inversePrimary: md.inversePrimary,
    backdrop: md.backdrop,
    sheet: dark ? md.surface : md.background,
    cover: dark ? '#161616' : md.primary,
    onCover: dark ? md.onSurface : md.background,
    coverMuted: dark ? md.onSurfaceVariant : md.primaryContainer,
    scanFrame: dark ? '#101010' : md.onPrimaryContainer,
    scanCorners: dark ? md.primary : md.inversePrimary,
    illustration: dark
      ? { orbit: '#3D6552', sheet: '#254437', rule: '#527867', shadow: '#15221B', tray: '#2D5141',
        trayInterior: '#223C31', page: '#18281F', pageRule: '#789587', gold: '#77572C', goldDeep: '#644622' }
      : { orbit: '#B4D1C0', sheet: '#B3CDBA', rule: '#ADBCAD', shadow: '#E3DDCE', tray: '#B4D1BB',
        trayInterior: '#54836C', page: '#FFFDF6', pageRule: '#98A995', gold: '#DFB46C', goldDeep: '#B98744' },
  };

  const ui = StyleSheet.create({
    safe: { backgroundColor: color.paper, flex: 1 },
    content: { padding: space.screen, paddingBottom: 30, gap: space.section, width: '100%', maxWidth: 600, alignSelf: 'center' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    grow: { flex: 1 },
    stack: { gap: space.row },
    title: { color: color.ink, fontFamily: font.display, fontSize: 31, lineHeight: 38, letterSpacing: -0.45 },
    heading: { color: color.ink, fontFamily: font.display, fontSize: 23, lineHeight: 29, letterSpacing: -0.2 },
    label: { color: color.ink, fontFamily: font.semibold, fontSize: 16, lineHeight: 22 },
    body: { color: color.muted, fontFamily: font.regular, fontSize: 16, lineHeight: 23 },
    small: { color: color.muted, fontFamily: font.regular, fontSize: 14, lineHeight: 20 },
    kicker: { color: color.muted, fontFamily: font.semibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.25 },
    card: { backgroundColor: color.card, borderWidth: 1.5, borderColor: color.outline, borderRadius: radius.card, padding: space.panel, gap: space.row, boxShadow: `2px 3px 0px ${color.stamp}` },
    input: { backgroundColor: color.card, minHeight: 48, fontSize: 16 },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: color.line },
    money: { color: color.ink, fontFamily: font.uiSans, fontVariant: ['tabular-nums'] },
  });

  return { color, ui, material, dark };
}

export const fairBillThemes = { light: makeTheme(lightMaterial), dark: makeTheme(darkMaterial) };
type FairBillTheme = (typeof fairBillThemes)[keyof typeof fairBillThemes];
const Theme = createContext<FairBillTheme>(fairBillThemes.light);

export const FairBillThemeProvider = Theme.Provider;
export const useFairBillTheme = () => useContext(Theme);

export function themedStyles<T>(factory: (theme: FairBillTheme) => T) {
  const light = factory(fairBillThemes.light);
  const dark = factory(fairBillThemes.dark);
  return function useStyles() {
    return useFairBillTheme().dark ? dark : light;
  };
}
