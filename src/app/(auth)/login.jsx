import React, { useState, useEffect, useMemo } from 'react';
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
  Mail,
  Lock,
  AlertCircle,
  Fingerprint,
  ChevronDown,
  Smartphone,
  Check,
} from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import GoogleSignInButton from '../../components/GoogleSignInButton';
import OtpVerifyStep from '../../components/OtpVerifyStep';
import { resolveGoogleClientId } from '../../services/googleAuth';
import { biometricsService } from '../../utils/biometrics';
import * as SecureStore from 'expo-secure-store';

const COUNTRY_DATA = [
  ["AF", "Afghanistan", "+93"],
  ["AX", "Åland Islands", "+358"],
  ["AL", "Albania", "+355"],
  ["DZ", "Algeria", "+213"],
  ["AS", "American Samoa", "+1684"],
  ["AD", "Andorra", "+376"],
  ["AO", "Angola", "+244"],
  ["AI", "Anguilla", "+1264"],
  ["AG", "Antigua and Barbuda", "+1268"],
  ["AR", "Argentina", "+54"],
  ["AM", "Armenia", "+374"],
  ["AW", "Aruba", "+297"],
  ["AU", "Australia", "+61"],
  ["AT", "Austria", "+43"],
  ["AZ", "Azerbaijan", "+994"],
  ["BS", "Bahamas", "+1242"],
  ["BH", "Bahrain", "+973"],
  ["BD", "Bangladesh", "+880"],
  ["BB", "Barbados", "+1246"],
  ["BY", "Belarus", "+375"],
  ["BE", "Belgium", "+32"],
  ["BZ", "Belize", "+501"],
  ["BJ", "Benin", "+229"],
  ["BM", "Bermuda", "+1441"],
  ["BT", "Bhutan", "+975"],
  ["BO", "Bolivia", "+591"],
  ["BA", "Bosnia and Herzegovina", "+387"],
  ["BW", "Botswana", "+267"],
  ["BR", "Brazil", "+55"],
  ["IO", "British Indian Ocean Territory", "+246"],
  ["VG", "British Virgin Islands", "+1284"],
  ["BN", "Brunei", "+673"],
  ["BG", "Bulgaria", "+359"],
  ["BF", "Burkina Faso", "+226"],
  ["BI", "Burundi", "+257"],
  ["KH", "Cambodia", "+855"],
  ["CM", "Cameroon", "+237"],
  ["CA", "Canada", "+1"],
  ["CV", "Cape Verde", "+238"],
  ["BQ", "Caribbean Netherlands", "+599"],
  ["KY", "Cayman Islands", "+1345"],
  ["CF", "Central African Republic", "+236"],
  ["TD", "Chad", "+235"],
  ["CL", "Chile", "+56"],
  ["CN", "China", "+86"],
  ["CX", "Christmas Island", "+61"],
  ["CC", "Cocos (Keeling) Islands", "+61"],
  ["CO", "Colombia", "+57"],
  ["KM", "Comoros", "+269"],
  ["CG", "Congo", "+242"],
  ["CD", "DR Congo", "+243"],
  ["CK", "Cook Islands", "+682"],
  ["CR", "Costa Rica", "+506"],
  ["CI", "Côte d'Ivoire", "+225"],
  ["HR", "Croatia", "+385"],
  ["CU", "Cuba", "+53"],
  ["CW", "Curaçao", "+599"],
  ["CY", "Cyprus", "+357"],
  ["CZ", "Czechia", "+420"],
  ["DK", "Denmark", "+45"],
  ["DJ", "Djibouti", "+253"],
  ["DM", "Dominica", "+1767"],
  ["DO", "Dominican Republic", "+1809"],
  ["EC", "Ecuador", "+593"],
  ["EG", "Egypt", "+20"],
  ["SV", "El Salvador", "+503"],
  ["GQ", "Equatorial Guinea", "+240"],
  ["ER", "Eritrea", "+291"],
  ["EE", "Estonia", "+372"],
  ["SZ", "Eswatini", "+268"],
  ["ET", "Ethiopia", "+251"],
  ["FK", "Falkland Islands", "+500"],
  ["FO", "Faroe Islands", "+298"],
  ["FJ", "Fiji", "+679"],
  ["FI", "Finland", "+358"],
  ["FR", "France", "+33"],
  ["GF", "French Guiana", "+594"],
  ["PF", "French Polynesia", "+689"],
  ["GA", "Gabon", "+241"],
  ["GM", "Gambia", "+220"],
  ["GE", "Georgia", "+995"],
  ["DE", "Germany", "+49"],
  ["GH", "Ghana", "+233"],
  ["GI", "Gibraltar", "+350"],
  ["GR", "Greece", "+30"],
  ["GL", "Greenland", "+299"],
  ["GD", "Grenada", "+1473"],
  ["GP", "Guadeloupe", "+590"],
  ["GU", "Guam", "+1671"],
  ["GT", "Guatemala", "+502"],
  ["GG", "Guernsey", "+44"],
  ["GN", "Guinea", "+224"],
  ["GW", "Guinea-Bissau", "+245"],
  ["GY", "Guyana", "+592"],
  ["HT", "Haiti", "+509"],
  ["HN", "Honduras", "+504"],
  ["HK", "Hong Kong", "+852"],
  ["HU", "Hungary", "+36"],
  ["IS", "Iceland", "+354"],
  ["IN", "India", "+91"],
  ["ID", "Indonesia", "+62"],
  ["IR", "Iran", "+98"],
  ["IQ", "Iraq", "+964"],
  ["IE", "Ireland", "+353"],
  ["IM", "Isle of Man", "+44"],
  ["IL", "Israel", "+972"],
  ["IT", "Italy", "+39"],
  ["JM", "Jamaica", "+1876"],
  ["JP", "Japan", "+81"],
  ["JE", "Jersey", "+44"],
  ["JO", "Jordan", "+962"],
  ["KZ", "Kazakhstan", "+7"],
  ["KE", "Kenya", "+254"],
  ["KI", "Kiribati", "+686"],
  ["XK", "Kosovo", "+383"],
  ["KW", "Kuwait", "+965"],
  ["KG", "Kyrgyzstan", "+996"],
  ["LA", "Laos", "+856"],
  ["LV", "Latvia", "+371"],
  ["LB", "Lebanon", "+961"],
  ["LS", "Lesotho", "+266"],
  ["LR", "Liberia", "+231"],
  ["LY", "Libya", "+218"],
  ["LI", "Liechtenstein", "+423"],
  ["LT", "Lithuania", "+370"],
  ["LU", "Luxembourg", "+352"],
  ["MO", "Macao", "+853"],
  ["MG", "Madagascar", "+261"],
  ["MW", "Malawi", "+265"],
  ["MY", "Malaysia", "+60"],
  ["MV", "Maldives", "+960"],
  ["ML", "Mali", "+223"],
  ["MT", "Malta", "+356"],
  ["MH", "Marshall Islands", "+692"],
  ["MQ", "Martinique", "+596"],
  ["MR", "Mauritania", "+222"],
  ["MU", "Mauritius", "+230"],
  ["YT", "Mayotte", "+262"],
  ["MX", "Mexico", "+52"],
  ["FM", "Micronesia", "+691"],
  ["MD", "Moldova", "+373"],
  ["MC", "Monaco", "+377"],
  ["MN", "Mongolia", "+976"],
  ["ME", "Montenegro", "+382"],
  ["MS", "Montserrat", "+1664"],
  ["MA", "Morocco", "+212"],
  ["MZ", "Mozambique", "+258"],
  ["MM", "Myanmar", "+95"],
  ["NA", "Namibia", "+264"],
  ["NR", "Nauru", "+674"],
  ["NP", "Nepal", "+977"],
  ["NL", "Netherlands", "+31"],
  ["NC", "New Caledonia", "+687"],
  ["NZ", "New Zealand", "+64"],
  ["NI", "Nicaragua", "+505"],
  ["NE", "Niger", "+227"],
  ["NG", "Nigeria", "+234"],
  ["NU", "Niue", "+683"],
  ["NF", "Norfolk Island", "+672"],
  ["KP", "North Korea", "+850"],
  ["MK", "North Macedonia", "+389"],
  ["MP", "Northern Mariana Islands", "+1670"],
  ["NO", "Norway", "+47"],
  ["OM", "Oman", "+968"],
  ["PK", "Pakistan", "+92"],
  ["PW", "Palau", "+680"],
  ["PS", "Palestine", "+970"],
  ["PA", "Panama", "+507"],
  ["PG", "Papua New Guinea", "+675"],
  ["PY", "Paraguay", "+595"],
  ["PE", "Peru", "+51"],
  ["PH", "Philippines", "+63"],
  ["PL", "Poland", "+48"],
  ["PT", "Portugal", "+351"],
  ["PR", "Puerto Rico", "+1787"],
  ["QA", "Qatar", "+974"],
  ["RE", "Réunion", "+262"],
  ["RO", "Romania", "+40"],
  ["RU", "Russia", "+7"],
  ["RW", "Rwanda", "+250"],
  ["BL", "Saint Barthélemy", "+590"],
  ["SH", "Saint Helena", "+290"],
  ["KN", "Saint Kitts and Nevis", "+1869"],
  ["LC", "Saint Lucia", "+1758"],
  ["MF", "Saint Martin", "+590"],
  ["PM", "Saint Pierre and Miquelon", "+508"],
  ["VC", "Saint Vincent and the Grenadines", "+1784"],
  ["WS", "Samoa", "+685"],
  ["SM", "San Marino", "+378"],
  ["ST", "São Tomé and Príncipe", "+239"],
  ["SA", "Saudi Arabia", "+966"],
  ["SN", "Senegal", "+221"],
  ["RS", "Serbia", "+381"],
  ["SC", "Seychelles", "+248"],
  ["SL", "Sierra Leone", "+232"],
  ["SG", "Singapore", "+65"],
  ["SX", "Sint Maarten", "+1721"],
  ["SK", "Slovakia", "+421"],
  ["SI", "Slovenia", "+386"],
  ["SB", "Solomon Islands", "+677"],
  ["SO", "Somalia", "+252"],
  ["ZA", "South Africa", "+27"],
  ["KR", "South Korea", "+82"],
  ["SS", "South Sudan", "+211"],
  ["ES", "Spain", "+34"],
  ["LK", "Sri Lanka", "+94"],
  ["SD", "Sudan", "+249"],
  ["SR", "Suriname", "+597"],
  ["SJ", "Svalbard and Jan Mayen", "+47"],
  ["SE", "Sweden", "+46"],
  ["CH", "Switzerland", "+41"],
  ["SY", "Syria", "+963"],
  ["TW", "Taiwan", "+886"],
  ["TJ", "Tajikistan", "+992"],
  ["TZ", "Tanzania", "+255"],
  ["TH", "Thailand", "+66"],
  ["TL", "Timor-Leste", "+670"],
  ["TG", "Togo", "+228"],
  ["TK", "Tokelau", "+690"],
  ["TO", "Tonga", "+676"],
  ["TT", "Trinidad and Tobago", "+1868"],
  ["TN", "Tunisia", "+216"],
  ["TR", "Türkiye", "+90"],
  ["TM", "Turkmenistan", "+993"],
  ["TC", "Turks and Caicos Islands", "+1649"],
  ["TV", "Tuvalu", "+688"],
  ["VI", "U.S. Virgin Islands", "+1340"],
  ["UG", "Uganda", "+256"],
  ["UA", "Ukraine", "+380"],
  ["AE", "United Arab Emirates", "+971"],
  ["GB", "United Kingdom", "+44"],
  ["US", "United States", "+1"],
  ["UY", "Uruguay", "+598"],
  ["UZ", "Uzbekistan", "+998"],
  ["VU", "Vanuatu", "+678"],
  ["VA", "Vatican City", "+379"],
  ["VE", "Venezuela", "+58"],
  ["VN", "Vietnam", "+84"],
  ["WF", "Wallis and Futuna", "+681"],
  ["EH", "Western Sahara", "+212"],
  ["YE", "Yemen", "+967"],
  ["ZM", "Zambia", "+260"],
  ["ZW", "Zimbabwe", "+263"],
];

