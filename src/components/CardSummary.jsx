import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Plus, CreditCard } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';

const DEFAULT_GRADIENT = ['#635BFF', '#3F2CD1'];

/** Compact overview of the user's cards with an add-card shortcut. */
export default function CardSummary({
  title = 'My Cards',
  cards = [],
  loading = false,
  onAddCard,
  onCardPress,
}) {
  const { colors } = useTheme();
  const list = Array.isArray(cards) ? cards : [];

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        <TouchableOpacity
          style={[styles.addBtn, { backgroundColor: colors.primaryLight }]}
          onPress={onAddCard}
          activeOpacity={0.8}
        >
          <Plus size={15} color={colors.primary} />
          <Text style={[styles.addText, { color: colors.primary }]}>Add card</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator color={colors.primary} style={{ alignSelf: 'flex-start' }} />
      ) : list.length === 0 ? (
        <TouchableOpacity
          style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={onAddCard}
          activeOpacity={0.8}
        >
          <View style={[styles.emptyIcon, { backgroundColor: colors.cardSecondary }]}>
            <CreditCard size={20} color={colors.textSecondary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No cards yet</Text>
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              Add a card to start spending from your balance.
            </Text>
          </View>
          <Plus size={18} color={colors.primary} />
        </TouchableOpacity>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.list}
        >
          {list.map((card) => {
            const gradient = Array.isArray(card.colorGradient) && card.colorGradient.length === 2
              ? card.colorGradient
              : DEFAULT_GRADIENT;
            return (
              <TouchableOpacity
                key={card.id}
                activeOpacity={0.85}
                onPress={() => onCardPress?.(card)}
              >
                <LinearGradient
                  colors={card.isFrozen ? ['#3F4452', '#1E212A'] : gradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.tile}
                >
                  <View style={styles.tileTop}>
                    <Text style={styles.tileBrand}>{card.brand || 'VISA'}</Text>
                    <Text style={styles.tileType}>{(card.type || 'virtual').toUpperCase()}</Text>
                  </View>
                  <Text style={styles.tileNumber}>{card.cardNumberMasked || '•••• •••• •••• ••••'}</Text>
                  <Text style={styles.tileMeta}>
                    {card.cardholderName || 'Cardholder'} · {card.isFrozen ? 'Frozen' : 'Active'}
                  </Text>
                </LinearGradient>
              </TouchableOpacity>
            );
          })}
          {list.length > 0 ? (
            <TouchableOpacity
              style={[styles.addTile, { borderColor: colors.border }]}
              onPress={onAddCard}
              activeOpacity={0.8}
            >
              <Plus size={20} color={colors.primary} />
              <Text style={[styles.addTileText, { color: colors.primary }]}>Add card</Text>
            </TouchableOpacity>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 22,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  addText: {
    fontSize: 12,
    fontWeight: '700',
  },
  list: {
    paddingHorizontal: 20,
    gap: 12,
  },
  tile: {
    width: 230,
    height: 132,
    borderRadius: 18,
    padding: 16,
    justifyContent: 'space-between',
  },
  tileTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tileBrand: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    fontStyle: 'italic',
  },
  tileType: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  tileNumber: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 1.4,
  },
  tileMeta: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 10,
    fontWeight: '600',
  },
  addTile: {
    width: 96,
    height: 132,
    borderRadius: 18,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addTileText: {
    fontSize: 11,
    fontWeight: '700',
  },
  emptyCard: {
    marginHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
  },
  emptyIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  emptyText: {
    fontSize: 12,
    marginTop: 2,
  },
});
