import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AlertCircle } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';

/**
 * Landing screen for the Google OAuth redirect:
 *   /auth/google-callback?google_token=<handoff>   (success)
 *   /auth/google-callback?google_error=<message>   (cancelled / failed)
 */
export default function GoogleCallbackScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { completeGoogleSignIn } = useAuth();
  const params = useLocalSearchParams();
  const [error, setError] = useState('');
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;

    (async () => {
      const res = await completeGoogleSignIn({
        google_token: params.google_token,
        google_error: params.google_error,
      });

      if (res?.success) {
        router.replace('/(tabs)');
      } else {
        setError(res?.message || 'Google sign-in failed. Please try again.');
      }
    })();
  }, [completeGoogleSignIn, params.google_error, params.google_token, router]);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.body}>
        {error ? (
          <>
            <View style={[styles.errorBox, { backgroundColor: colors.dangerLight }]}>
              <AlertCircle size={18} color={colors.danger} />
              <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
            </View>
            <TouchableOpacity
              style={[styles.button, { backgroundColor: colors.primary }]}
              onPress={() => router.replace('/(auth)/login')}
              activeOpacity={0.85}
            >
              <Text style={styles.buttonText}>Back to sign in</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[styles.text, { color: colors.textSecondary }]}>
              Finishing Google sign-in…
            </Text>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 18 },
  text: { fontSize: 14, fontWeight: '500' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 14,
    width: '100%',
  },
  errorText: { fontSize: 13, fontWeight: '500', flex: 1 },
  button: {
    height: 52,
    width: '100%',
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
