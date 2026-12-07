import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Lock, Unlock, Plus, ShieldCheck, Eye, EyeOff, Globe, CreditCard } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { cardService } from '../../services/dashboardService';
import { financialStore } from '../../services/financialStore';
import TopBar from '../../components/TopBar';

export default function CardsScreen({ embedded = false } = {}) {
  const router = useRouter();
  const { colors } = useTheme();
  const { user, refreshUser } = useAuth();
  const [cards, setCards] = useState([]);
  const [showNumbers, setShowNumbers] = useState(false);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');

  const handleGetCard = async () => {
    if (creating) return;

    // Verification can be approved from the admin panel while the app is open,
    // so re-read the live profile before deciding the user is ineligible.
    let kycStatus = user?.kycStatus;
    if (kycStatus !== 'verified') {
      const profile = await refreshUser?.();
      kycStatus = profile?.kycStatus || kycStatus;
    }

    if (kycStatus !== 'verified') {
      router.push('/kyc');
      return;
    }

    setCreating(true);
    const res = await cardService.createCard();
    setCreating(false);

    if (res?.success && res?.data) {
      const card = res.data;
      setCards((prev) => [...(Array.isArray(prev) ? prev : []), card]);
      setShowNumbers(false);
      Alert.alert(
        'Virtual card created',
        `${card.brand} card ending ${String(card.cardNumberMasked || '').slice(-4)} is ready to use.`
      );
      return;
    }

    if (res?.data?.needsKyc) {
      Alert.alert(
        'Verification required',
        res.message || 'Verify your identity before creating a virtual card.',
        [
          { text: 'Not now', style: 'cancel' },
          { text: 'Verify identity', onPress: () => router.push('/kyc') },
        ]
      );
      return;
    }

    Alert.alert('Could not create card', res?.message || 'Please try again.');
  };

  useEffect(() => {
    refreshUser?.();
  }, [refreshUser]);

  useEffect(() => {
  let isMounted = true;

  async function load() {
    try {
      const res = await cardService.getCards();

      if (!isMounted) return;

      if (res?.success) {
        const cardList = Array.isArray(res.data)
          ? res.data
          : Array.isArray(res.data?.cards)
            ? res.data.cards
            : [];

        setCards(cardList);
      } else {
        setCards([]);
        console.warn('Failed to load cards:', res?.message);
      }
    } catch (error) {
      console.error('Card loading error:', error);

      if (isMounted) {
        setCards([]);
      }
    }
  }

  load();

  const unsubscribe = financialStore.subscribe(() => {
    if (isMounted) load();
  });

  return () => {
    isMounted = false;
    unsubscribe?.();
  };
}, []);

const toggleFreeze = async (cardId) => {
  const res = await cardService.toggleFreeze(cardId);

  if (res?.success) {
    setCards((prev) =>
      (Array.isArray(prev) ? prev : []).map((c) =>
        c.id === cardId
          ? { ...c, isFrozen: !c.isFrozen }
          : c
      )
    );
  }
};

  const Container = embedded ? View : SafeAreaView;
  const term = search.trim().toLowerCase();
  const visibleCards = (Array.isArray(cards) ? cards : []).filter(
    (c) =>
      !term ||
      `${c.brand || ''} ${c.type || ''} ${c.cardholderName || ''}`.toLowerCase().includes(term)
  );

  return (
    <Container
      style={[styles.container, { backgroundColor: colors.background }]}
      {...(embedded ? {} : { edges: ['top'] })}
    >
      {!embedded ? (
        <TopBar
          title="Cards"
          showBack
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search cards"
          actionIcon={Plus}
          actionLabel="Get a new card"
          onActionPress={handleGetCard}
        />
      ) : (
        <View style={styles.header}>
          <TouchableOpacity
            style={[styles.newCardBtn, { backgroundColor: colors.primaryLight }]}
            onPress={handleGetCard}
            disabled={creating}
            activeOpacity={0.8}
          >
            {creating ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : null}
            <Text style={[styles.newCardText, { color: colors.primary }]}>
              {creating ? 'Creating…' : 'Get Card'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {visibleCards.map((c) => (
          <View key={c.id} style={styles.cardSection}>
            <LinearGradient
              colors={c.isFrozen ? ['#3F4452', '#1E212A'] : c.colorGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.cardGraphic}
            >
              <View style={styles.cardGraphicTop}>
                <View style={styles.typeBadge}>
                  <CreditCard size={12} color="#FFFFFF" />
                  <Text style={styles.cardType}>{c.type.toUpperCase()}</Text>
                </View>
                <Text style={styles.cardBrand}>{c.brand}</Text>
              </View>

              <Text style={styles.cardNumber}>
                {showNumbers ? (c.fullCardNumber || '4892  3819  2019  4892') : c.cardNumberMasked}
              </Text>

              <View style={styles.cardGraphicBottom}>
                <View>
                  <Text style={styles.cardHolderLabel}>CARDHOLDER</Text>
                  <Text style={styles.cardHolderName}>{c.cardholderName}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.cardHolderLabel}>EXPIRES / CVV</Text>
                  <Text style={styles.cardExpiry}>
                    {c.expiry} • {showNumbers ? (c.cvv || '842') : '•••'}
                  </Text>
                </View>
              </View>
            </LinearGradient>

            {/* Spend limit tracking */}
            <View style={[styles.spendTracker, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.spendTrackerTop}>
                <Text style={[styles.spendLabel, { color: colors.textSecondary }]}>Monthly Limit Used</Text>
                <Text style={[styles.spendVal, { color: colors.text }]}>
                  ${c.currentSpend?.toFixed(2) || '0.00'} / ${c.monthlyLimit?.toLocaleString() || '5,000'}
                </Text>
              </View>
              <View style={styles.spendBarTrack}>
                <View
                  style={[
                    styles.spendBarFill,
                    {
                      width: `${Math.min(
                        Math.round(((c.currentSpend || 0) / (c.monthlyLimit || 5000)) * 100),
                        100
                      )}%`,
                      backgroundColor: c.accentColor || colors.primary,
                    },
                  ]}
                />
              </View>
            </View>

            <View style={[styles.controlsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <TouchableOpacity
                style={styles.controlItem}
                onPress={() => toggleFreeze(c.id)}
                activeOpacity={0.7}
              >
                <View style={[styles.controlIcon, { backgroundColor: colors.cardSecondary }]}>
                  {c.isFrozen ? (
                    <Unlock size={18} color={colors.success} />
                  ) : (
                    <Lock size={18} color={colors.danger} />
                  )}
                </View>
                <Text style={[styles.controlLabel, { color: colors.text }]}>
                  {c.isFrozen ? 'Unfreeze' : 'Freeze'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.controlItem}
                onPress={() => setShowNumbers(!showNumbers)}
                activeOpacity={0.7}
              >
                <View style={[styles.controlIcon, { backgroundColor: colors.cardSecondary }]}>
                  {showNumbers ? (
                    <EyeOff size={18} color={colors.primary} />
                  ) : (
                    <Eye size={18} color={colors.primary} />
                  )}
                </View>
                <Text style={[styles.controlLabel, { color: colors.text }]}>
                  {showNumbers ? 'Hide Details' : 'Show Details'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.controlItem}
                onPress={() =>
                  Alert.alert(
                    'Online Spending Protection',
                    'Dynamic 3D-Secure simulation is active. Disposable card numbers rotate immediately after payment completion.'
                  )
                }
                activeOpacity={0.7}
              >
                <View style={[styles.controlIcon, { backgroundColor: colors.cardSecondary }]}>
                  <Globe size={18} color={colors.primary} />
                </View>
                <Text style={[styles.controlLabel, { color: colors.text }]}>Security</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

        <View style={[styles.safetyNotice, { backgroundColor: colors.cardSecondary }]}>
          <ShieldCheck size={20} color={colors.success} />
          <Text style={[styles.safetyText, { color: colors.textSecondary }]}>
            All card numbers and CVVs are fictional simulation data. Instant freeze immediately blocks all simulated merchant debits.
          </Text>
        </View>
      </ScrollView>

    </Container>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  detailOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  detailCard: {
    width: '100%',
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    alignItems: 'center',
  },
  detailTitle: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  newCardBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  newCardText: {
    fontSize: 13,
    fontWeight: '600',
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 32,
    gap: 20,
  },
  cardSection: {
    gap: 12,
  },
  cardGraphic: {
    height: 195,
    borderRadius: 22,
    padding: 22,
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 5,
  },
  cardGraphicTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  cardType: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  cardBrand: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    fontStyle: 'italic',
  },
  cardNumber: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '600',
    letterSpacing: 2,
  },
  cardGraphicBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  cardHolderLabel: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  cardHolderName: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  cardExpiry: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  spendTracker: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    gap: 8,
  },
  spendTrackerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  spendLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  spendVal: {
    fontSize: 12,
    fontWeight: '600',
  },
  spendBarTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#E5E7EB',
    overflow: 'hidden',
  },
  spendBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  controlsCard: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 14,
    borderRadius: 18,
    borderWidth: 1,
  },
  controlItem: {
    alignItems: 'center',
    gap: 6,
  },
  controlIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  safetyNotice: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    padding: 16,
    borderRadius: 16,
    marginTop: 4,
  },
  safetyText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
  },
});
