import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Mail, Lock, AlertCircle, Fingerprint } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { biometricsService } from '../../utils/biometrics';
import * as SecureStore from 'expo-secure-store';

export default function LoginScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { login } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [requires2fa, setRequires2fa] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [biometricType, setBiometricType] = useState('Biometrics');
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [hasBiometricCreds, setHasBiometricCreds] = useState(false);

  useEffect(() => {
    (async () => {
      const bio = await biometricsService.isAvailable();
      setBiometricAvailable(bio.available);
      setBiometricType(bio.type || 'Biometrics');
      const creds = await SecureStore.getItemAsync('biometric_creds');
      setHasBiometricCreds(!!creds);
    })();
  }, []);

  const handleBiometricLogin = async () => {
    if (!biometricAvailable) return;
    const auth = await biometricsService.authenticate('Sign in with biometrics');
    if (!auth.success) {
      setError('Biometric authentication failed');
      return;
    }
    const creds = await SecureStore.getItemAsync('biometric_creds');
    if (!creds) {
      setError('No saved credentials. Sign in once with password first.');
      return;
    }
    try {
      const { email: savedEmail, password: savedPassword } = JSON.parse(creds);
      setEmail(savedEmail);
      setPassword(savedPassword);
      setLoading(true);
      const res = await login(savedEmail, savedPassword);
      setLoading(false);
      if (res.success) {
        router.replace('/(tabs)');
      } else if (res.requires2fa) {
        setRequires2fa(true);
        setError(res.message || 'Enter your 2FA code to continue');
      } else {
        setError(res.message);
      }
    } catch (_e) {
      setLoading(false);
      setError('Biometric login failed');
    }
  };

  const handleLogin = async () => {
    if (!email || !password) {
      setError('Please provide email and password');
      return;
    }
    if (requires2fa && !totpCode) {
      setError('Please enter your 2FA code');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await login(email, password, requires2fa ? totpCode : '');
      if (res.success) {
        if (biometricAvailable) {
          SecureStore.setItemAsync('biometric_creds', JSON.stringify({ email, password })).catch(() => {});
          setHasBiometricCreds(true);
        }
        router.replace('/(tabs)');
      } else if (res.requires2fa) {
        setRequires2fa(true);
        setError(res.message || 'Enter your 2FA code to continue');
      } else {
        setError(res.message || 'Unable to sign in. Please try again.');
      }
    } catch (_e) {
      setError('Unable to sign in. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };


  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <TouchableOpacity
              onPress={() => router.back()}
              style={[styles.backButton, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <ArrowLeft size={20} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.title, { color: colors.text }]}>Welcome back</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Sign in to manage your digital wallets & simulated cards.
            </Text>
          </View>

          {error ? (
            <View style={[styles.errorBox, { backgroundColor: colors.dangerLight }]}>
              <AlertCircle size={16} color={colors.danger} />
              <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
            </View>
          ) : null}

          <View style={styles.form}>
            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Email address</Text>
              <View
                style={[
                  styles.inputWrapper,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <Mail size={18} color={colors.textSecondary} style={{ marginRight: 10 }} />
                <TextInput
                  style={[styles.input, { color: colors.text }]}
                  placeholder="name@example.com"
                  placeholderTextColor={colors.textMuted}
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                />
              </View>
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Password</Text>
              <View
                style={[
                  styles.inputWrapper,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <Lock size={18} color={colors.textSecondary} style={{ marginRight: 10 }} />
                <TextInput
                  style={[styles.input, { color: colors.text }]}
                  placeholder="••••••••••••"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry
                  value={password}
                  onChangeText={setPassword}
                />
              </View>
            </View>

            {requires2fa ? (
              <View style={styles.inputGroup}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>
                  2FA Code (Google Authenticator)
                </Text>
                <View
                  style={[
                    styles.inputWrapper,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                >
                  <Lock size={18} color={colors.textSecondary} style={{ marginRight: 10 }} />
                  <TextInput
                    style={[styles.input, { color: colors.text }]}
                    placeholder="123456"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="number-pad"
                    value={totpCode}
                    onChangeText={setTotpCode}
                    maxLength={6}
                  />
                </View>
              </View>
            ) : null}

            {biometricAvailable && hasBiometricCreds ? (
              <TouchableOpacity
                style={[styles.biometricButton, { backgroundColor: colors.card, borderColor: colors.border }]}
                onPress={handleBiometricLogin}
                disabled={loading}
                activeOpacity={0.85}
              >
                <Fingerprint size={20} color={colors.primary} />
                <Text style={[styles.biometricButtonText, { color: colors.text }]}>
                  Sign in with {biometricType}
                </Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={[styles.submitButton, { backgroundColor: colors.primary }]}
              onPress={handleLogin}
              disabled={loading}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.submitButtonText}>Sign In</Text>
              )}
            </TouchableOpacity>
          </View>

          <View style={styles.footer}>
            <Text style={[styles.footerText, { color: colors.textSecondary }]}>
              Don&apos;t have an account?{' '}
            </Text>
            <TouchableOpacity onPress={() => router.replace('/(auth)/register')}>
              <Text style={[styles.footerLink, { color: colors.primary }]}>Sign up</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingBottom: 32,
    flexGrow: 1,
    justifyContent: 'space-between',
  },
  header: {
    paddingTop: 12,
    marginBottom: 24,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginBottom: 20,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    marginBottom: 16,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
  },
  form: {
    gap: 16,
  },
  inputGroup: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 52,
  },
  input: {
    flex: 1,
    fontSize: 15,
    height: '100%',
  },
  submitButton: {
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    shadowColor: '#635BFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 3,
  },
  submitButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  biometricButton: {
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    borderWidth: 1,
    marginTop: 8,
  },
  biometricButtonText: {
    fontSize: 15,
    fontWeight: '600',
  },
  demoFastBtn: {
    height: 48,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  demoFastBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 16,
  },
  footerText: {
    fontSize: 14,
  },
  footerLink: {
    fontSize: 14,
    fontWeight: '600',
  },
});
