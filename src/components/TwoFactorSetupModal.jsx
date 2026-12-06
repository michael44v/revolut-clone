import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  Platform,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { ChevronLeft, Copy, Check, ShieldCheck } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import { authService } from '../services/authService';

const STEPS = [
  'Install an authenticator app such as Google Authenticator or Binance Authenticator.',
  'Scan the QR code, or copy the secret key and paste it into the app.',
  'Type the current 6-digit code from the authenticator below.',
  'Tap “Enable 2FA”. You will be asked for a code on future logins and transfers.',
];

const AUTHENTICATOR_LOGO = require('../../assets/images/authenticator.webp');

export default function TwoFactorSetupModal({ onClose, onEnabled }) {
  const { colors } = useTheme();

  const [secret, setSecret] = useState('');
  const [otpauthUrl, setOtpauthUrl] = useState('');
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await authService.setup2fa();
      if (cancelled) return;
      if (res?.success && res.data?.secret) {
        setSecret(res.data.secret);
        setOtpauthUrl(res.data.otpauthUrl || '');
      } else {
        setError(res?.message || 'Could not start 2FA setup. Please try again.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const copySecret = async () => {
    if (!secret) return;
    try {
      await Clipboard.setStringAsync(secret);
      setCopied(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setTimeout(() => setCopied(false), 1800);
    } catch (_e) {
      setError('Could not copy the secret. Long-press the key to copy it manually.');
    }
  };

  const enableTwoFactor = async () => {
    const value = code.trim();
    if (value.length !== 6) return;
    setVerifying(true);
    setError('');
    const res = await authService.verify2fa(value);
    setVerifying(false);
    if (res?.success) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onEnabled?.();
      onClose?.();
    } else {
      setError(res?.message || 'That code is not valid. Check the app and try again.');
    }
  };

  const canEnable = code.trim().length === 6 && !verifying;

  return (
    <Modal visible transparent={false} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.backBtn} activeOpacity={0.7}>
            <ChevronLeft size={22} color={colors.text} />
            <Text style={[styles.backText, { color: colors.text }]}>Back</Text>
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>Authenticator setup</Text>
          <View style={styles.closeBtn} />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.brandRow}>
            <View style={styles.logoTile}>
              <Image
                source={AUTHENTICATOR_LOGO}
                style={styles.logoImage}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.brandTitle, { color: colors.text }]}>Authenticator app</Text>
              <Text style={[styles.brandSub, { color: colors.textSecondary }]}>
                Time-based one-time passwords (TOTP), refreshed every 30 seconds.
              </Text>
            </View>
          </View>

          {!secret && !error ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator color={colors.primary} />
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>Generating your secret key…</Text>
            </View>
          ) : null}

          {error ? (
            <View style={[styles.errorBox, { backgroundColor: colors.dangerLight }]}>
              <Text style={{ color: colors.danger, fontSize: 13, fontWeight: '600' }}>{error}</Text>
            </View>
          ) : null}

          {secret ? (
            <>
              <View style={[styles.qrCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.qrBox}>
                  {otpauthUrl ? (
                    <QRCode value={otpauthUrl} size={188} color="#111318" backgroundColor="#FFFFFF" />
                  ) : null}
                </View>
                <Text style={[styles.qrHint, { color: colors.textSecondary }]}>
                  Scan with Binance Authenticator
                </Text>
              </View>

              <Text style={[styles.label, { color: colors.textSecondary }]}>Secret key</Text>
              <View style={[styles.secretRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text
                  selectable
                  style={[styles.secretText, { color: colors.text }]}
                  numberOfLines={1}
                >
                  {secret}
                </Text>
                <TouchableOpacity
                  onPress={copySecret}
                  style={[styles.copyBtn, { backgroundColor: colors.primaryLight }]}
                  activeOpacity={0.7}
                >
                  {copied ? (
                    <Check size={16} color={colors.primary} />
                  ) : (
                    <Copy size={16} color={colors.primary} />
                  )}
                  <Text style={[styles.copyText, { color: colors.primary }]}>
                    {copied ? 'Copied' : 'Copy'}
                  </Text>
                </TouchableOpacity>
              </View>
              <Text style={[styles.helper, { color: colors.textMuted }]}>
                Keep this key private. Anyone with it can generate your codes.
              </Text>

              <Text style={[styles.label, { color: colors.textSecondary, marginTop: 18 }]}>
                6-digit code from the app
              </Text>
              <TextInput
                style={[
                  styles.input,
                  { backgroundColor: colors.card, color: colors.text, borderColor: colors.border },
                ]}
                placeholder="123456"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                value={code}
                onChangeText={(text) => setCode(text.replace(/[^0-9]/g, '').slice(0, 6))}
                maxLength={6}
              />

              <TouchableOpacity
                style={[
                  styles.enableBtn,
                  { backgroundColor: colors.primary, opacity: canEnable ? 1 : 0.45 },
                ]}
                onPress={enableTwoFactor}
                disabled={!canEnable}
                activeOpacity={0.8}
              >
                {verifying ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <ShieldCheck size={18} color="#FFFFFF" />
                    <Text style={styles.enableText}>Enable 2FA</Text>
                  </>
                )}
              </TouchableOpacity>
            </>
          ) : null}

          <Text style={[styles.stepsTitle, { color: colors.text }]}>How to set it up</Text>
          {STEPS.map((step, index) => (
            <View key={`step-${index}`} style={styles.stepRow}>
              <View style={[styles.stepBadge, { backgroundColor: colors.cardSecondary }]}>
                <Text style={[styles.stepNumber, { color: colors.text }]}>{index + 1}</Text>
              </View>
              <Text style={[styles.stepText, { color: colors.textSecondary }]}>{step}</Text>
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 6,
    paddingRight: 8,
    minWidth: 74,
  },
  backText: {
    fontSize: 15,
    fontWeight: '600',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  closeBtn: {
    minWidth: 74,
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 18,
  },
  logoTile: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoImage: {
    width: 52,
    height: 52,
  },
  brandTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  brandSub: {
    fontSize: 12,
    marginTop: 3,
    lineHeight: 16,
  },
  loadingBox: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 30,
  },
  errorBox: {
    padding: 14,
    borderRadius: 14,
    marginBottom: 14,
  },
  qrCard: {
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 20,
    paddingVertical: 18,
    marginBottom: 16,
  },
  qrBox: {
    backgroundColor: '#FFFFFF',
    padding: 10,
    borderRadius: 12,
  },
  qrHint: {
    fontSize: 12,
    marginTop: 10,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 6,
  },
  secretRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 10,
  },
  secretText: {
    flex: 1,
    fontSize: 14,
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
    letterSpacing: 1.2,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  copyText: {
    fontSize: 12,
    fontWeight: '700',
  },
  helper: {
    fontSize: 11,
    marginTop: 6,
    lineHeight: 15,
  },
  input: {
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 16,
    fontSize: 18,
    letterSpacing: 4,
  },
  enableBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 52,
    borderRadius: 16,
    marginTop: 14,
  },
  enableText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  stepsTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 26,
    marginBottom: 10,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 10,
  },
  stepBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumber: {
    fontSize: 11,
    fontWeight: '700',
  },
  stepText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
});
