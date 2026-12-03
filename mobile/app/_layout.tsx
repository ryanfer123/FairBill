import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useReducedMotion } from 'react-native-reanimated';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { NavigationBar } from 'expo-navigation-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { PaperProvider } from 'react-native-paper';
import { AppearanceSettingsProvider, useStoredAppearance } from '../src/appearance';
import { ReviewDisplayProvider } from '../src/review-display';
import { SignIn } from '../src/account';
import { accountState, cloudBuild, listenAccount } from '../src/cloud-auth';
import { fairBillThemes, FairBillThemeProvider } from '../src/theme';
import { ModelSetup } from '../src/model-setup';
import { PolicyCompletionNotice } from '../src/hospital-policy-lookup';
import { fonts } from '../src/typography';
import { clearDocumentCache } from '../src/document-cache';
import { forgetDocumentPreview } from '../src/document-preview';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

const navigationThemes = {
  light: { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: fairBillThemes.light.color.paper } },
  dark: { ...DarkTheme, colors: { ...DarkTheme.colors, background: fairBillThemes.dark.color.paper } },
};

export default function Layout() {
  const reduceMotion = useReducedMotion();
  const session = useSyncExternalStore(listenAccount, accountState);
  const [modelReady, setModelReady] = useState(Platform.OS !== 'android' || !cloudBuild);
  const [fontReady, fontError] = useFonts(fonts);
  const appearance = useStoredAppearance();
  const mode = appearance.dark ? 'dark' : 'light';
  const theme = fairBillThemes[mode];
  const ready = appearance.ready && (fontReady || !!fontError);
  const backgroundColor = theme.color.paper;
  useEffect(() => { clearDocumentCache(); }, []);
  useEffect(() => {
    if (cloudBuild && session === 'signed-out') {
      forgetDocumentPreview();
      clearDocumentCache();
    }
  }, [session]);
  useEffect(() => {
    if (ready) void SystemUI.setBackgroundColorAsync(backgroundColor).catch(() => undefined);
  }, [ready, backgroundColor]);

  if (!ready) return null;
  const barStyle = appearance.dark ? 'light' : 'dark';
  return <GestureHandlerRootView style={{ flex: 1, backgroundColor }} onLayout={() => { void SplashScreen.hideAsync().catch(() => undefined); }}>
    <AppearanceSettingsProvider value={appearance}>
      <FairBillThemeProvider value={theme}>
        <ThemeProvider value={navigationThemes[mode]}>
          <PaperProvider theme={theme.material}>
            <StatusBar style={barStyle} />
            {Platform.OS === 'android' && <NavigationBar style={barStyle} />}
            <ReviewDisplayProvider>
              {!modelReady ? <ModelSetup onReady={() => setModelReady(true)} />
                : cloudBuild && session !== 'signed-in' ? <SignIn restoring={session === 'loading'} />
                : <Stack screenOptions={{ headerShown: false, animation: reduceMotion ? 'none' : 'fade', contentStyle: { backgroundColor } }} />}
              {modelReady && cloudBuild && session === 'signed-in' && <PolicyCompletionNotice />}
            </ReviewDisplayProvider>
          </PaperProvider>
        </ThemeProvider>
      </FairBillThemeProvider>
    </AppearanceSettingsProvider>
  </GestureHandlerRootView>;
}
