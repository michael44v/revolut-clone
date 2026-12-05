import React from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Check } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';

/** Large confirmation sheet shown after a transfer settles. */
export default function TransferSuccessModal({
  visible,
  amountLabel,
  recipient,
  reference,
  onDone,
}) {
  const { colors } = useTheme();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDone}>
      <View style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}>
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <View style={[styles.checkCircle, { backgroundColor: colors.successLight }]}>
            <Check size={44} color={colors.success} strokeWidth={3} />
          </View>

          <Text style={[styles.title, { color: colors.text }]}>Transfer complete</Text>
          {amountLabel ? (
            <Text style={[styles.amount, { color: colors.text }]}>{amountLabel}</Text>
          ) : null}
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Sent to {recipient || 'recipient'}
          </Text>

          <View style={[styles.details, { backgroundColor: colors.cardSecondary }]}>
            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>Status</Text>
              <Text style={[styles.detailValue, { color: colors.success }]}>Completed</Text>
            </View>
            {reference ? (
              <View style={styles.detailRow}>
                <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>Reference</Text>
                <Text style={[styles.detailValue, { color: colors.text }]} numberOfLines={1}>
                  {reference}
                </Text>
              </View>
            ) : null}
          </View>

          <TouchableOpacity
            style={[styles.doneBtn, { backgroundColor: colors.primary }]}
            onPress={onDone}
            activeOpacity={0.8}
          >
            <Text style={styles.doneText}>Done</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 32,
    paddingBottom: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 12,
  },
  checkCircle: {
    width: 92,
    height: 92,
    borderRadius: 46,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
  },
  amount: {
    fontSize: 34,
    fontWeight: '800',
    marginTop: 10,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13,
    marginTop: 4,
    marginBottom: 18,
  },
  details: {
    width: '100%',
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  detailLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  detailValue: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  doneBtn: {
    width: '100%',
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },
  doneText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
