import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { ClipboardPaste, Copy, MessageSquare } from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';

const getClipboardString = async () => {
  try {
    return (await Clipboard.getStringAsync()) || '';
  } catch (_e) {
    return '';
  }
};

const setClipboardString = async (value) => {
  try {
    await Clipboard.setStringAsync(value);
    return true;
  } catch (_e) {
    return false;
  }
};

/**
 * Shared verification code step for login and registration.
 * Code arrives on WhatsApp (Wasender). Copy button copies the typed
 * code; Paste button fills the field from the clipboard (web + native).
 *
 * The backend owns all rules: 5-minute expiry, 5 wrong-try limit, 60s
 * resend cooldown. This component only shows the countdown from the
 * server values and forwards the code.
 *
 * Props:
 *   colors, fieldBg   theme values from the host screen
 *   phoneLabel        "+1 555..." shown to the user
 *   onVerify(code)    -> Promise<{success, message?, ticket?}>
 *   onResend()        -> Promise<{success, message?}>
 *   onCodeChange      optional, clears host screen error text
 */
export default function OtpVerifyStep({ colors, fieldBg, phoneLabel, onVerify, onResend, onCodeChange }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [cooldown, setCooldown] = useState(60);
  const [localError, setLocalError] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleChange = (text) => {
    const digits = text.replace(/\D/g, '').slice(0, 6);
    setCode(digits);
    if (localError) setLocalError('');
    if (onCodeChange) onCodeChange();
  };

  const handleVerify = async () => {
    if (code.length !== 6 || busy) return;
    setBusy(true);
    setLocalError('');
    try {
      const res = await onVerify(code);
      if (!res?.success) {
        setLocalError(res?.message || 'That code is not correct. Please try again.');
        setCode('');
        inputRef.current?.focus();
      }
    } catch (_e) {
      setLocalError('Could not check the code. Please check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const handlePaste = async () => {
    if (busy) return;
    const text = await getClipboardString();
    const digits = text.replace(/\D/g, '').slice(0, 6);
    if (!digits) {
      setLocalError('No code found in your clipboard. Copy the code first.');
      return;
    }
    setCode(digits);
    setLocalError('');
    if (onCodeChange) onCodeChange();
    inputRef.current?.focus();
  };

  const handleCopy = async () => {
    if (!code) return;
    const ok = await setClipboardString(code);
    setLocalError(ok ? '' : 'Could not copy the code. Select the code and copy it manually.');
    if (!ok) return;
    inputRef.current?.focus();
    inputRef.current?.setNativeProps?.({ selection: { start: 0, end: code.length } });
  };

  const handleResend = async () => {
    if (cooldown > 0 || resendBusy || busy) return;
    setResendBusy(true);
    setLocalError('');
    try {
      const res = await onResend();
      if (res?.success) {
        setCooldown(60);
        setCode('');
      } else {
        setLocalError(res?.message || 'Could not send a new code. Please try again.');
      }
    } catch (_e) {
      setLocalError('Could not send a new code. Please check your connection and try again.');
    } finally {
      setResendBusy(false);
    }
  };

  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginBottom: 12 }}>
        <MessageSquare size={18} color={colors.primary} />
        <Text style={{ flex: 1, fontSize: 14, lineHeight: 20, color: colors.textSecondary }}>
          We sent a 6-digit code on WhatsApp to {phoneLabel}. It expires in 5 minutes.
        </Text>
      </View>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          height: 54,
          borderRadius: 27,
          paddingHorizontal: 20,
          backgroundColor: fieldBg,
        }}
      >
        <TextInput
          ref={inputRef}
          style={{ flex: 1, fontSize: 18, letterSpacing: 4, color: colors.text }}
          placeholder="123456"
          placeholderTextColor={colors.textMuted}
          keyboardType="number-pad"
          value={code}
          onChangeText={handleChange}
          maxLength={6}
          autoFocus
          editable={!busy}
        />
      </View>

      {localError ? (
        <Text style={{ marginTop: 8, fontSize: 13, color: colors.danger }}>{localError}</Text>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 16, marginTop: 10 }}>
        <TouchableOpacity onPress={handlePaste} disabled={busy} activeOpacity={0.7} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <ClipboardPaste size={14} color={colors.primary} />
          <Text style={{ fontSize: 13, color: colors.primary }}>Paste code</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={handleCopy} disabled={!code || busy} activeOpacity={0.7} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, opacity: code ? 1 : 0.4 }}>
          <Copy size={14} color={colors.primary} />
          <Text style={{ fontSize: 13, color: colors.primary }}>Copy code</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        onPress={handleResend}
        disabled={cooldown > 0 || resendBusy || busy}
        activeOpacity={0.7}
        style={{ alignSelf: 'flex-start', marginTop: 4 }}
      >
        <Text style={{ fontSize: 14, fontWeight: '500', color: cooldown > 0 ? colors.textMuted : colors.primary }}>
          {resendBusy ? 'Sending…' : cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={{
          height: 54,
          borderRadius: 27,
          alignItems: 'center',
          justifyContent: 'center',
          marginTop: 14,
          backgroundColor: code.length === 6 ? colors.primary : colors.card,
          opacity: busy ? 0.7 : 1,
        }}
        onPress={handleVerify}
        disabled={busy || code.length !== 6}
        activeOpacity={0.85}
      >
        {busy ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text
            style={{
              fontSize: 16,
              fontWeight: '600',
              color: code.length === 6 ? '#FFFFFF' : colors.textSecondary,
            }}
          >
            Verify code
          </Text>
        )}
      </TouchableOpacity>
    </View>
  );
}
