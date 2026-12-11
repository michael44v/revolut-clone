import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Pressable,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';

const CODE_LENGTH = 6;

const maskPhone = (phone = '') => {
  const last4 = phone.slice(-4);
  const cc = phone.startsWith('+1') ? '+1' : phone.slice(0, 4);
  return `${cc} •••• ${last4}`;
};

export default function PhoneVerifyScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { verifyOtp } = useAuth();
  const params = useLocalSearchParams();
  const phone = Array.isArray(params.phone) ? params.phone[0] : params.phone;

  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const inputRef = useRef(null);

  const fieldBg = colors.cardSecondary || colors.card;

  const handleVerify = async (value) => {
    setLoading(true);
    setError('');
    try {
      const res = await verifyOtp(phone, 'register', value);
      if (!res?.success) {
        setError(res?.message || 'That code is not correct.');
        setCode('');
        inputRef.current?.focus();
        return;
      }
      const ticket = res.data?.registerTicket;
      if (!ticket) {
        setError('Verification expired. Please go back and try again.');
        setCode('');
        return;
      }
      // No account is created here; the ticket goes back to the register page.
      router.replace({
        pathname: '/(auth)/register',
        params: { verifiedPhone: phone, registerTicket: ticket },
      });
    } catch (e) {
      setError('Something went wrong. Please try again.');
      setCode('');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (text) => {
    if (loading) return;
    const digits = text.replace(/\D/g, '').slice(0, CODE_LENGTH);
    setCode(digits);
    if (error) setError('');
    if (digits.length === CODE_LENGTH) handleVerify(digits);
  };

  const renderBox = (i) => {
    const char = code[i];
    const active = !loading && i === Math.min(code.length, CODE_LENGTH - 1);
    return (
      <View
        key={i}
        style={[
          styles.box,
          { backgroundColor: active ? colors.card : fieldBg },
          active && { backgroundColor: colors.border || '#3a3a3c' },
        ]}
      >
        {char ? (
          <Text style={[styles.boxText, { color: colors.text }]}>{char}</Text>
        ) : active ? (
          <View style={[styles.caret, { backgroundColor: colors.text }]} />
        ) : null}
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.content}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={[styles.backButton, { backgroundColor: colors.card }]}
            activeOpacity={0.8}
          >
            <ArrowLeft size={22} color={colors.text} />
          </TouchableOpacity>

          <Text style={[styles.title, { color: colors.text }]}>Check your Messages</Text>

          {!phone ? (
            <>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                No phone number was given. Go back and enter your number first.
              </Text>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                onPress={() => router.replace('/(auth)/register')}
                activeOpacity={0.85}
              >
                <Text style={styles.primaryText}>Back to registration</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                Please enter the code sent to {maskPhone(phone)}
              </Text>

              <Pressable onPress={() => inputRef.current?.focus()} style={styles.codeRow}>
                {[0, 1, 2].map(renderBox)}
                <Text style={[styles.dash, { color: colors.textSecondary }]}>-</Text>
                {[3, 4, 5].map(renderBox)}

                <TextInput
                  ref={inputRef}
                  value={code}
                  onChangeText={handleChange}
                  keyboardType="number-pad"
                  maxLength={CODE_LENGTH}
                  autoFocus
                  caretHidden
                  editable={!loading}
                  textContentType="oneTimeCode"
                  autoComplete="sms-otp"
                  style={styles.hiddenInput}
                />
              </Pressable>

              {loading ? (
                <ActivityIndicator style={styles.status} color={colors.text} />
              ) : error ? (
                <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
              ) : null}
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, paddingHorizontal: 24, paddingTop: 12 },
  backButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
  },
  title: { fontSize: 27, fontWeight: '800', letterSpacing: -1, marginBottom: 10 },
  subtitle: { fontSize: 16, lineHeight: 22, marginBottom: 28 },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
   box: {
    width: 40,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxText: { fontSize: 20, fontWeight: '700' },
  caret: { width: 2, height: 20, borderRadius: 1 },
  dash: { fontSize: 16, marginHorizontal: 2 },
  hiddenInput: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0,
  },
  status: { marginTop: 24, alignSelf: 'flex-start' },
  errorText: { marginTop: 20, fontSize: 14, fontWeight: '500' },
  primaryBtn: {
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryText: { fontSize: 16, fontWeight: '600', color: '#FFFFFF' },
});