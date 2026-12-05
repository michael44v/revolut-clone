import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Delete, X } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';

export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 6;

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
];

/**
 * Slide-up transaction PIN sheet.
 *
 * The PIN is controlled by the parent (`pin` / `onChangePin`) so it can be
 * cleared when the sheet opens or after a rejected attempt. The confirm button
 * stays disabled until the PIN is complete.
 */
export default function PinPadModal({
  visible,
  title = 'Enter Transaction PIN',
  subtitle,
  amountLabel,
  pin = '',
  onChangePin,
  onSubmit,
  onCancel,
  loading = false,
  error = '',
}) {
  const { colors } = useTheme();

  const complete = pin.length >= PIN_MIN_LENGTH;
  const slots = Math.max(PIN_MIN_LENGTH, pin.length);
  const canSubmit = complete && !loading;

  const pressDigit = (digit) => {
    if (loading || pin.length >= PIN_MAX_LENGTH) return;
    onChangePin?.(`${pin}${digit}`);
  };

  const pressBackspace = () => {
    if (loading || pin.length === 0) return;
    onChangePin?.(pin.slice(0, -1));
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <View style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}>
        <View style={[styles.sheet, { backgroundColor: colors.card }]}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
              {subtitle ? (
                <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{subtitle}</Text>
              ) : null}
            </View>
            <TouchableOpacity onPress={onCancel} style={styles.closeBtn} activeOpacity={0.7}>
              <X size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <View style={styles.dotsRow}>
            {Array.from({ length: slots }).map((_slot, index) => {
              const filled = index < pin.length;
              return (
                <View
                  key={`pin-slot-${index}`}
                  style={[
                    styles.dot,
                    {
                      backgroundColor: filled ? colors.primary : 'transparent',
                      borderColor: filled ? colors.primary : colors.border,
                    },
                  ]}
                />
              );
            })}
          </View>

          {error ? (
            <Text style={[styles.error, { color: colors.danger }]}>{error}</Text>
          ) : (
            <Text style={[styles.hint, { color: colors.textMuted }]}>
              {PIN_MIN_LENGTH}–{PIN_MAX_LENGTH} digits, same PIN you set in Profile.
            </Text>
          )}

          <View style={styles.keypad}>
            {KEYPAD_ROWS.map((row) => (
              <View key={`pad-row-${row[0]}`} style={styles.keyRow}>
                {row.map((digit) => (
                  <TouchableOpacity
                    key={`key-${digit}`}
                    style={[styles.key, { backgroundColor: colors.cardSecondary }]}
                    onPress={() => pressDigit(digit)}
                    activeOpacity={0.6}
                    disabled={loading}
                  >
                    <Text style={[styles.keyText, { color: colors.text }]}>{digit}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ))}

            <View style={styles.keyRow}>
              <View style={styles.key} />
              <TouchableOpacity
                style={[styles.key, { backgroundColor: colors.cardSecondary }]}
                onPress={() => pressDigit('0')}
                activeOpacity={0.6}
                disabled={loading}
              >
                <Text style={[styles.keyText, { color: colors.text }]}>0</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.key}
                onPress={pressBackspace}
                activeOpacity={0.6}
                disabled={loading || pin.length === 0}
              >
                <Delete size={24} color={pin.length === 0 ? colors.textMuted : colors.text} />
              </TouchableOpacity>
            </View>
          </View>

          <TouchableOpacity
            style={[
              styles.submitBtn,
              { backgroundColor: colors.primary, opacity: canSubmit ? 1 : 0.45 },
            ]}
            onPress={onSubmit}
            disabled={!canSubmit}
            activeOpacity={0.8}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.submitText}>
                {amountLabel ? `Send ${amountLabel}` : 'Send Money'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 22,
    paddingBottom: 34,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    marginTop: 4,
  },
  closeBtn: {
    padding: 4,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 14,
    marginTop: 6,
    marginBottom: 10,
  },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
  },
  hint: {
    textAlign: 'center',
    fontSize: 12,
    marginBottom: 14,
  },
  error: {
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 14,
  },
  keypad: {
    gap: 12,
  },
  keyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  key: {
    flex: 1,
    height: 58,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: {
    fontSize: 24,
    fontWeight: '600',
  },
  submitBtn: {
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
});
