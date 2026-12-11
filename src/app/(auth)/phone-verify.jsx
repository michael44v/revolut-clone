import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, AlertCircle, ShieldCheck } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import OtpVerifyStep from '../../components/OtpVerifyStep';

export default function PhoneVerifyScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { sendOtp, verifyOtp } = useAuth();
  const params = useLocalSearchParams();
  const phone = Array.isArray(params.phone) ? params.phone[0] : params.phone;
  const [error, setError] = useState('');

  const fieldBg = colors.cardSecondary || colors.card;

  const handleBack = () => {
    router.back();
  };

  // Code checked by the server. On success the server gives a one-time
  // ticket; we carry it back to the registration page, where the user
  // enters name and password and taps Create Account. No account is
  // created here.
  const handleVerify = async (code) => {
    const res = await verifyOtp(phone, 'register', code);
    if (!res?.success) {
      return { success: false, message: res?.message || 'That code is not correct.' };
    }
    const ticket = res.data?.registerTicket;
    if (!ticket) {
      return { success: false, message: 'Verification expired. Please request a new code.' };
    }
    router.replace({
      pathname: '/(auth)/register',
      params: { verifiedPhone: phone, registerTicket: ticket },
    });
    return { success: true };
  };

  const handleResend = async () => sendOtp(phone, 'register');

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <TouchableOpacity
              onPress={handleBack}
              style={[styles.backButton, { backgroundColor: colors.card }]}
              activeOpacity={0.8}
            >
              <ArrowLeft size={22} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.title, { color: colors.text }]}>Verify your phone</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Enter the code to confirm your number, then you can finish signing up.
            </Text>
          </View>

          {error ? (
            <View style={[styles.errorBox, { backgroundColor: colors.dangerLight }]}>
              <AlertCircle size={16} color={colors.danger} />
              <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
            </View>
          ) : null}

          {!phone ? (
            <View style={styles.form}>
              <View style={[styles.noticeBox, { backgroundColor: colors.card }]}>
                <ShieldCheck size={20} color={colors.primary} />
                <Text style={[styles.noticeText, { color: colors.textSecondary }]}>
                  No phone number was given. Go back and enter your number first, then tap Continue
                  and we will send you a code.
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                onPress={() => router.replace('/(auth)/register')}
                activeOpacity={0.85}
              >
                <Text style={styles.primaryText}>Back to registration</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.form}>
              <OtpVerifyStep
                colors={colors}
                fieldBg={fieldBg}
                phoneLabel={phone}
                onVerify={handleVerify}
                onResend={handleResend}
                onCodeChange={() => setError('')}
              />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 24,
    paddingBottom: 32,
    flexGrow: 1,
  },
  header: { paddingTop: 12, marginBottom: 28 },
  backButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
  },
  title: { fontSize: 30, fontWeight: '800', letterSpacing: -0.8, marginBottom: 8 },
  subtitle: { fontSize: 14, lineHeight: 21 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    marginBottom: 16,
  },
  errorText: { fontSize: 13, fontWeight: '500', flex: 1 },
  form: { gap: 14 },
  noticeBox: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    padding: 16,
    borderRadius: 18,
  },
  noticeText: { flex: 1, fontSize: 14, lineHeight: 20 },
  primaryBtn: {
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryText: { fontSize: 16, fontWeight: '600', color: '#FFFFFF' },
});
