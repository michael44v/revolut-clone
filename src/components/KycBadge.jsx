import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Check, Clock, ShieldAlert } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';

/**
 * Twitter-style blue verification tick shown next to a verified user's name.
 */
export function VerifiedBadge({ size = 16 }) {
  return (
    <View
      accessibilityLabel="Verified account"
      style={[
        styles.verified,
        { width: size, height: size, borderRadius: size / 2 },
      ]}
    >
      <Check size={Math.round(size * 0.62)} color="#FFFFFF" strokeWidth={4} />
    </View>
  );
}

/**
 * Status pill for accounts that are not verified yet:
 * "Unverified", "Pending" (submitted, under review) or "Rejected".
 */
export function KycStatusBadge({ status }) {
  const { colors } = useTheme();
  const normalized = String(status || 'unverified').toLowerCase();

  if (normalized === 'verified') {
    return <VerifiedBadge />;
  }

  const isPending = normalized === 'pending';
  const isRejected = normalized === 'rejected';
  const label = isPending ? 'Pending' : isRejected ? 'Rejected' : 'Unverified';
  const Icon = isPending ? Clock : ShieldAlert;
  const color = isRejected ? colors.danger : colors.warning;
  const backgroundColor = isRejected ? colors.dangerLight : colors.warningLight;

  return (
    <View style={[styles.pill, { backgroundColor }]}>
      <Icon size={10} color={color} strokeWidth={2.6} />
      <Text style={[styles.pillText, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  verified: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1D9BF0',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
  },
  pillText: {
    fontSize: 10,
    fontWeight: '700',
  },
});
