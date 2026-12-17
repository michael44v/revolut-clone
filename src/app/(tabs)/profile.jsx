import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
  Image,
  ActivityIndicator,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ShieldCheck,
  KeyRound,
  Lock,
  LockKeyhole,
  Moon,
  Sun,
  Smartphone,
  HelpCircle,
  LogOut,
  ChevronRight,
  ChevronDown,
  Sparkles,
  ScanFace,
  Bell,
  Camera,
  CreditCard,
  User,
  Phone,
} from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import * as ImagePicker from 'expo-image-picker';
import { authService, normalizeAvatarUrl } from '../../services/authService';
import { apiRequest } from '../../services/api';
import { biometricsService } from '../../utils/biometrics';
import { storage } from '../../utils/storage';
import { KycStatusBadge } from '../../components/KycBadge';
import TwoFactorSetupModal from '../../components/TwoFactorSetupModal';
import TopBar from '../../components/TopBar';

const BIOMETRICS_PREF_KEY = 'app_biometrics_enabled';
const THEME_MODES = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'System', icon: Smartphone },
];

function Section({ title, children, colors }) {
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>{title}</Text>
      <View style={[styles.sectionGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {children}
      </View>
    </View>
  );
}

function Row({ icon: Icon, iconColor, title, subtitle, right, onPress, first, colors, badge }) {
  const Wrapper = onPress ? TouchableOpacity : View;
  return (
    <Wrapper
      style={[styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={[styles.iconBox, { backgroundColor: colors.primaryLight }]}>
        <Icon size={18} color={iconColor || colors.primary} />
      </View>
      <View style={styles.rowText}>
        <View style={styles.rowTitleLine}>
          <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={1}>
            {title}
          </Text>
          {badge}
        </View>
        {subtitle ? (
          <Text style={[styles.rowSub, { color: colors.textSecondary }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </Wrapper>
  );
}

export default function ProfileScreen() {
  const router = useRouter();
  const { colors, themeMode, setThemeMode } = useTheme();
  const { user, isDemoUser, logout, updateUser } = useAuth();

  const [expanded, setExpanded] = useState(null); // 'name' | 'phone' | 'pin' | null
  const [biometricsEnabled, setBiometricsEnabled] = useState(false);
  const [biometricType, setBiometricType] = useState('Face ID');
  const [pushNotifsEnabled, setPushNotifsEnabled] = useState(true);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [twoFaEnabled, setTwoFaEnabled] = useState(false);
  const [twoFaSetupVisible, setTwoFaSetupVisible] = useState(false);
  const [twoFaCode, setTwoFaCode] = useState('');
  const [twoFaLoading, setTwoFaLoading] = useState(false);
  const [pinCode, setPinCode] = useState('');
  const [pinLoading, setPinLoading] = useState(false);
  const [hasPin, setHasPin] = useState(false);
  const [nameDraft, setNameDraft] = useState(null);
  const [savingName, setSavingName] = useState(false);
  const nameValue = nameDraft === null ? user?.name || '' : nameDraft;
  const [phoneDraft, setPhoneDraft] = useState(null);
  const [savingPhone, setSavingPhone] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const phoneValue = phoneDraft === null ? user?.phone || '' : phoneDraft;

  const toggle = (key) => setExpanded((prev) => (prev === key ? null : key));

  useEffect(() => {
    (async () => {
      const bioInfo = await biometricsService.isAvailable();
      setBiometricType(bioInfo.type);
      const savedBio = await storage.getItem(BIOMETRICS_PREF_KEY);
      if (savedBio !== null) setBiometricsEnabled(savedBio === 'true');
    })();
    (async () => {
      const res = await authService.get2faStatus();
      if (res?.success) setTwoFaEnabled(!!res.data?.enabled);
    })();
    (async () => {
      try {
        const res = await apiRequest('/auth/pin/status');
        if (res?.success) setHasPin(!!res.data?.hasPin);
      } catch (_e) {}
    })();
  }, []);

  const handleSaveName = async () => {
    const nextName = nameValue.trim();
    if (!nextName) {
      Alert.alert('Name required', 'Enter the name you want on your account.');
      return;
    }
    setSavingName(true);
    const res = await apiRequest('/users/update_profile', { method: 'POST', body: { name: nextName } });
    setSavingName(false);
    if (res?.success) {
      updateUser({ name: nextName });
      setNameDraft(nextName);
      setExpanded(null);
      Alert.alert('Saved', 'Your name has been updated.');
    } else {
      Alert.alert('Could not update name', res?.message || 'Please try again.');
    }
  };

  const handleSavePhone = async () => {
    const nextPhone = phoneValue.trim();
    const digits = nextPhone.replace(/\D/g, '');
    if (!nextPhone) {
      Alert.alert('Phone number required', 'Enter your number including the country code, e.g. +1 555 123 4567.');
      return;
    }
    if (digits.length < 7) {
      Alert.alert('Invalid number', 'Enter a valid phone number including the country code.');
      return;
    }
    setSavingPhone(true);
    const res = await apiRequest('/users/update_profile', { method: 'POST', body: { phone: nextPhone } });
    setSavingPhone(false);
    if (res?.success) {
      const saved = res.data?.phone || nextPhone;
      setPhoneDraft(saved);
      updateUser({ phone: saved });
      setExpanded(null);
      Alert.alert('Saved', 'Your phone number is saved. You can now sign in with it.');
    } else {
      Alert.alert('Could not save phone number', res?.message || 'Please try again.');
    }
  };

  const handleSavePin = async () => {
    setPinLoading(true);
    try {
      const res = await apiRequest('/auth/pin/setup', { method: 'POST', body: { pin: pinCode } });
      if (res?.success) {
        setHasPin(true);
        setPinCode('');
        setExpanded(null);
        Alert.alert('Success', 'Transaction PIN set.');
      } else {
        Alert.alert('Error', res?.message || 'Failed to set PIN');
      }
    } catch (_e) {
      Alert.alert('Error', 'Failed to set PIN');
    }
    setPinLoading(false);
  };

  const handleSavePassword = async () => {
    if (!currentPassword) {
      Alert.alert('Current password required', 'Enter your current password.');
      return;
    }
    if (newPassword.length < 6) {
      Alert.alert('Password too short', 'New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Passwords do not match', 'Re-enter the new password to confirm.');
      return;
    }
    setSavingPassword(true);
    try {
      const res = await authService.changePassword(currentPassword, newPassword);
      if (res?.success) {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setExpanded(null);
        Alert.alert('Saved', 'Your password has been changed.');
      } else {
        Alert.alert('Could not change password', res?.message || 'Please try again.');
      }
    } catch (_e) {
      Alert.alert('Could not change password', 'Please try again.');
    }
    setSavingPassword(false);
  };

  const handlePickAvatar = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission Needed', 'Please allow photo gallery access to upload a profile picture.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.6,
        base64: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setUploadingAvatar(true);

        const imagePayload = asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri;

        const cloudName = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME || 'dguvkirdr';
        const uploadPreset = process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET || 'futyApp';
        let uploadedUrl = null;
        if (cloudName && uploadPreset) {
          try {
            const formData = new FormData();
            formData.append('file', imagePayload);
            formData.append('upload_preset', uploadPreset);
            const uploadRes = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
              method: 'POST',
              body: formData,
            });
            const uploadData = await uploadRes.json();
            if (uploadData?.secure_url) uploadedUrl = uploadData.secure_url;
          } catch (_e) {
            uploadedUrl = null;
          }
        }

        const res = await authService.updateAvatar(uploadedUrl || imagePayload);
        setUploadingAvatar(false);

        if (res.success) {
          const newAvatar = normalizeAvatarUrl(res.data?.avatarUrl || uploadedUrl) || asset.uri;
          updateUser({ avatar: newAvatar });
          Alert.alert('Success', 'Profile picture updated successfully.');
        } else {
          updateUser({ avatar: uploadedUrl || asset.uri });
        }
      }
    } catch (_e) {
      setUploadingAvatar(false);
      Alert.alert('Error', 'Could not update profile picture.');
    }
  };

  const toggleBiometrics = async (val) => {
    if (val) {
      const auth = await biometricsService.authenticate(`Enable ${biometricType} for instant sign-in`);
      if (auth.success) {
        setBiometricsEnabled(true);
        await storage.setItem(BIOMETRICS_PREF_KEY, 'true');
      }
    } else {
      setBiometricsEnabled(false);
      await storage.setItem(BIOMETRICS_PREF_KEY, 'false');
    }
  };

  const handleDisable2fa = async () => {
    if (!twoFaCode.trim()) {
      Alert.alert('Enter code', 'Enter your current 2FA code below to disable.');
      return;
    }
    setTwoFaLoading(true);
    const res = await authService.disable2fa(twoFaCode.trim());
    setTwoFaLoading(false);
    if (res?.success) {
      setTwoFaEnabled(false);
      setTwoFaCode('');
      Alert.alert('Success', 'Two-factor authentication disabled.');
    } else {
      Alert.alert('Error', res?.message || 'Failed to disable 2FA');
    }
  };

  const handleLogout = () => {
    Alert.alert('Sign Out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out',
        style: 'destructive',
        onPress: async () => {
          await logout();
          router.replace('/(auth)/welcome');
        },
      },
    ]);
  };

  const displayName = user?.name || 'Alex Rivera';
  const displayEmail = user?.email || 'alex.rivera@example.com';
  const initial = displayName.charAt(0).toUpperCase();
  const kyc = user?.kycStatus;

  const chevron = (key) =>
    expanded === key ? (
      <ChevronDown size={18} color={colors.textSecondary} />
    ) : (
      <ChevronRight size={18} color={colors.textSecondary} />
    );

  const switchProps = { thumbColor: '#FFFFFF', trackColor: { false: '#D1D5DB', true: colors.primary } };
  const inputStyle = [styles.input, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border }];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <TopBar
        title="Profile & settings"
        showBack
        searchPlaceholder="Search settings"
        actionIcon={CreditCard}
        actionLabel="My cards"
        onActionPress={() => router.push('/(tabs)/cards')}
      />

      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Profile header */}
          <View style={styles.hero}>
            <TouchableOpacity onPress={handlePickAvatar} activeOpacity={0.8} disabled={uploadingAvatar}>
              {user?.avatar ? (
                <Image source={{ uri: user.avatar }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, styles.avatarPlaceholder, { backgroundColor: colors.primary }]}>
                  <Text style={styles.avatarInitial}>{initial}</Text>
                </View>
              )}
              <View style={[styles.cameraBadge, { backgroundColor: colors.primary, borderColor: colors.background }]}>
                {uploadingAvatar ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Camera size={14} color="#FFFFFF" />}
              </View>
            </TouchableOpacity>

            <Text style={[styles.heroName, { color: colors.text }]}>{displayName}</Text>
            <Text style={[styles.heroEmail, { color: colors.textSecondary }]}>{displayEmail}</Text>

            <View style={styles.heroBadges}>
              <View style={[styles.planBadge, { backgroundColor: colors.chip }]}>
                <Text style={[styles.planBadgeText, { color: colors.text }]}>
                  {user?.tier || (isDemoUser ? 'Metal Premium' : 'Standard')} plan
                </Text>
              </View>
              <KycStatusBadge status={kyc} />
              {isDemoUser ? (
                <View style={[styles.planBadge, styles.demoBadge, { backgroundColor: colors.primaryLight }]}>
                  <Sparkles size={10} color={colors.primary} />
                  <Text style={[styles.planBadgeText, { color: colors.primary }]}>Demo</Text>
                </View>
              ) : null}
            </View>
          </View>

          {/* Account */}
          <Section title="Account" colors={colors}>
            <Row
              first
              colors={colors}
              icon={User}
              title="Full name"
              subtitle={user?.name || 'Not set'}
              onPress={() => toggle('name')}
              right={chevron('name')}
            />
            {expanded === 'name' ? (
              <View style={styles.editor}>
                <Text style={[styles.helper, { color: colors.textSecondary }]}>
                  This name appears on your cards, transfers and profile.
                </Text>
                <TextInput
                  style={inputStyle}
                  value={nameValue}
                  onChangeText={setNameDraft}
                  placeholder="Your full name"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="words"
                />
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: colors.primary, opacity: savingName || !nameValue.trim() ? 0.6 : 1 }]}
                  disabled={savingName || !nameValue.trim()}
                  onPress={handleSaveName}
                >
                  <Text style={styles.actionBtnText}>{savingName ? 'Saving…' : 'Save name'}</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <Row
              colors={colors}
              icon={Phone}
              title="Phone number"
              subtitle={user?.phone || 'Add a number to sign in with it'}
              onPress={() => toggle('phone')}
              right={chevron('phone')}
            />
            {expanded === 'phone' ? (
              <View style={styles.editor}>
                <Text style={[styles.helper, { color: colors.textSecondary }]}>
                  Include the country code, e.g. +1 555 123 4567.
                </Text>
                <TextInput
                  style={inputStyle}
                  value={phoneValue}
                  onChangeText={setPhoneDraft}
                  placeholder="+1 555 123 4567"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                />
                <TouchableOpacity
                  style={[
                    styles.actionBtn,
                    {
                      backgroundColor: colors.primary,
                      opacity: savingPhone || phoneValue.trim() === (user?.phone || '') ? 0.6 : 1,
                    },
                  ]}
                  disabled={savingPhone || phoneValue.trim() === (user?.phone || '')}
                  onPress={handleSavePhone}
                >
                  <Text style={styles.actionBtnText}>
                    {savingPhone ? 'Saving…' : user?.phone ? 'Update phone number' : 'Add phone number'}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <Row
              colors={colors}
              icon={ShieldCheck}
              iconColor={kyc === 'verified' ? colors.success : colors.primary}
              title="Identity verification"
              badge={<KycStatusBadge status={kyc} />}
              subtitle={
                kyc === 'verified'
                  ? `${user?.tier || 'Standard'} plan — verified`
                  : kyc === 'pending'
                  ? 'Documents submitted — under review'
                  : 'Verify your ID to unlock transfers and cards'
              }
              onPress={() => router.push('/kyc')}
              right={<ChevronRight size={18} color={colors.textSecondary} />}
            />
          </Section>

          {/* Security */}
          <Section title="Security" colors={colors}>
            <Row
              first
              colors={colors}
              icon={LockKeyhole}
              title="Password"
              subtitle="Change your sign-in password"
              onPress={() => toggle('password')}
              right={chevron('password')}
            />
            {expanded === 'password' ? (
              <View style={styles.editor}>
                <Text style={[styles.helper, { color: colors.textSecondary }]}>
                  Enter your current password, then choose a new one.
                </Text>
                <TextInput
                  style={inputStyle}
                  placeholder="Current password"
                  placeholderTextColor={colors.textMuted}
                  value={currentPassword}
                  onChangeText={setCurrentPassword}
                  secureTextEntry
                  autoCapitalize="none"
                />
                <TextInput
                  style={inputStyle}
                  placeholder="New password (at least 6 characters)"
                  placeholderTextColor={colors.textMuted}
                  value={newPassword}
                  onChangeText={setNewPassword}
                  secureTextEntry
                  autoCapitalize="none"
                />
                <TextInput
                  style={inputStyle}
                  placeholder="Confirm new password"
                  placeholderTextColor={colors.textMuted}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  secureTextEntry
                  autoCapitalize="none"
                />
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: colors.primary, opacity: savingPassword || !currentPassword || newPassword.length < 6 ? 0.6 : 1 }]}
                  disabled={savingPassword || !currentPassword || newPassword.length < 6}
                  onPress={handleSavePassword}
                >
                  <Text style={styles.actionBtnText}>{savingPassword ? 'Saving…' : 'Change password'}</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <Row
              colors={colors}
              icon={ScanFace}
              title={biometricType}
              subtitle="Unlock the app with biometrics"
              right={<Switch value={biometricsEnabled} onValueChange={toggleBiometrics} {...switchProps} />}
            />

            <Row
              colors={colors}
              icon={KeyRound}
              title="Transaction PIN"
              subtitle={hasPin ? 'Set — required for transfers' : 'Not set — required for transfers'}
              onPress={() => toggle('pin')}
              right={chevron('pin')}
            />
            {expanded === 'pin' ? (
              <View style={styles.editor}>
                <Text style={[styles.helper, { color: colors.textSecondary }]}>
                  A 4–6 digit PIN to authorise transfers and crypto sends.
                </Text>
                <TextInput
                  style={inputStyle}
                  placeholder={hasPin ? 'Enter new PIN' : 'Enter 4–6 digit PIN'}
                  placeholderTextColor={colors.textMuted}
                  keyboardType="number-pad"
                  value={pinCode}
                  onChangeText={setPinCode}
                  maxLength={6}
                  secureTextEntry
                />
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: colors.primary, opacity: pinLoading || pinCode.length < 4 ? 0.6 : 1 }]}
                  disabled={pinLoading || pinCode.length < 4}
                  onPress={handleSavePin}
                >
                  <Text style={styles.actionBtnText}>{pinLoading ? 'Saving…' : hasPin ? 'Change PIN' : 'Set PIN'}</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <Row
              colors={colors}
              icon={Lock}
              title="Two-factor authentication"
              subtitle={twoFaEnabled ? 'Enabled with authenticator app' : 'Add a 6-digit code to logins and transfers'}
              right={
                <Switch
                  value={twoFaEnabled}
                  onValueChange={(val) => (val ? setTwoFaSetupVisible(true) : handleDisable2fa())}
                  {...switchProps}
                />
              }
            />
            {twoFaEnabled ? (
              <View style={styles.editor}>
                <Text style={[styles.helper, { color: colors.textSecondary }]}>
                  To turn off 2FA, enter a current code from your authenticator app.
                </Text>
                <TextInput
                  style={inputStyle}
                  placeholder="123456"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="number-pad"
                  value={twoFaCode}
                  onChangeText={setTwoFaCode}
                  maxLength={6}
                />
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: colors.dangerLight }]}
                  onPress={handleDisable2fa}
                  disabled={twoFaLoading}
                >
                  <Text style={[styles.actionBtnText, { color: colors.danger }]}>
                    {twoFaLoading ? 'Disabling…' : 'Disable 2FA'}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </Section>

          {/* Preferences */}
          <Section title="Preferences" colors={colors}>
            <View style={styles.themeBlock}>
              <Text style={[styles.rowTitle, { color: colors.text, marginBottom: 12 }]}>Appearance</Text>
              <View style={[styles.segment, { backgroundColor: colors.cardSecondary }]}>
                {THEME_MODES.map(({ id, label, icon: Icon }) => {
                  const active = themeMode === id;
                  return (
                    <TouchableOpacity
                      key={id}
                      style={[styles.segmentItem, active && { backgroundColor: colors.card, borderColor: colors.border }]}
                      onPress={() => setThemeMode(id)}
                      activeOpacity={0.8}
                    >
                      <Icon size={15} color={active ? colors.primary : colors.textSecondary} />
                      <Text style={[styles.segmentText, { color: active ? colors.text : colors.textSecondary }]}>
                        {label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <Row
              colors={colors}
              icon={Bell}
              title="Push notifications"
              right={<Switch value={pushNotifsEnabled} onValueChange={setPushNotifsEnabled} {...switchProps} />}
            />
          </Section>

          {/* Help */}
          <Section title="Help & more" colors={colors}>
            <Row
              first
              colors={colors}
              icon={HelpCircle}
              title="Support chat"
              subtitle="Get help from our AI assistant or an agent"
              onPress={() => router.push('/support')}
              right={<ChevronRight size={18} color={colors.textSecondary} />}
            />
            <Row
              colors={colors}
              icon={Sparkles}
              title="More features"
              onPress={() => router.push('/more')}
              right={<ChevronRight size={18} color={colors.textSecondary} />}
            />
          </Section>

          <TouchableOpacity
            style={[styles.logoutBtn, { backgroundColor: colors.dangerLight }]}
            onPress={handleLogout}
            activeOpacity={0.8}
          >
            <LogOut size={18} color={colors.danger} />
            <Text style={[styles.logoutBtnText, { color: colors.danger }]}>Log out</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      {twoFaSetupVisible ? (
        <TwoFactorSetupModal
          onClose={() => setTwoFaSetupVisible(false)}
          onEnabled={() => {
            setTwoFaEnabled(true);
            setTwoFaCode('');
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 48, gap: 28 },

  // Hero
  hero: { alignItems: 'center', paddingTop: 12 },
  avatar: { width: 88, height: 88, borderRadius: 44 },
  avatarPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { color: '#FFFFFF', fontSize: 32, fontWeight: '700' },
  cameraBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
  },
  heroName: { fontSize: 20, fontWeight: '700', marginTop: 14 },
  heroEmail: { fontSize: 13, marginTop: 4 },
  heroBadges: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 12 },
  planBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  planBadgeText: { fontSize: 11, fontWeight: '600' },
  demoBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },

  // Sections
  section: { gap: 10 },
  sectionHeading: { fontSize: 13, fontWeight: '600', paddingHorizontal: 4 },
  sectionGroup: { borderRadius: 18, borderWidth: 1, overflow: 'hidden' },

  // Rows
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, gap: 12, minHeight: 64 },
  iconBox: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: 2 },
  rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowTitle: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
  rowSub: { fontSize: 12, lineHeight: 17 },

  // Inline editors
  editor: { paddingHorizontal: 16, paddingBottom: 16, gap: 10 },
  helper: { fontSize: 12, lineHeight: 18 },
  input: { height: 48, borderRadius: 12, paddingHorizontal: 14, fontSize: 15, borderWidth: 1 },
  actionBtn: { height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  actionBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },

  // Appearance
  themeBlock: { padding: 16 },
  segment: { flexDirection: 'row', borderRadius: 12, padding: 4, gap: 4 },
  segmentItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  segmentText: { fontSize: 13, fontWeight: '600' },

  // Logout
  logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 52, borderRadius: 16 },
  logoutBtnText: { fontSize: 15, fontWeight: '600' },
});