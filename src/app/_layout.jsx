import React, { useCallback, useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as NativeSplash from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, useTheme } from '../context/ThemeContext';
import { AuthProvider, useAuth } from '../context/AuthContext';
import SplashScreen from '../components/SplashScreen';

// Hold the native (all-black) splash until the branded screen is mounted.
NativeSplash.preventAutoHideAsync().catch(() => {});
try {
  NativeSplash.setOptions({ duration: 250 });
} catch (_e) {
  // Not supported on every platform; the JS splash fades itself out anyway.
}

function RootNavigator() {
  const { isDark, colors } = useTheme();
  const { isLoading } = useAuth();
  const [showSplash, setShowSplash] = useState(true);

  const handleSplashFinish = useCallback(() => setShowSplash(false), []);

  useEffect(() => {
    if (!isLoading) {
      // The branded splash is on screen, so the native one can go.
      NativeSplash.hideAsync().catch(() => {});
    }
  }, [isLoading]);

  return (
    <>
      <StatusBar
        style={showSplash || isDark ? 'light' : 'dark'}
        backgroundColor={showSplash ? '#000000' : colors.background}
      />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          animation: 'fade',
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false, animation: 'slide_from_bottom' }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="auth/google-callback" options={{ headerShown: false, animation: 'fade' }} />
      </Stack>
      {showSplash ? <SplashScreen ready={!isLoading} onFinish={handleSplashFinish} /> : null}
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <AuthProvider>
            <RootNavigator />
          </AuthProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
