import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Modal,
  RefreshControl,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Lock,
  Unlock,
  Plus,
  ShieldCheck,
  Eye,
  EyeOff,
  Globe,
  CreditCard,
  Trash2,
  X,
  Copy,
  Check,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { storage } from '../../utils/storage';
import { cardService } from '../../services/dashboardService';
import { walletService } from '../../services/walletService';
import { supportService } from '../../services/supportService';
import {
  CARDHOLDER_AGREEMENT,
  CARDHOLDER_INTRO,
  DEFAULT_SUPPORT_PHONE,
  withSupportPhone,
} from '../../content/terms';
import TopBar from '../../components/TopBar';

const FALLBACK_GRADIENT = ['#635BFF', '#3F2CD1'];
const TERMS_STORAGE_KEY = 'cards_terms_accepted_v2';

function cardGradient(card) {
  return Array.isArray(card?.colorGradient) && card.colorGradient.length === 2
    ? card.colorGradient
    : FALLBACK_GRADIENT;
}

export default function CardsScreen({ embedded = false } = {}) {
  const router = useRouter();
  const { colors } = useTheme();
  const { user, refreshUser } = useAuth();

  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busyCardId, setBusyCardId] = useState(null);
  const [search, setSearch] = useState('');
  const [detailsCard, setDetailsCard] = useState(null);
  const [showNumbers, setShowNumbers] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [termsVisible, setTermsVisible] = useState(false);
  const [termsChecked, setTermsChecked] = useState(false);
  const [supportPhone, setSupportPhone] = useState(DEFAULT_SUPPORT_PHONE);

  const load = useCallback(async () => {
    try {
      const res = await cardService.getCards();
      if (res?.success) {
        setCards(Array.isArray(res.data) ? res.data : []);
      } else {
        setCards([]);
      }
    } catch (error) {
      console.warn('Failed to load cards:', error?.message);
      setCards([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      if (isMounted) await load();
    })();
    refreshUser?.();
    return () => {
      isMounted = false;
    };
  }, [load, refreshUser]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };
  useEffect(() => {
    (async () => {
      const v = await storage.getItem(TERMS_STORAGE_KEY);
      if (v === '1') setTermsAccepted(true);
    })();
    // The agreement names the support number in several sections. Fetch the
    // live one (admin-configurable) so it matches the Support screen.
    (async () => {
      try {
        const res = await supportService.getPhone();
        const phone = res?.data?.phone;
        if (res?.success && phone) setSupportPhone(String(phone));
      } catch (_e) {
        // Keep the default number when the fetch fails.
      }
    })();
  }, []);

  // Agreement with the live support number substituted in. Recomputed only
  // when the fetched number changes.
  const agreement = React.useMemo(
    () => withSupportPhone(CARDHOLDER_AGREEMENT, supportPhone),
    [supportPhone]
  );

  const createCard = async () => {
    if (creating) return;

    // No money in the account: do not even open the terms. Check the live
    // wallet total first; the backend repeats this check on create.
    setCreating(true);
    let hasFunds = null;
    try {
      const res = await walletService.getWallets();
      const wallets = Array.isArray(res?.data?.wallets) ? res.data.wallets : null;
      if (wallets) {
        hasFunds = wallets.some(
          (w) =>
            Number(w?.minorUnits ?? Number(w?.balance || 0) * 100) > 0 &&
            (!w?.status || w.status === 'active')
        );
      }
    } catch (_e) {
      // Balance unknown: let the backend decide.
    }
    setCreating(false);

    if (hasFunds === false) {
      Alert.alert(
        'Add money first',
        'You need money in your account before you can create a card. Add funds to your wallet, then try again.',
        [
          { text: 'Not now', style: 'cancel' },
          { text: 'Add money', onPress: () => router.push('/(tabs)') },
        ]
      );
      return;
    }

    if (!termsAccepted) {
      setTermsChecked(false);
      setTermsVisible(true);
      return;
    }
    performCreateCard();
  };

  const performCreateCard = async () => {
    if (creating) return;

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
      setCards((prev) => [...prev, card]);
      Alert.alert(
        'Card created',
        `${card.brand || 'Visa'} card ending ${String(card.cardNumberMasked || '').slice(-4)} is ready to use.`
      );
      return;
    }

    if (res?.data?.needsFunds) {
      Alert.alert(
        'Add money first',
        res.message || 'Add money to your account before creating a card.',
        [
          { text: 'Not now', style: 'cancel' },
          { text: 'Add money', onPress: () => router.push('/(tabs)') },
        ]
      );
      return;
    }

    if (res?.data?.needsKyc) {
      Alert.alert('Verification required', res.message || 'Verify your identity first.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Verify identity', onPress: () => router.push('/kyc') },
      ]);
      return;
    }

    Alert.alert('Could not create card', res?.message || 'Please try again.');
  };

  const toggleFreeze = async (card) => {
    setBusyCardId(card.id);
    const res = await cardService.toggleFreeze(card.id);
    setBusyCardId(null);

    if (res?.success) {
      setCards((prev) =>
        prev.map((c) => (c.id === card.id ? { ...c, isFrozen: !c.isFrozen } : c))
      );
      setDetailsCard((prev) =>
        prev && prev.id === card.id ? { ...prev, isFrozen: !prev.isFrozen } : prev
      );
    } else {
      Alert.alert('Could not update card', res?.message || 'Please try again.');
    }
  };

  const confirmDelete = (card) => {
    Alert.alert(
      'Delete this card?',
      `${card.brand || 'Visa'} •••• ${String(card.cardNumberMasked || '').slice(-4)} will be removed permanently.`,
      [
        { text: 'Keep card', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setBusyCardId(card.id);
            const res = await cardService.deleteCard(card.id);
            setBusyCardId(null);
            if (res?.success) {
              setCards((prev) => prev.filter((c) => c.id !== card.id));
              setDetailsCard((prev) => (prev?.id === card.id ? null : prev));
            } else {
              Alert.alert('Could not delete card', res?.message || 'Please try again.');
            }
          },
        },
      ]
    );
  };

  const copyCardNumber = async (card) => {
    const value = String(card.fullCardNumber || '').replace(/\s+/g, '');
    if (!value) return;
    await Clipboard.setStringAsync(value);
    Alert.alert('Copied', 'Card number copied to the clipboard.');
  };

  const term = search.trim().toLowerCase();
  const visibleCards = cards.filter(
    (c) =>
      !term ||
      `${c.brand || ''} ${c.type || ''} ${c.cardholderName || ''}`.toLowerCase().includes(term)
  );

  const Container = embedded ? View : SafeAreaView;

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
          searchPlaceholder="Search your cards"
          actionIcon={Plus}
          actionLabel="Create a new card"
          onActionPress={createCard}
        />
      ) : (
        <View style={styles.header}>
          <TouchableOpacity
            style={[styles.newCardBtn, { backgroundColor: colors.primaryLight }]}
            onPress={createCard}
            disabled={creating}
            activeOpacity={0.8}
          >
            {creating ? <ActivityIndicator size="small" color={colors.primary} /> : null}
            <Text style={[styles.newCardText, { color: colors.primary }]}>
              {creating ? 'Creating…' : 'Get card'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      >
        {loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />
        ) : visibleCards.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={[styles.emptyIcon, { backgroundColor: colors.cardSecondary }]}>
              <CreditCard size={22} color={colors.textSecondary} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {term ? 'No cards match your search' : 'You have no cards yet'}
            </Text>
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              {term
                ? 'Try a different brand, type or cardholder name.'
                : 'Create your first virtual card to start spending from your balance.'}
            </Text>
            {!term ? (
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                onPress={createCard}
                disabled={creating}
                activeOpacity={0.85}
              >
                <Text style={styles.primaryBtnText}>{creating ? 'Creating…' : 'Create a card'}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
          visibleCards.map((card) => {
            const frozen = Boolean(card.isFrozen);
            const spend = Number(card.currentSpend) || 0;
            const limit = Number(card.monthlyLimit) || 5000;
            const usedPct = Math.min(Math.round((spend / limit) * 100), 100);
            const busy = busyCardId === card.id;

            return (
              <View key={card.id} style={styles.cardBlock}>
                <LinearGradient
                  colors={frozen ? ['#4B5060', '#22252E'] : cardGradient(card)}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.cardGraphic}
                >
                  <View style={styles.cardGraphicTop}>
                    <View style={styles.typeBadge}>
                      <CreditCard size={13} color="#FFFFFF" />
                      <Text style={styles.cardType}>{(card.type || 'Virtual').toUpperCase()}</Text>
                    </View>
                    <View style={styles.statusBadge}>
                      <Text style={styles.statusText}>{frozen ? 'FROZEN' : 'ACTIVE'}</Text>
                    </View>
                  </View>

                  <Text style={styles.cardNumber}>
                    {showNumbers
                      ? String(card.fullCardNumber || card.cardNumberMasked || '').trim()
                      : card.cardNumberMasked || '•••• •••• •••• ••••'}
                  </Text>

                  <View style={styles.cardGraphicBottom}>
                    <View>
                      <Text style={styles.cardMetaLabel}>CARDHOLDER</Text>
                      <Text style={styles.cardMetaValue}>{card.cardholderName || 'Cardholder'}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.cardMetaLabel}>EXPIRES / CVV</Text>
                      <Text style={styles.cardMetaValue}>
                        {card.expiry || '--/--'} · {showNumbers ? card.cvv || '•••' : '•••'}
                      </Text>
                    </View>
                  </View>
                </LinearGradient>

                <View style={[styles.spendTracker, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <View style={styles.spendTop}>
                    <Text style={[styles.spendLabel, { color: colors.textSecondary }]}>
                      Monthly limit used
                    </Text>
                    <Text style={[styles.spendValue, { color: colors.text }]}>
                      ${spend.toFixed(2)} / ${limit.toLocaleString()}
                    </Text>
                  </View>
                  <View style={styles.spendTrack}>
                    <View
                      style={[
                        styles.spendFill,
                        { width: `${usedPct}%`, backgroundColor: card.accentColor || colors.primary },
                      ]}
                    />
                  </View>
                </View>

                <View style={[styles.controls, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <TouchableOpacity style={styles.control} onPress={() => toggleFreeze(card)} activeOpacity={0.7}>
                    <View style={[styles.controlIcon, { backgroundColor: colors.cardSecondary }]}>
                      {busy ? (
                        <ActivityIndicator size="small" color={colors.primary} />
                      ) : frozen ? (
                        <Unlock size={18} color={colors.success} />
                      ) : (
                        <Lock size={18} color={colors.danger} />
                      )}
                    </View>
                    <Text style={[styles.controlLabel, { color: colors.text }]}>
                      {frozen ? 'Unfreeze' : 'Freeze'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.control}
                    onPress={() => {
                      setDetailsCard(card);
                      setShowNumbers(false);
                    }}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.controlIcon, { backgroundColor: colors.cardSecondary }]}>
                      <Eye size={18} color={colors.primary} />
                    </View>
                    <Text style={[styles.controlLabel, { color: colors.text }]}>Details</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.control}
                    onPress={() => setShowNumbers((prev) => !prev)}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.controlIcon, { backgroundColor: colors.cardSecondary }]}>
                      {showNumbers ? (
                        <EyeOff size={18} color={colors.primary} />
                      ) : (
                        <Globe size={18} color={colors.primary} />
                      )}
                    </View>
                    <Text style={[styles.controlLabel, { color: colors.text }]}>
                      {showNumbers ? 'Hide' : 'Show'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity style={styles.control} onPress={() => confirmDelete(card)} activeOpacity={0.7}>
                    <View style={[styles.controlIcon, { backgroundColor: colors.cardSecondary }]}>
                      <Trash2 size={18} color={colors.danger} />
                    </View>
                    <Text style={[styles.controlLabel, { color: colors.text }]}>Delete</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}

        <TouchableOpacity
          style={[styles.addCardRow, { borderColor: colors.border }]}
          onPress={createCard}
          disabled={creating}
          activeOpacity={0.8}
        >
          <Plus size={18} color={colors.primary} />
          <Text style={[styles.addCardText, { color: colors.primary }]}>
            {creating ? 'Creating a card…' : 'Create another virtual card'}
          </Text>
        </TouchableOpacity>

        <View style={[styles.notice, { backgroundColor: colors.cardSecondary }]}>
          <ShieldCheck size={20} color={colors.success} />
          <Text style={[styles.noticeText, { color: colors.textSecondary }]}>
            Freezing a card blocks every simulated merchant debit instantly. Card numbers and CVVs
            here are demo data, never real card details.
          </Text>
        </View>
      </ScrollView>

      {/* Card details sheet */}
      <Modal visible={!!detailsCard} transparent animationType="fade" onRequestClose={() => setDetailsCard(null)}>
        <View style={[styles.modalOverlay, { backgroundColor: colors.modalOverlay }]}>
          <View style={[styles.detailSheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.detailHeader}>
              <Text style={[styles.detailTitle, { color: colors.text }]}>
                {detailsCard?.brand || 'Visa'} · {(detailsCard?.type || 'Virtual')}
              </Text>
              <TouchableOpacity onPress={() => setDetailsCard(null)} hitSlop={10} accessibilityLabel="Close">
                <X size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={[styles.detailRow, { borderBottomColor: colors.borderSubtle }]}>
              <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>Card number</Text>
              <TouchableOpacity style={styles.detailValueRow} onPress={() => copyCardNumber(detailsCard)}>
                <Text style={[styles.detailValue, { color: colors.text }]} numberOfLines={1}>
                  {showNumbers
                    ? detailsCard?.fullCardNumber || detailsCard?.cardNumberMasked
                    : detailsCard?.cardNumberMasked}
                </Text>
                <Copy size={14} color={colors.primary} />
              </TouchableOpacity>
            </View>

            <View style={[styles.detailRow, { borderBottomColor: colors.borderSubtle }]}>
              <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>Expiry / CVV</Text>
              <Text style={[styles.detailValue, { color: colors.text }]}>
                {detailsCard?.expiry || '--/--'} · {showNumbers ? detailsCard?.cvv || '•••' : '•••'}
              </Text>
            </View>

            <View style={[styles.detailRow, { borderBottomColor: colors.borderSubtle }]}>
              <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>Cardholder</Text>
              <Text style={[styles.detailValue, { color: colors.text }]}>
                {detailsCard?.cardholderName || 'Cardholder'}
              </Text>
            </View>

            <View style={[styles.detailRow, { borderBottomColor: colors.borderSubtle }]}>
              <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>Status</Text>
              <Text style={[styles.detailValue, { color: detailsCard?.isFrozen ? colors.danger : colors.success }]}>
                {detailsCard?.isFrozen ? 'Frozen' : 'Active'}
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.secondaryBtn, { backgroundColor: colors.cardSecondary }]}
              onPress={() => setShowNumbers((prev) => !prev)}
              activeOpacity={0.85}
            >
              <Text style={[styles.secondaryBtnText, { color: colors.text }]}>
                {showNumbers ? 'Hide card details' : 'Reveal card details'}
              </Text>
            </TouchableOpacity>

            <View style={styles.detailActions}>
              <TouchableOpacity
                style={[styles.secondaryBtn, { backgroundColor: colors.primaryLight, flex: 1 }]}
                onPress={() => toggleFreeze(detailsCard)}
                activeOpacity={0.85}
              >
                <Text style={[styles.secondaryBtnText, { color: colors.primary }]}>
                  {detailsCard?.isFrozen ? 'Unfreeze card' : 'Freeze card'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.secondaryBtn, { backgroundColor: colors.dangerLight, flex: 1 }]}
                onPress={() => confirmDelete(detailsCard)}
                activeOpacity={0.85}
              >
                <Text style={[styles.secondaryBtnText, { color: colors.danger }]}>Delete card</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Terms & Conditions modal before card creation */}
      <Modal visible={termsVisible} transparent animationType="fade" onRequestClose={() => setTermsVisible(false)}>
        <View style={[styles.modalOverlay, { backgroundColor: colors.modalOverlay }]}>
          <View style={[styles.detailSheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.detailHeader}>
              <Text style={[styles.detailTitle, { color: colors.text }]}>Terms & Conditions</Text>
              <TouchableOpacity onPress={() => setTermsVisible(false)} hitSlop={10} accessibilityLabel="Close">
                <X size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.termsScroll} showsVerticalScrollIndicator>
              <Text style={[styles.termsDocTitle, { color: colors.text }]}>
                Revolut Prepaid Visa and Revolut Prepaid Mastercard Cardholder Agreement
              </Text>
              <Text style={[styles.termsIntro, { color: colors.text }]}>{CARDHOLDER_INTRO}</Text>
              {agreement.map((section) => (
                <View key={section.title} style={styles.termsSection}>
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>{section.title}</Text>
                  {Array.isArray(section.rows)
                    ? section.rows.map((row) => (
                        <Text key={row} style={[styles.sectionBody, styles.termsBullet, { color: colors.textSecondary }]}>
                          • {row}
                        </Text>
                      ))
                    : null}
                  {Array.isArray(section.bullets)
                    ? section.bullets.map((bullet) => (
                        <Text key={bullet} style={[styles.sectionBody, styles.termsBullet, { color: colors.textSecondary }]}>
                          • {bullet}
                        </Text>
                      ))
                    : null}
                  {section.body ? (
                    <Text style={[styles.sectionBody, { color: colors.textSecondary }]}>{section.body}</Text>
                  ) : null}
                </View>
              ))}
            </ScrollView>
            <TouchableOpacity
              style={styles.termsRow}
              onPress={() => setTermsChecked((v) => !v)}
              activeOpacity={0.8}
            >
              <View
                style={[
                  styles.termsBox,
                  { borderColor: termsChecked ? colors.primary : colors.border, backgroundColor: termsChecked ? colors.primary : 'transparent' },
                ]}
              >
                {termsChecked ? <Check size={12} color="#FFFFFF" strokeWidth={3.5} /> : null}
              </View>
              <Text style={[styles.termsText, { color: colors.textSecondary }]}>
                I have read and agree to the Cardholder Agreement. By opening an account I agree to our terms and conditions.
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.secondaryBtn, { backgroundColor: termsChecked ? colors.primary : colors.cardSecondary }]}
              disabled={!termsChecked}
              onPress={async () => {
                setTermsAccepted(true);
                await storage.setItem(TERMS_STORAGE_KEY, '1');
                setTermsVisible(false);
                performCreateCard();
              }}
              activeOpacity={0.85}
            >
              <Text style={[styles.secondaryBtnText, { color: termsChecked ? '#FFFFFF' : colors.textSecondary }]}>
                Accept and create card
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </Container>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  newCardBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
  },
  newCardText: { fontSize: 13, fontWeight: '700', lineHeight: 18 },
  content: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 40,
    gap: 26,
  },
  cardBlock: {
    gap: 14,
  },
  cardGraphic: {
    height: 202,
    borderRadius: 24,
    padding: 24,
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 6,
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
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  cardType: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.9,
    lineHeight: 14,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  statusText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 1,
    lineHeight: 14,
  },
  cardNumber: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '600',
    letterSpacing: 2.2,
    lineHeight: 28,
  },
  cardGraphicBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  cardMetaLabel: {
    color: 'rgba(255,255,255,0.65)',
    fontSize: 9.5,
    fontWeight: '600',
    letterSpacing: 0.8,
    lineHeight: 14,
  },
  cardMetaValue: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '600',
    marginTop: 4,
    lineHeight: 19,
  },
  spendTracker: {
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    gap: 10,
  },
  spendTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  spendLabel: { fontSize: 12.5, fontWeight: '500', lineHeight: 18 },
  spendValue: { fontSize: 12.5, fontWeight: '600', lineHeight: 18 },
  spendTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(148,163,184,0.28)',
    overflow: 'hidden',
  },
  spendFill: { height: '100%', borderRadius: 4 },
  controls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 16,
    paddingHorizontal: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  control: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
  },
  controlIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    lineHeight: 16,
    textAlign: 'center',
  },
  addCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  addCardText: { fontSize: 13.5, fontWeight: '700', lineHeight: 19 },
  emptyCard: {
    alignItems: 'center',
    gap: 12,
    padding: 26,
    borderRadius: 22,
    borderWidth: 1,
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', lineHeight: 22, textAlign: 'center' },
  emptyText: { fontSize: 12.5, lineHeight: 19, textAlign: 'center' },
  primaryBtn: {
    height: 46,
    paddingHorizontal: 22,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', lineHeight: 20 },
  notice: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    padding: 18,
    borderRadius: 18,
  },
  noticeText: { flex: 1, fontSize: 12, lineHeight: 19 },
  modalOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22,
  },
  detailSheet: {
    width: '100%',
    maxHeight: '90%',
    borderRadius: 24,
    borderWidth: 1,
    padding: 22,
    gap: 4,
  },
  detailHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  detailTitle: { fontSize: 17, fontWeight: '700', lineHeight: 24 },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  detailLabel: { fontSize: 12.5, fontWeight: '500', lineHeight: 18 },
  detailValueRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  detailValue: { fontSize: 13.5, fontWeight: '600', lineHeight: 19, textAlign: 'right' },
  secondaryBtn: {
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    marginTop: 10,
  },
  secondaryBtnText: { fontSize: 13, fontWeight: '700', lineHeight: 19 },
  detailActions: { flexDirection: 'row', gap: 10 },
  termsScroll: { maxHeight: 380 },
  termsDocTitle: { fontSize: 15, fontWeight: '700', lineHeight: 21, marginBottom: 8 },
  termsIntro: { fontSize: 12.5, fontWeight: '700', lineHeight: 19, marginBottom: 14 },
  termsSection: { marginBottom: 14 },
  sectionTitle: { fontSize: 13.5, fontWeight: '700', lineHeight: 19, marginBottom: 6 },
  sectionBody: { fontSize: 12.5, lineHeight: 19 },
  termsBullet: { marginBottom: 4 },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    marginBottom: 8,
  },
  termsBox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  termsText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },
});
