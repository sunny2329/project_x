import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useCallback, useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAuthStore } from '@/features/auth/store/auth.store';
import { clearSportsCache } from '@/features/match/hooks/useSports';
import { useProfileStore } from '@/features/profile/store/profile.store';
import { useScoringPrefs } from '@/shared/prefs/scoring-prefs.store';
import { FONT_ASSETS, TENTO_INK, useTheme, useThemeStore } from '@/shared/theme';
import { BrandSplash } from '@/shared/ui/Splash';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const status = useAuthStore((s) => s.status);
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const { scheme, colors } = useTheme();
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);
  const fontsReady = fontsLoaded || !!fontError;
  const ready = status !== 'checking' && fontsReady;
  // The animated Tento splash covers start-up, then removes itself (once per cold start).
  const [splash, setSplash] = useState(true);
  const endSplash = useCallback(() => setSplash(false), []);

  useEffect(() => {
    void bootstrap();
    void useThemeStore.getState().restore();
    void useScoringPrefs.getState().restore();
  }, [bootstrap]);

  useEffect(() => {
    // The native splash hides itself when BrandSplash's first frame is up (same screen, so no flash).
    // Web: from here on the app shows its own errors; public/index.html's startup-error screen stands down.
    if (ready && Platform.OS === 'web') (globalThis as { __appStarted?: boolean }).__appStarted = true;
  }, [ready]);

  useEffect(() => {
    // Signing out must not leave the previous account's data in memory.
    if (status === 'unauthenticated') {
      useProfileStore.getState().reset();
      clearSportsCache();
    }
  }, [status]);

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.bg);
  }, [colors.bg]);

  const signedIn = status === 'authenticated';

  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, backgroundColor: ready ? colors.bg : TENTO_INK }}>
        {ready ? (
          <>
            <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
              {/* Without redirectTo, signing out falls back to "/" (the guarded home tab) and lands on the sitemap. */}
              <Stack.Protected guard={signedIn} redirectTo="/welcome">
                <Stack.Screen name="(app)" />
              </Stack.Protected>
              {/* Signing in or finishing sign-up replaces the auth screens with the app ("/"), so Back can't return to them. */}
              <Stack.Protected guard={!signedIn} redirectTo="/">
                <Stack.Screen name="(auth)" />
              </Stack.Protected>
            </Stack>
          </>
        ) : null}
        {splash ? <BrandSplash fontsReady={fontsReady} appReady={ready} onDone={endSplash} /> : null}
      </View>
    </SafeAreaProvider>
  );
}