const flagEmoji = (code) =>
  String.fromCodePoint(...[...code].map((ch) => 127397 + ch.charCodeAt(0)));

const COUNTRIES = COUNTRY_DATA.map(([code, name, dial]) => ({
  code,
  name,
  dial,
  flag: flagEmoji(code),
}));

const DEFAULT_COUNTRY = COUNTRIES.find((c) => c.code === 'US');

export default function LoginScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { login, loginWithGoogle, sendOtp, verifyOtp, completeOtpLogin, complete2faLogin } = useAuth();

  // 'phone' | 'email'
  const [mode, setMode] = useState('phone');
  // phone mode only: 'identifier' (phone field) -> 'password' -> 'otp'
  const [step, setStep] = useState('identifier');
  const [otpPhone, setOtpPhone] = useState('');

  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [requires2fa, setRequires2fa] = useState(false);
  const [twoFaTicket, setTwoFaTicket] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const [googleLoading, setGoogleLoading] = useState(false);

  // Resolve the Google client ID up front so the button reacts instantly on tap.
  useEffect(() => {
    resolveGoogleClientId().catch(() => {});
  }, []);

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

  const phoneDigits = phone.replace(/\D/g, '').replace(/^0+/, '');
  const fullPhone = `${country.dial}${phoneDigits}`;
  const phoneValid = phoneDigits.length >= 7;
  const identifier = mode === 'phone' ? fullPhone : email.trim();

  const switchMode = (next) => {
    setMode(next);
    setStep('identifier');
    setPassword('');
    setTotpCode('');
    setRequires2fa(false);
    setTwoFaTicket('');
    setOtpPhone('');
    setError('');
  };

  const handleBack = () => {
    if (step === '2fa') {
      setTwoFaTicket('');
      setTotpCode('');
      setStep('identifier');
      setError('');
      return;
    }
    if (mode === 'phone' && step === 'otp') {
      setStep('password');
      setError('');
      return;
    }
    if (mode === 'phone' && step === 'password') {
      setStep('identifier');
      setPassword('');
      setError('');
      return;
    }
    if (mode === 'email') {
      switchMode('phone');
      return;
    }
    router.back();
  };

  const handlePhoneContinue = () => {
    if (!phoneValid) return;
    setError('');
    setStep('password');
  };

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
      const { email: savedId, password: savedPassword } = JSON.parse(creds);
      setLoading(true);
      const res = await login(savedId, savedPassword);
      setLoading(false);
      if (res.success) {
        router.replace('/(tabs)');
      } else if (res.requiresOtp) {
        if (savedId.startsWith('+')) setMode('phone');
        else setMode('email');
        setStep('otp');
        setOtpPhone(savedId);
        setError('');
      } else if (res.requires2fa) {
        if (savedId.startsWith('+')) setMode('phone');
        else setMode('email');
        setStep('password');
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

  const handleTwoFaSubmit = async () => {
    if (totpCode.length !== 6 || loading) return;
    setError('');
    setLoading(true);
    try {
      const res = await complete2faLogin(twoFaTicket, totpCode);
      if (res.success) {
        router.replace('/(tabs)');
      } else {
        setError(res.message || 'That Authenticator code is not correct.');
        setTotpCode('');
      }
    } catch (_e) {
      setError('Could not check the code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async () => {
    if (twoFaTicket) {
      await handleTwoFaSubmit();
      return;
    }
    if (mode === 'email' && !email.trim()) {
      setError('Please enter your email');
      return;
    }
    if (!password) {
      setError('Please enter your password');
      return;
    }
    if (requires2fa && !totpCode) {
      setError('Please enter your 2FA code');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await login(identifier, password, requires2fa ? totpCode : '');
      if (res.success) {
        if (biometricAvailable) {
          SecureStore.setItemAsync(
            'biometric_creds',
            JSON.stringify({ email: identifier, password })
          ).catch(() => {});
          setHasBiometricCreds(true);
        }
        router.replace('/(tabs)');
      } else if (res.requiresOtp) {
        // Password accepted. Send the WhatsApp code now and show the code step.
        // If the send fails, stay on the password step and show the reason.
        const targetPhone = identifier;
        setOtpPhone(targetPhone);
        const sent = await sendOtp(targetPhone, 'login');
        if (sent.success) {
          setStep('otp');
          setError('');
        } else {
          setError(sent.message || 'Could not send the code. Please try again.');
        }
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

  const handleGoogle = async () => {
    if (typeof loginWithGoogle !== 'function') {
      Alert.alert('Google sign-in', 'Google sign-in is not set up yet.');
      return;
    }
    setError('');
    setGoogleLoading(true);
    try {
      // Native Google Sign-In: the signed ID token is exchanged for a session
      // by the backend.
      const res = await loginWithGoogle();
      if (res?.success) {
        router.replace('/(tabs)');
      } else if (res?.requires2fa && res?.ticket) {
        // Google proved the account. The Authenticator code is still needed.
        setMode('email');
        setStep('2fa');
        setRequires2fa(false);
        setTwoFaTicket(res.ticket);
        setTotpCode('');
        setError('');
      } else if (res?.message) {
        setError(res.message);
      }
    } catch (_e) {
      setError('Google sign-in failed. Please try again.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const showPasswordFields = (mode === 'email' || step === 'password') && step !== '2fa';
  const showOtpStep = step === 'otp';
  const show2faStep = step === '2fa';

  const handleVerifyLoginOtp = async (code) => {
    const res = await verifyOtp(otpPhone || identifier, 'login', code);
    if (!res?.success) {
      return { success: false, message: res?.message || 'That code is not correct.' };
    }
    const ticket = res.data?.loginTicket;
    if (!ticket) {
      return { success: false, message: 'Verification expired. Please sign in again.' };
    }
    const done = await completeOtpLogin(ticket);
    if (!done?.success && done?.requires2fa && done?.ticket) {
      // The SMS code was right; the Authenticator code comes next.
      setTwoFaTicket(done.ticket);
      setRequires2fa(false);
      setTotpCode('');
      setStep('2fa');
      setError('');
      return { success: true };
    }
    if (done?.success) {
      if (biometricAvailable) {
        SecureStore.setItemAsync(
          'biometric_creds',
          JSON.stringify({ email: identifier, password })
        ).catch(() => {});
        setHasBiometricCreds(true);
      }
      router.replace('/(tabs)');
      return { success: true };
    }
    return { success: false, message: done?.message || 'Verification expired. Please sign in again.' };
  };

  const handleResendLoginOtp = async () => sendOtp(otpPhone || identifier, 'login');
  const title = 'Welcome back';
  const subtitle =
    mode === 'email'
      ? 'Enter the email address associated with your account'
      : step === 'otp'
        ? 'Confirm it is you with the SMS code'
        : step === '2fa'
          ? 'Enter the code from your Authenticator app'
          : step === 'password'
          ? 'Enter your password to continue'
          : 'Enter the phone number associated with your account';

  const fieldBg = colors.cardSecondary || colors.card;
  const primaryDisabled = mode === 'phone' && step === 'identifier' && !phoneValid;

  const pillBtn = (children, onPress, extra) => (
    <TouchableOpacity
      style={[styles.altBtn, { backgroundColor: colors.card }, extra]}
      onPress={onPress}
      disabled={loading}
      activeOpacity={0.85}
    >
      {children}
    </TouchableOpacity>
  );

  const countryList = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return COUNTRIES;
    return COUNTRIES.filter((c) => `${c.name} ${c.dial} ${c.code}`.toLowerCase().includes(q));
  }, [countrySearch]);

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
            <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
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

            {/* Phone mode, step 2: show which number is being used */}
            {mode === 'phone' && step === 'password' ? (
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

            {/* Password (after phone is entered, or in email mode) */}
            {showPasswordFields ? (
              <View style={[styles.fieldWrap, { backgroundColor: fieldBg }]}>
                <Lock size={18} color={colors.textSecondary} style={styles.fieldIcon} />
                <TextInput
                  style={[styles.fieldInput, { color: colors.text }]}
                  placeholder="Password"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry
                  value={password}
                  onChangeText={setPassword}
                  autoFocus={mode === 'phone'}
                />
              </View>
            ) : null}

            {/* OTP step: shown after the password step when the account
                has a phone number and the code sender is configured. */}
            {showOtpStep ? (
              <OtpVerifyStep
                colors={colors}
                fieldBg={fieldBg}
                phoneLabel={otpPhone || fullPhone}
                onVerify={handleVerifyLoginOtp}
                onResend={handleResendLoginOtp}
                onCodeChange={() => setError('')}
              />
            ) : null}

            {show2faStep ? (
              <View style={{ gap: 12 }}>
                <Text style={{ fontSize: 14, lineHeight: 20, color: colors.textSecondary }}>
                  Your account uses Google Authenticator. Open the app and enter the 6-digit code it shows.
                </Text>
                <View style={[styles.fieldWrap, { backgroundColor: fieldBg }]}>
                  <Lock size={18} color={colors.textSecondary} style={styles.fieldIcon} />
                  <TextInput
                    style={[styles.fieldInput, { color: colors.text }]}
                    placeholder="123456"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="number-pad"
                    value={totpCode}
                    onChangeText={setTotpCode}
                    maxLength={6}
                    autoFocus
                  />
                </View>
                <TouchableOpacity
                  style={[
                    styles.primaryBtn,
                    {
                      backgroundColor: totpCode.length === 6 ? colors.primary : colors.card,
                      opacity: loading ? 0.7 : 1,
                    },
                  ]}
                  onPress={handleTwoFaSubmit}
                  disabled={loading || totpCode.length !== 6}
                  activeOpacity={0.85}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text
                      style={[
                        styles.primaryText,
                        { color: totpCode.length === 6 ? '#FFFFFF' : colors.textSecondary },
                      ]}
                    >
                      Verify code
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            ) : null}

            {showPasswordFields && requires2fa ? (
              <View style={[styles.fieldWrap, { backgroundColor: fieldBg }]}>
                <Lock size={18} color={colors.textSecondary} style={styles.fieldIcon} />
                <TextInput
                  style={[styles.fieldInput, { color: colors.text }]}
                  placeholder="2FA code (Google Authenticator)"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="number-pad"
                  value={totpCode}
                  onChangeText={setTotpCode}
                  maxLength={6}
                />
              </View>
            ) : null}

            {mode === 'phone' && step === 'identifier' ? (
              <TouchableOpacity onPress={() => switchMode('email')} activeOpacity={0.7}>
                <Text style={[styles.lostLink, { color: colors.text }]}>
                  Lost access to my phone number
                </Text>
              </TouchableOpacity>
            ) : null}

            {/* Primary action (hidden on the OTP step; OtpVerifyStep has its own button) */}
            {showOtpStep || show2faStep ? null : (
            <TouchableOpacity
              style={[
                styles.primaryBtn,
                {
                  backgroundColor: primaryDisabled ? colors.card : colors.primary,
                  opacity: primaryDisabled ? 0.7 : 1,
                },
              ]}
              onPress={mode === 'phone' && step === 'identifier' ? handlePhoneContinue : handleLogin}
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
                  {showPasswordFields ? 'Sign In' : 'Continue'}
                </Text>
              )}
            </TouchableOpacity>
            )}

            {/* Alternatives (hidden on the password step) */}
            {(mode === 'email' || step === 'identifier') && !show2faStep ? (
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

                {/* Official Google button — starts the OAuth flow on the backend. */}
                <GoogleSignInButton
                  onPress={handleGoogle}
                  disabled={loading}
                  loading={googleLoading}
                />

                {biometricAvailable && hasBiometricCreds
                  ? pillBtn(
                      <>
                        <Fingerprint size={20} color={colors.primary} />
                        <Text style={[styles.altText, { color: colors.text }]}>
                          Sign in with {biometricType}
                        </Text>
                      </>,
                      handleBiometricLogin
                    )
                  : null}
              </>
            ) : null}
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
              style={[styles.searchInput, { backgroundColor: colors.cardSecondary || colors.background, color: colors.text }]}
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

  lostLink: { fontSize: 14, fontWeight: '500', marginTop: 6, marginBottom: 10 },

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