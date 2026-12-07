import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Switch, Alert, Image, ActivityIndicator, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  Shield,
  ShieldCheck,
  Moon,
  Sun,
  Smartphone,
  HelpCircle,
  LogOut,
  ChevronRight,
  Sparkles,
  ScanFace,
  Bell,
  Camera,
  CreditCard,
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

export default function ProfileScreen() {
  const router = useRouter();
  const { colors, isDark, themeMode, setThemeMode } = useTheme();
  const { user, isDemoUser, logout, updateUser } = useAuth();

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
  const phoneValue = phoneDraft === null ? user?.phone || '' : phoneDraft;

  const handleSaveName = async () => {
    const nextName = nameValue.trim();
    if (!nextName) {
      Alert.alert('Name required', 'Enter the name you want on your account.');
      return;
    }
    setSavingName(true);
    const res = await apiRequest('/users/update_profile', {
      method: 'POST',
      body: { name: nextName },
    });
    setSavingName(false);

    if (res?.success) {
      updateUser({ name: nextName });
      setNameDraft(nextName);
      Alert.alert('Saved', 'Your name has been updated.');
    } else {
      Alert.alert('Could not update name', res?.message || 'Please try again.');
    }
  };

  useEffect(() => {
    async function checkBio() {
      const bioInfo = await biometricsService.isAvailable();
      setBiometricType(bioInfo.type);
      const savedBio = await storage.getItem(BIOMETRICS_PREF_KEY);
      if (savedBio !== null) {
        setBiometricsEnabled(savedBio === 'true');
      }
    }
    checkBio();
  }, []);

  useEffect(() => {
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
    const res = await apiRequest('/users/update_profile', {
      method: 'POST',
      body: { phone: nextPhone },
    });
    setSavingPhone(false);

    if (res?.success) {
      const saved = res.data?.phone || nextPhone;
      setPhoneDraft(saved);
      updateUser({ phone: saved });
      Alert.alert('Saved', 'Your phone number is saved. You can now sign in with it.');
    } else {
      Alert.alert('Could not save phone number', res?.message || 'Please try again.');
    }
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

        const imagePayload = asset.base64
          ? `data:image/jpeg;base64,${asset.base64}`
          : asset.uri;

        // Upload to Cloudinary when configured, then persist the resulting URL.
        const cloudName = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME || 'dguvkirdr';
        const uploadPreset = process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET || 'futyApp';
        let uploadedUrl = null;
        if (cloudName && uploadPreset) {
          try {
            const formData = new FormData();
            formData.append('file', imagePayload);
            formData.append('upload_preset', uploadPreset);
            const uploadRes = await fetch(
              `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
              { method: 'POST', body: formData }
            );
            const uploadData = await uploadRes.json();
            if (uploadData?.secure_url) uploadedUrl = uploadData.secure_url;
          } catch (_e) {
            uploadedUrl = null;
          }
        }

        // Persist to MySQL database via PHP API
        const res = await authService.updateAvatar(uploadedUrl || imagePayload);
        setUploadingAvatar(false);

        if (res.success) {
          const newAvatar = normalizeAvatarUrl(res.data?.avatarUrl || uploadedUrl) || asset.uri;
          updateUser({ avatar: newAvatar });
          Alert.alert('Success', 'Profile picture updated successfully.');
        } else {
          // Even if offline, update client preview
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
      Alert.alert('Enter code', 'Enter your current 2FA code to disable.');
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

  const handleLogout = async () => {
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

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* User Card with Interactive Avatar Changer */}
        <View style={[styles.userCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <TouchableOpacity
            style={styles.avatarTouchable}
            onPress={handlePickAvatar}
            activeOpacity={0.8}
            disabled={uploadingAvatar}
          >
            {user?.avatar ? (
              <Image source={{ uri: user.avatar }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatarPlaceholder, { backgroundColor: colors.primary }]}>
                <Text style={styles.avatarInitial}>{initial}</Text>
              </View>
            )}
            <View style={[styles.cameraBadge, { backgroundColor: colors.primary }]}>
              {uploadingAvatar ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Camera size={14} color="#FFFFFF" />
              )}
            </View>
          </TouchableOpacity>

          <View style={styles.userInfo}>
            <View style={styles.userTitleRow}>
              <Text style={[styles.userName, { color: colors.text }]}>{displayName}</Text>
              <KycStatusBadge status={user?.kycStatus} />
              {isDemoUser && (
                <View style={[styles.demoBadge, { backgroundColor: colors.primaryLight }]}>
                  <Sparkles size={10} color={colors.primary} />
                  <Text style={[styles.demoBadgeText, { color: colors.primary }]}>Demo</Text>
                </View>
              )}
            </View>
            <Text style={[styles.userEmail, { color: colors.textSecondary }]}>{displayEmail}</Text>
            <TouchableOpacity onPress={handlePickAvatar} style={{ marginTop: 2 }}>
              <Text style={[styles.changePhotoText, { color: colors.primary }]}>
                Tap avatar to change photo
              </Text>
            </TouchableOpacity>
            <View style={[styles.planBadge, { backgroundColor: colors.chip }]}>
              <Text style={[styles.planBadgeText, { color: colors.text }]}>
                {user?.tier || (isDemoUser ? 'Metal Premium' : 'Standard')} Plan
              </Text>
            </View>
          </View>
        </View>

        {/* Personal details */}
        <View style={styles.section}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>PERSONAL DETAILS</Text>
          <View style={[styles.sectionGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={{ padding: 16 }}>
              <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 10, lineHeight: 18 }}>
                This name appears on your cards, transfers and profile.
              </Text>
              <TextInput
                style={[styles.input, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border }]}
                value={nameValue}
                onChangeText={setNameDraft}
                placeholder="Your full name"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="words"
              />
              <TouchableOpacity
                style={[
                  styles.actionBtn,
                  {
                    backgroundColor: colors.primary,
                    marginTop: 10,
                    opacity: savingName || !nameValue.trim() ? 0.6 : 1,
                  },
                ]}
                disabled={savingName || !nameValue.trim()}
                onPress={handleSaveName}
              >
                <Text style={styles.actionBtnText}>{savingName ? 'Saving…' : 'Save name'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Phone number */}
        <View style={styles.section}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>PHONE NUMBER</Text>
          <View style={[styles.sectionGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={{ padding: 16 }}>
              <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 10, lineHeight: 18 }}>
                Add your phone number to sign in with it instead of your email. Use the country code,
                e.g. +1 555 123 4567.
              </Text>
              <TextInput
                style={[styles.input, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border }]}
                value={phoneValue}
                onChangeText={setPhoneDraft}
                placeholder="+1 555 123 4567"
                placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad"
                autoComplete="tel"
              />
              <Text style={{ color: colors.textSecondary, fontSize: 11.5, marginTop: 8, lineHeight: 17 }}>
                {user?.phone ? `Currently saved: ${user.phone}` : 'No phone number saved yet.'}
              </Text>
              <TouchableOpacity
                style={[
                  styles.actionBtn,
                  {
                    backgroundColor: colors.primary,
                    marginTop: 10,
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
          </View>
        </View>

        {/* Security & Biometrics Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>SECURITY & BIOMETRICS</Text>
          <View style={[styles.sectionGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.menuItem}>
              <View style={styles.menuLeft}>
                <View style={[styles.iconBox, { backgroundColor: colors.cardSecondary }]}>
                  <ScanFace size={18} color={colors.primary} />
                </View>
                <View>
                  <Text style={[styles.menuTitle, { color: colors.text }]}>{biometricType}</Text>
                  <Text style={[styles.menuSub, { color: colors.textSecondary }]}>
                    Unlock account securely
                  </Text>
                </View>
              </View>
              <Switch
                value={biometricsEnabled}
                onValueChange={toggleBiometrics}
                thumbColor="#FFFFFF"
                trackColor={{ false: '#D1D5DB', true: colors.primary }}
              />
            </View>

            <TouchableOpacity
              style={[styles.menuItem, { borderTopWidth: 1, borderTopColor: colors.borderSubtle }]}
              onPress={() => Alert.alert('Security & PIN', 'Passcode protection is currently set to 4-digit simulation PIN.')}
              activeOpacity={0.7}
            >
              <View style={styles.menuLeft}>
                <View style={[styles.iconBox, { backgroundColor: colors.cardSecondary }]}>
                  <Shield size={18} color={colors.primary} />
                </View>
                <Text style={[styles.menuTitle, { color: colors.text }]}>Security & PIN</Text>
              </View>
              <ChevronRight size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Transaction PIN */}
        <View style={styles.section}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>TRANSACTION PIN</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 8, lineHeight: 18 }}>
            A 4-6 digit PIN required to authorize transfers and crypto sends.
          </Text>
          <View style={[styles.sectionGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.menuItem}>
              <View style={styles.menuLeft}>
                <View style={[styles.iconBox, { backgroundColor: colors.cardSecondary }]}>
                  <Shield size={18} color={colors.primary} />
                </View>
                <View>
                  <Text style={[styles.menuTitle, { color: colors.text }]}>Transaction PIN</Text>
                  <Text style={[styles.menuSub, { color: colors.textSecondary }]}>
                    {hasPin ? 'Set — required for transfers' : 'Not set — tap to create'}
                  </Text>
                </View>
              </View>
            </View>
            <View style={{ padding: 16 }}>
              <TextInput
                style={[styles.input, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border }]}
                placeholder={hasPin ? 'Enter new PIN to change' : 'Enter 4-6 digit PIN'}
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                value={pinCode}
                onChangeText={setPinCode}
                maxLength={6}
                secureTextEntry
              />
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: colors.primary, marginTop: 10 }]}
                disabled={pinLoading || pinCode.length < 4}
                onPress={async () => {
                  setPinLoading(true);
                  try {
                    const res = await apiRequest('/auth/pin/setup', { method: 'POST', body: { pin: pinCode } });
                    if (res?.success) {
                      setHasPin(true);
                      setPinCode('');
                      Alert.alert('Success', 'Transaction PIN set.');
                    } else {
                      Alert.alert('Error', res?.message || 'Failed to set PIN');
                    }
                  } catch (_e) {
                    Alert.alert('Error', 'Failed to set PIN');
                  }
                  setPinLoading(false);
                }}
              >
                <Text style={styles.actionBtnText}>{pinLoading ? 'Saving...' : hasPin ? 'Change PIN' : 'Set PIN'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Two-Factor Authentication */}
        <View style={styles.section}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>TWO-FACTOR AUTHENTICATION</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 8, lineHeight: 18 }}>
            Protect logins and transfers with a 6-digit code from an authenticator app.
          </Text>
          <View style={[styles.sectionGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <TouchableOpacity
              style={styles.menuItem}
              activeOpacity={twoFaEnabled ? 1 : 0.7}
              onPress={() => {
                if (!twoFaEnabled) setTwoFaSetupVisible(true);
              }}
            >
              <View style={styles.menuLeft}>
                <View style={[styles.iconBox, { backgroundColor: colors.cardSecondary }]}>
                  <Shield size={18} color={colors.primary} />
                </View>
                <View>
                  <Text style={[styles.menuTitle, { color: colors.text }]}>Authenticator app</Text>
                  <Text style={[styles.menuSub, { color: colors.textSecondary }]}>
                    {twoFaEnabled ? 'Enabled' : 'Tap to scan the QR code and enable'}
                  </Text>
                </View>
              </View>
              <Switch
                value={twoFaEnabled}
                onValueChange={(val) => {
                  if (val) setTwoFaSetupVisible(true);
                  else handleDisable2fa();
                }}
                thumbColor="#FFFFFF"
                trackColor={{ false: '#D1D5DB', true: colors.primary }}
              />
            </TouchableOpacity>

            {twoFaEnabled ? (
              <View style={{ padding: 16 }}>
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 8 }}>
                  Enter a current code to disable 2FA.
                </Text>
                <TextInput
                  style={[styles.input, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border }]}
                  placeholder="123456"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numeric"
                  value={twoFaCode}
                  onChangeText={setTwoFaCode}
                  maxLength={6}
                />
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: colors.danger, marginTop: 10 }]}
                  onPress={handleDisable2fa}
                  disabled={twoFaLoading}
                >
                  <Text style={styles.actionBtnText}>{twoFaLoading ? 'Disabling...' : 'Disable 2FA'}</Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        </View>

        {/* KYC Verification */}
        <View style={styles.section}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>KYC VERIFICATION</Text>
          <View style={[styles.sectionGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => router.push('/kyc')}
              activeOpacity={0.7}
            >
              <View style={styles.menuLeft}>
                <View style={[styles.iconBox, { backgroundColor: colors.cardSecondary }]}>
                  <ShieldCheck
                    size={18}
                    color={user?.kycStatus === 'verified' ? colors.success : colors.primary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={[styles.menuTitle, { color: colors.text }]}>Identity verification</Text>
                    <KycStatusBadge status={user?.kycStatus} />
                  </View>
                  <Text style={[styles.menuSub, { color: colors.textSecondary }]}>
                    {user?.kycStatus === 'verified'
                      ? `${user?.tier || 'Standard'} plan — verified`
                      : user?.kycStatus === 'pending'
                      ? 'Documents submitted — under review'
                      : 'Verify your ID and selfie to unlock transfers and cards'}
                  </Text>
                </View>
              </View>
              <ChevronRight size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Preferences Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>PREFERENCES</Text>
          <View style={[styles.sectionGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.menuItem}>
              <View style={styles.menuLeft}>
                <View style={[styles.iconBox, { backgroundColor: colors.cardSecondary }]}>
                  {isDark ? (
                    <Moon size={18} color={colors.primary} />
                  ) : (
                    <Sun size={18} color={colors.primary} />
                  )}
                </View>
                <Text style={[styles.menuTitle, { color: colors.text }]}>Dark Theme</Text>
              </View>
              <Switch
                value={isDark}
                onValueChange={(val) => setThemeMode(val ? 'dark' : 'light')}
                thumbColor="#FFFFFF"
                trackColor={{ false: '#D1D5DB', true: colors.primary }}
              />
            </View>

            <TouchableOpacity
              style={[styles.menuItem, { borderTopWidth: 1, borderTopColor: colors.borderSubtle }]}
              onPress={() => {
                const modes = ['light', 'dark', 'system'];
                const nextIdx = (modes.indexOf(themeMode) + 1) % modes.length;
                setThemeMode(modes[nextIdx]);
              }}
              activeOpacity={0.7}
            >
              <View style={styles.menuLeft}>
                <View style={[styles.iconBox, { backgroundColor: colors.cardSecondary }]}>
                  <Smartphone size={18} color={colors.primary} />
                </View>
                <View>
                  <Text style={[styles.menuTitle, { color: colors.text }]}>Theme Mode</Text>
                  <Text style={[styles.menuSub, { color: colors.textSecondary }]}>
                    Current: {themeMode.toUpperCase()}
                  </Text>
                </View>
              </View>
              <ChevronRight size={18} color={colors.textSecondary} />
            </TouchableOpacity>

            <View style={[styles.menuItem, { borderTopWidth: 1, borderTopColor: colors.borderSubtle }]}>
              <View style={styles.menuLeft}>
                <View style={[styles.iconBox, { backgroundColor: colors.cardSecondary }]}>
                  <Bell size={18} color={colors.primary} />
                </View>
                <Text style={[styles.menuTitle, { color: colors.text }]}>Push Notifications</Text>
              </View>
              <Switch
                value={pushNotifsEnabled}
                onValueChange={setPushNotifsEnabled}
                thumbColor="#FFFFFF"
                trackColor={{ false: '#D1D5DB', true: colors.primary }}
              />
            </View>
          </View>
        </View>

        {/* Explore */}
        <View style={styles.section}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>EXPLORE</Text>
          <View style={[styles.sectionGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => router.push('/more')}
              activeOpacity={0.7}
            >
              <View style={styles.menuLeft}>
                <View style={[styles.iconBox, { backgroundColor: colors.cardSecondary }]}>
                  <Sparkles size={18} color={colors.primary} />
                </View>
                <Text style={[styles.menuTitle, { color: colors.text }]}>More features</Text>
              </View>
              <ChevronRight size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* System & Support */}
        <View style={styles.section}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>SYSTEM & ARCHITECTURE</Text>
          <View style={[styles.sectionGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() =>
                Alert.alert(
                  'About FinTech System',
                  'Revolut-inspired Fintech App.\nBackend: Procedural PHP 8.2+ with MySQLi prepared statements.\nDatabase: Double-entry ledger with integer minor units.'
                )
              }
              activeOpacity={0.7}
            >
              <View style={styles.menuLeft}>
                <View style={[styles.iconBox, { backgroundColor: colors.cardSecondary }]}>
                  <HelpCircle size={18} color={colors.primary} />
                </View>
                <Text style={[styles.menuTitle, { color: colors.text }]}>Database & Architecture</Text>
              </View>
              <ChevronRight size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Support */}
        <View style={styles.section}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>SUPPORT</Text>
          <View style={[styles.sectionGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => router.push('/support')}
              activeOpacity={0.7}
            >
              <View style={styles.menuLeft}>
                <View style={[styles.iconBox, { backgroundColor: colors.cardSecondary }]}>
                  <HelpCircle size={18} color={colors.primary} />
                </View>
                <Text style={[styles.menuTitle, { color: colors.text }]}>AI Support Chat</Text>
              </View>
              <ChevronRight size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Logout Button */}
        <TouchableOpacity
          style={[styles.logoutBtn, { backgroundColor: colors.dangerLight }]}
          onPress={handleLogout}
          activeOpacity={0.8}
        >
          <LogOut size={18} color={colors.danger} style={{ marginRight: 8 }} />
          <Text style={[styles.logoutBtnText, { color: colors.danger }]}>Log Out of Account</Text>
        </TouchableOpacity>
      </ScrollView>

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
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 40,
    gap: 20,
  },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 18,
    borderRadius: 20,
    borderWidth: 1,
    gap: 16,
  },
  avatarTouchable: {
    position: 'relative',
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
  },
  avatarPlaceholder: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '700',
  },
  cameraBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  userInfo: {
    flex: 1,
    gap: 4,
  },
  userTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  userName: {
    fontSize: 18,
    fontWeight: '700',
  },
  demoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  demoBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  userEmail: {
    fontSize: 13,
  },
  changePhotoText: {
    fontSize: 11,
    fontWeight: '600',
  },
  planBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    marginTop: 4,
  },
  planBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  section: {
    gap: 8,
  },
  sectionHeading: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  sectionGroup: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  menuItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  menuLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  menuSub: {
    fontSize: 12,
    marginTop: 1,
  },
  pill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 52,
    borderRadius: 16,
    marginTop: 10,
  },
  logoutBtnText: {
    fontSize: 15,
    fontWeight: '600',
  },
  input: {
    height: 50,
    borderRadius: 14,
    paddingHorizontal: 16,
    fontSize: 16,
    borderWidth: 1,
  },
  actionBtn: {
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
});
