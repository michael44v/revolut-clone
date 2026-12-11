import React, { useState, useMemo, useEffect } from 'react';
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
  Modal,
  FlatList,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  User,
  Mail,
  Lock,
  ShieldCheck,
  AlertCircle,
  ChevronDown,
  Smartphone,
  Check,
} from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import GoogleSignInButton from '../../components/GoogleSignInButton';
import OtpVerifyStep from '../../components/OtpVerifyStep';
import { resolveGoogleClientId } from '../../services/googleAuth';
import TermsCheckbox from '../../components/TermsCheckbox';
import { COUNTRIES, DEFAULT_COUNTRY } from '../../utils/countries';

export default function RegisterScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { register, loginWithGoogle, sendOtp, verifyOtp } = useAuth();

  // 'phone' | 'email'
  const [mode, setMode] = useState('phone');
  // phone mode only: 'identifier' (phone field) -> 'details' -> 'otp'
  const [step, setStep] = useState('identifier');
  const [registerTicket, setRegisterTicket] = useState('');

  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  // Resolve the Google client ID up front so the button reacts instantly on tap.
  useEffect(() => {
    resolveGoogleClientId().catch(() => {});
  }, []);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [termsError, setTermsError] = useState(false);

  const phoneDigits = phone.replace(/\D/g, '').replace(/^0+/, '');
  const fullPhone = `${country.dial}${phoneDigits}`;
  const phoneValid = phoneDigits.length >= 7;
  const identifier = mode === 'phone' ? fullPhone : email.trim();

  const showDetails = mode === 'email' || step === 'details';
  const showOtpStep = step === 'otp';
  const primaryDisabled = mode === 'phone' && step === 'identifier' && !phoneValid;
  const fieldBg = colors.cardSecondary || colors.card;

  const subtitle =
    mode === 'email'
      ? 'Enter your details to open your account'
      : step === 'otp'
        ? 'Confirm your phone number to finish'
        : step === 'details'
          ? 'Tell us a bit about you to finish up'
          : 'Enter your phone number to get started';

  const countryList = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return COUNTRIES;
    return COUNTRIES.filter((c) => `${c.name} ${c.dial} ${c.code}`.toLowerCase().includes(q));
  }, [countrySearch]);

  const switchMode = (next) => {
    setMode(next);
    setStep('identifier');
    setRegisterTicket('');
    setError('');
    setTermsError(false);
  };

  const handleBack = () => {
    if (mode === 'phone' && step === 'otp') {
      setStep('details');
      setError('');
      return;
    }
    if (mode === 'phone' && step === 'details') {
      setStep('identifier');
      setError('');
      return;
    }
    if (mode === 'email') {
      switchMode('phone');
      return;
    }
    router.back();
  };

  const handleToggleTerms = () => {
    setAcceptedTerms((prev) => !prev);
    setTermsError(false);
  };

  const handlePhoneContinue = () => {
    if (!phoneValid) return;
    setError('');
    setStep('details');
  };

  const handleRegister = async () => {
    if (!acceptedTerms) {
      setTermsError(true);
      return;
    }
    if (!name.trim() || !password || (mode === 'email' && !email.trim())) {
      setError('Please fill in all fields');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    setError('');
    setLoading(true);
    try {
      // Phone mode with the code sender on: first send the WhatsApp code, then show
      // the code step. The account is created only after verification.
      // If the backend answers without requiresOtp (email mode, or sender
      // off), fall through to the normal register call below.
      if (mode === 'phone') {
        const sent = await sendOtp(fullPhone, 'register');
        if (sent.success) {
          setStep('otp');
          setError('');
          return;
        }
        // Sender unreachable / not configured: try password-only register.
        // The backend still refuses it while SMS_OTP_REQUIRED=1, and its
        // message explains the code step is required.
      }
      // identifier is either the email or the full international phone number;
      // authService decides which field to send.
      const res = await register(name.trim(), identifier, password, registerTicket);
      if (res.success) {
        router.replace('/(tabs)');
      } else {
        setError(res.message || 'Unable to create your account. Please try again.');
      }
    } catch (_e) {
      setError('Unable to create your account. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    if (typeof loginWithGoogle !== 'function') {
      Alert.alert('Google sign-up', 'Google sign-up is not set up yet.');
      return;
    }
    setError('');
    setGoogleLoading(true);
    try {
      // The backend shares one flow for Google sign-in and sign-up: an unknown
      // Google email creates the account, a known one signs in.
      const res = await loginWithGoogle();
      if (res?.success) {
        router.replace('/(tabs)');
      } else if (res?.message) {
        setError(res.message);
      }
    } catch (_e) {
      setError('Google sign-up failed. Please try again.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleVerifyRegisterOtp = async (code) => {
    const res = await verifyOtp(fullPhone, 'register', code);
    if (!res?.success) {
      return { success: false, message: res?.message || 'That code is not correct.' };
    }
    const ticket = res.data?.registerTicket;
    if (!ticket) {
      return { success: false, message: 'Verification expired. Please request a new code.' };
    }
    setRegisterTicket(ticket);
    setLoading(true);
    try {
      const created = await register(name.trim(), identifier, password, ticket);
      if (created.success) {
        router.replace('/(tabs)');
        return { success: true };
      }
      setError(created.message || 'Unable to create your account. Please try again.');
      return { success: false, message: created.message };
    } catch (_e) {
      setError('Unable to create your account. Please check your connection and try again.');
      return { success: false, message: 'Unable to create your account. Please check your connection and try again.' };
    } finally {
      setLoading(false);
    }
  };

  const handleResendRegisterOtp = async () => sendOtp(fullPhone, 'register');

  const pillBtn = (children, onPress) => (
    <TouchableOpacity
      style={[styles.altBtn, { backgroundColor: colors.card }]}
      onPress={onPress}
      disabled={loading}
      activeOpacity={0.85}
    >
      {children}
    </TouchableOpacity>
  );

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
            <Text style={[styles.title, { color: colors.text }]}>Open your account</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{subtitle}</Text>
          </View>

          {error ? (
            <View style={[styles.errorBox, { backgroundColor: colors.dangerLight }]}>
              <AlertCircle size={16} color={colors.danger} />
              <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
            </View>
          ) : null}

          <View style={styles.form}>
            {/* Phone mode: phone row */}
            {mode === 'phone' && step === 'identifier' ? (
              <View style={styles.phoneRow}>
                <TouchableOpacity
                  style={[styles.countryBtn, { backgroundColor: fieldBg }]}
                  onPress={() => {
                    setCountrySearch('');
                    setPickerOpen(true);
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={styles.flag}>{country.flag}</Text>
                  <Text style={[styles.dial, { color: colors.text }]}>{country.dial}</Text>
                  <ChevronDown size={16} color={colors.textSecondary} />
                </TouchableOpacity>
                <TextInput
                  style={[styles.phoneInput, { backgroundColor: fieldBg, color: colors.text }]}
                  placeholder="Enter your phone"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="phone-pad"
                  value={phone}
                  onChangeText={setPhone}
                  autoFocus
                />
              </View>
            ) : null}

            {/* Phone mode, step 2: show the number being used */}
            {mode === 'phone' && step === 'details' ? (
              <TouchableOpacity
                style={[styles.fieldWrap, { backgroundColor: fieldBg }]}
                onPress={() => setStep('identifier')}
                activeOpacity={0.8}
              >
                <Smartphone size={18} color={colors.textSecondary} style={styles.fieldIcon} />
                <Text style={[styles.fieldText, { color: colors.text }]}>
                  {country.flag} {country.dial} {phoneDigits}
                </Text>
              </TouchableOpacity>
            ) : null}

            {/* Email mode: email field */}
            {mode === 'email' ? (
              <View style={[styles.fieldWrap, { backgroundColor: fieldBg }]}>
                <Mail size={18} color={colors.textSecondary} style={styles.fieldIcon} />
                <TextInput
                  style={[styles.fieldInput, { color: colors.text }]}
                  placeholder="name@example.com"
                  placeholderTextColor={colors.textMuted}
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  autoFocus
                />
              </View>
            ) : null}

            {/* Name + password (after phone is entered, or in email mode) */}
            {showDetails ? (
              <>
                <View style={[styles.fieldWrap, { backgroundColor: fieldBg }]}>
                  <User size={18} color={colors.textSecondary} style={styles.fieldIcon} />
                  <TextInput
                    style={[styles.fieldInput, { color: colors.text }]}
                    placeholder="Full legal name"
                    placeholderTextColor={colors.textMuted}
                    value={name}
                    onChangeText={setName}
                    autoCapitalize="words"
                    autoFocus={mode === 'phone'}
                  />
                </View>

                <View style={[styles.fieldWrap, { backgroundColor: fieldBg }]}>
                  <Lock size={18} color={colors.textSecondary} style={styles.fieldIcon} />
                  <TextInput
                    style={[styles.fieldInput, { color: colors.text }]}
                    placeholder="Password (at least 6 characters)"
                    placeholderTextColor={colors.textMuted}
                    secureTextEntry
                    value={password}
                    onChangeText={setPassword}
                  />
                </View>

                <View style={styles.termsBox}>
                  <ShieldCheck size={16} color={colors.success} />
                  <Text style={[styles.termsText, { color: colors.textSecondary }]}>
                    This is a realistic fintech simulation. No real funds or sensitive information are
                    required.
                  </Text>
                </View>

                <TermsCheckbox
                  checked={acceptedTerms}
                  onToggle={handleToggleTerms}
                  error={termsError}
                />
              </>
            ) : null}

            {/* OTP step: shown after details when the code sender is on.
                The account is created only after this code verifies. */}
            {showOtpStep ? (
              <OtpVerifyStep
                colors={colors}
                fieldBg={fieldBg}
                phoneLabel={fullPhone}
                onVerify={handleVerifyRegisterOtp}
                onResend={handleResendRegisterOtp}
                onCodeChange={() => setError('')}
              />
            ) : null}

            {/* Primary action (hidden on the OTP step; OtpVerifyStep has its own button) */}
            {showOtpStep ? null : (
            <TouchableOpacity
              style={[
                styles.primaryBtn,
                {
                  backgroundColor: primaryDisabled ? colors.card : colors.primary,
                  opacity: primaryDisabled ? 0.7 : 1,
                },
              ]}
              onPress={mode === 'phone' && step === 'identifier' ? handlePhoneContinue : handleRegister}
              disabled={loading || primaryDisabled}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text
                  style={[
                    styles.primaryText,
                    { color: primaryDisabled ? colors.textSecondary : '#FFFFFF' },
                  ]}
                >
                  {showDetails ? 'Create Account' : 'Continue'}
                </Text>
              )}
            </TouchableOpacity>
            )}

            {/* Alternatives (hidden on the details step of phone mode) */}
            {mode === 'email' || step === 'identifier' ? (
              <>
                <View style={styles.orRow}>
                  <View style={[styles.orLine, { backgroundColor: colors.border }]} />
                  <Text style={[styles.orText, { color: colors.textSecondary }]}>or</Text>
                  <View style={[styles.orLine, { backgroundColor: colors.border }]} />
                </View>

                {mode === 'phone'
                  ? pillBtn(
                      <>
                        <Mail size={20} color={colors.text} />
                        <Text style={[styles.altText, { color: colors.text }]}>
                          Continue with email
                        </Text>
                      </>,
                      () => switchMode('email')
                    )
                  : pillBtn(
                      <>
                        <Smartphone size={20} color={colors.text} />
                        <Text style={[styles.altText, { color: colors.text }]}>
                          Continue with phone
                        </Text>
                      </>,
                      () => switchMode('phone')
                    )}

                {/* Official Google button — creates the account from the Google profile. */}
                <GoogleSignInButton
                  label="Sign up with Google"
                  onPress={handleGoogle}
                  disabled={loading}
                  loading={googleLoading}
                />
              </>
            ) : null}
          </View>

          <View style={styles.footer}>
            <Text style={[styles.footerText, { color: colors.textSecondary }]}>
              Already have an account?{' '}
            </Text>
            <TouchableOpacity onPress={() => router.replace('/(auth)/login')}>
              <Text style={[styles.footerLink, { color: colors.primary }]}>Sign in</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Country picker */}
      <Modal visible={pickerOpen} transparent animationType="fade">
        <TouchableOpacity
          style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}
          activeOpacity={1}
          onPress={() => setPickerOpen(false)}
        >
          <View style={[styles.sheet, { backgroundColor: colors.card }]}>
            <Text style={[styles.sheetTitle, { color: colors.text }]}>Select country</Text>
            <TextInput
              style={[styles.searchInput, { backgroundColor: fieldBg, color: colors.text }]}
              placeholder="Search country or code"
              placeholderTextColor={colors.textMuted}
              value={countrySearch}
              onChangeText={setCountrySearch}
              autoCorrect={false}
            />
            <FlatList
              data={countryList}
              keyExtractor={(item) => item.code}
              initialNumToRender={20}
              style={{ maxHeight: 400 }}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => {
                const selected = item.code === country.code;
                return (
                  <TouchableOpacity
                    style={styles.countryRow}
                    onPress={() => {
                      setCountry(item);
                      setPickerOpen(false);
                    }}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.flag}>{item.flag}</Text>
                    <Text style={[styles.countryName, { color: colors.text }]}>{item.name}</Text>
                    <Text style={[styles.countryDial, { color: colors.textSecondary }]}>
                      {item.dial}
                    </Text>
                    {selected ? <Check size={16} color={colors.primary} /> : null}
                  </TouchableOpacity>
                );
              }}
            />
          </View>
        </TouchableOpacity>
      </Modal>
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

  phoneRow: { flexDirection: 'row', gap: 10 },
  countryBtn: {
    height: 54,
    borderRadius: 27,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  flag: { fontSize: 20 },
  dial: { fontSize: 15, fontWeight: '500' },
  phoneInput: {
    flex: 1,
    height: 54,
    borderRadius: 27,
    paddingHorizontal: 22,
    fontSize: 15,
  },

  fieldWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 54,
    borderRadius: 27,
    paddingHorizontal: 20,
  },
  fieldIcon: { marginRight: 12 },
  fieldInput: { flex: 1, fontSize: 15, height: '100%' },
  fieldText: { flex: 1, fontSize: 15 },

  termsBox: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    paddingVertical: 4,
  },
  termsText: { flex: 1, fontSize: 12, lineHeight: 17 },

  primaryBtn: {
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryText: { fontSize: 16, fontWeight: '600' },

  orRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginVertical: 6 },
  orLine: { flex: 1, height: StyleSheet.hairlineWidth },
  orText: { fontSize: 15 },

  altBtn: {
    height: 54,
    borderRadius: 27,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  altText: { fontSize: 15, fontWeight: '500' },

  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 24,
    marginTop: 'auto',
  },
  footerText: { fontSize: 14 },
  footerLink: { fontSize: 14, fontWeight: '600' },

  overlay: { flex: 1, justifyContent: 'flex-end', padding: 16 },
  sheet: { borderRadius: 24, padding: 18, gap: 8 },
  sheetTitle: { fontSize: 17, fontWeight: '700', marginBottom: 6 },
  searchInput: {
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 16,
    fontSize: 14,
    marginBottom: 4,
  },
  countryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  countryName: { flex: 1, fontSize: 15, fontWeight: '500' },
  countryDial: { fontSize: 15, fontWeight: '500' },
});