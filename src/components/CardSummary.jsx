import React from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { ChevronRight, Plus } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import CardNetworkLogo, { detectCardNetwork } from './CardNetworkLogo';

/** Turn a hex theme color into a faint rgba string (falls back to the original color). */
const withAlpha = (color, alpha) => {
  if (typeof color === 'string' && color.startsWith('#')) {
    let hex = color.slice(1);
    if (hex.length === 3) {
      hex = hex.split('').map((c) => c + c).join('');
    }
    if (hex.length === 6) {
      const a = Math.round(alpha * 255).toString(16).padStart(2, '0');
      return `#${hex}${a}`;
    }
  }
  return color;
};

export default function CardSummary({
  title = 'Cards',
  cards = [],
  loading = false,
  onAddCard,
  onCardPress,
}) {
  const { colors, isDark } = useTheme();

  return (
    <View style={styles.section}>
      <TouchableOpacity
        style={styles.headerRow}
        onPress={onCardPress || onAddCard}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="Open cards"
      >
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        <ChevronRight size={15} color={colors.textSecondary} />
      </TouchableOpacity>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {loading
          ? [0, 1].map((i) => (
              <View key={i} style={styles.cardWrap}>
                <View
                  style={[
                    styles.card,
                    { backgroundColor: colors.cardSecondary, borderColor: withAlpha(colors.border, 0.25) },
                  ]}
                />
                <View style={[styles.labelPlaceholder, { backgroundColor: colors.cardSecondary }]} />
              </View>
            ))
          : cards.map((card, index) => {
              const rawNumber = card.cardNumberMasked || card.number || '';
              const last4 =
                card.last4 ||
                card.lastFour ||
                (String(rawNumber).replace(/\D/g, '').slice(-4) || '0000');
              const network = detectCardNetwork(card);
              const label = card.name || card.label || card.type || `Card ${index + 1}`;
              return (
                <TouchableOpacity
                  key={card.id || `${last4}-${index}`}
                  style={styles.cardWrap}
                  onPress={() => onCardPress?.(card)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Card ending ${last4}`}
                >
                  <View
                    style={[
                      styles.card,
                      { backgroundColor: colors.card, borderColor: withAlpha(colors.border, 0.3) },
                    ]}
                  >
                    <View style={styles.logoRow}>
                      <CardNetworkLogo network={network} size={16} tone={isDark ? 'light' : 'dark'} />
                    </View>
                    <Text style={[styles.cardNumber, { color: colors.text }]}>
                      ••{String(last4).slice(-4)}
                    </Text>
                  </View>
                  <Text style={[styles.cardLabel, { color: colors.text }]} numberOfLines={1}>
                    {label}
                  </Text>
                </TouchableOpacity>
              );
            })}

        <TouchableOpacity style={styles.cardWrap} onPress={onAddCard} activeOpacity={0.75}>
          <View style={[styles.card, styles.addCard, { borderColor: withAlpha(colors.border, 0.3) }]}>
            <Plus size={18} color={colors.text} />
          </View>
          <Text style={[styles.cardLabel, { color: colors.text }]}>Get card</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: 22,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  row: {
    paddingHorizontal: 20,
    gap: 10,
  },
  cardWrap: {
    width: 100,
    gap: 6,
  },
  card: {
    width: 100,
    height: 64,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 8,
    justifyContent: 'space-between',
  },
  addCard: {
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  logoRow: {
    height: 16,
    justifyContent: 'center',
  },
  cardNumber: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  cardLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  labelPlaceholder: {
    height: 11,
    borderRadius: 6,
    width: '70%',
  },
});