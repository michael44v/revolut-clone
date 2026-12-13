import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

const VISA_BLUE = '#1A1F71';
const MC_RED = '#EB001B';
const MC_YELLOW = '#F79E1B';

/**
 * Work out the card network from the brand name, or from the first digit
 * of the card number when the brand is missing.
 * Returns 'visa', 'mastercard', 'amex' or ''.
 */
export function detectCardNetwork(card = {}) {
  const name = String(card.network || card.brand || card.scheme || '').toLowerCase();
  if (name.includes('master') || name === 'mc' || name.includes('maestro')) return 'mastercard';
  if (name.includes('visa')) return 'visa';
  if (name.includes('amex') || name.includes('american')) return 'amex';

  const digits = String(
    card.cardNumberMasked || card.number || card.fullCardNumber || ''
  ).replace(/\D/g, '');
  if (digits.startsWith('4')) return 'visa';
  if (digits.startsWith('5') || digits.startsWith('2')) return 'mastercard';
  if (digits.startsWith('3')) return 'amex';
  return '';
}

/**
 * Small network mark for a card.
 * `tone="light"` gives a white Visa wordmark for dark backgrounds.
 */
export default function CardNetworkLogo({ network, size = 18, tone = 'dark', style }) {
  const kind = String(network || '').toLowerCase();
  if (!kind) return null;

  const circle = Math.round(size * 0.85);

  if (kind === 'mastercard') {
    return (
      <View style={[styles.row, { height: circle }, style]} accessibilityLabel="Mastercard">
        <View
          style={[
            styles.circle,
            { width: circle, height: circle, borderRadius: circle / 2, backgroundColor: MC_RED },
          ]}
        />
        <View
          style={[
            styles.circle,
            {
              width: circle,
              height: circle,
              borderRadius: circle / 2,
              backgroundColor: MC_YELLOW,
              marginLeft: -Math.round(circle * 0.42),
            },
          ]}
        />
      </View>
    );
  }

  if (kind === 'amex') {
    return (
      <View
        style={[
          styles.amex,
          {
            height: circle,
            paddingHorizontal: Math.round(circle * 0.18),
            borderRadius: Math.round(circle * 0.15),
            backgroundColor: '#2E77BC',
          },
          style,
        ]}
        accessibilityLabel="American Express"
      >
        <Text style={[styles.amexText, { fontSize: Math.round(circle * 0.42) }]}>AMEX</Text>
      </View>
    );
  }

  if (kind === 'visa') {
    return (
      <Text
        style={[
          styles.visa,
          { fontSize: Math.round(size * 0.95), color: tone === 'light' ? '#FFFFFF' : VISA_BLUE },
          style,
        ]}
        accessibilityLabel="Visa"
      >
        VISA
      </Text>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  circle: {
    opacity: 0.95,
  },
  visa: {
    fontWeight: '900',
    fontStyle: 'italic',
    letterSpacing: 0.3,
  },
  amex: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  amexText: {
    color: '#FFFFFF',
    fontWeight: '800',
    letterSpacing: 0.4,
  },
});
