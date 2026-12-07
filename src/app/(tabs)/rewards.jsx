import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Hotel, Smartphone, Plane, Shield, Wallet, Gift, CreditCard, Sparkles } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { rewardsService } from '../../services/rewardsService';
import { transactionService } from '../../services/transactionService';
import { financialStore } from '../../services/financialStore';
import TopBar from '../../components/TopBar';
import FeatureGrid from '../../components/FeatureGrid';
import RecentTransactions from '../../components/RecentTransactions';

const FEATURES = [
  { id: 'hotels', label: 'Hotels', icon: Hotel },
  { id: 'esims', label: 'eSIMs', icon: Smartphone },
  { id: 'lounges', label: 'Lounges', icon: Plane },
  { id: 'insurance', label: 'Insurance', icon: Shield },
  { id: 'spend', label: 'Spend', icon: Wallet },
  { id: 'reward', label: 'Rewards', icon: Gift },
];

export default function RevPointsScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const [rewards, setRewards] = useState(null);
  const [offers, setOffers] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [redeeming, setRedeeming] = useState(false);

  const load = useCallback(async () => {
    const [balanceRes, offersRes, txRes] = await Promise.all([
      rewardsService.getBalance(),
      rewardsService.getOffers(),
      transactionService.getTransactions(20),
    ]);

    if (balanceRes?.success) setRewards(balanceRes.data?.rewards || null);
    setOffers(offersRes?.success ? offersRes.data?.offers || [] : []);

    if (txRes?.success) {
      const list = Array.isArray(txRes.data?.transactions) ? txRes.data.transactions : [];
      const sorted = [...list].sort((a, b) => {
        const ta = a?.timestamp ? new Date(a.timestamp).getTime() : 0;
        const tb = b?.timestamp ? new Date(b.timestamp).getTime() : 0;
        return tb - ta;
      });
      setTransactions(sorted);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      if (isMounted) await load();
    })();
    const unsubscribe = financialStore.subscribe(() => {
      if (isMounted) load();
    });
    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const openTravel = (id) => {
    router.push({
      pathname: '/travel',
      params: { tab: id === 'reward' ? 'rewards' : id },
    });
  };

  const redeem = async () => {
    const available = Number(rewards?.points_balance) || 0;
    if (available <= 0) {
      Alert.alert('Nothing to redeem', 'You have not collected any RevPoints yet.');
      return;
    }

    setRedeeming(true);
    const res = await rewardsService.redeem(available);
    setRedeeming(false);

    if (res?.success) {
      const amount = Number(res.data?.amount ?? available / 100);
      Alert.alert(
        'Points redeemed',
        `${available.toLocaleString()} points were paid into your USD account as $${amount.toFixed(2)}.`
      );
      await load();
    } else {
      Alert.alert('Redemption failed', res?.message || 'Please try again.');
    }
  };

  const term = search.trim().toLowerCase();
  const visibleOffers = term
    ? offers.filter((offer) =>
        `${offer.title || ''} ${offer.partner || ''} ${offer.category || ''} ${offer.country || ''}`
          .toLowerCase()
          .includes(term)
      )
    : offers;

  const visibleTransactions = term
    ? transactions.filter((tx) =>
        `${tx.title || ''} ${tx.category || ''} ${tx.reference || ''}`.toLowerCase().includes(term)
      ).slice(0, 10)
    : transactions.slice(0, 5);

  const points = Number(rewards?.points_balance) || 0;
  const cashback = (Number(rewards?.cashback_balance_minor) || 0) / 100;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <TopBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search rewards and partners"
        actionIcon={CreditCard}
        actionLabel="My cards"
        onActionPress={() => router.push('/(tabs)/cards')}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      >
        <View style={[styles.pointsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.pointsTop}>
            <View style={[styles.pointsIcon, { backgroundColor: colors.primaryLight }]}>
              <Sparkles size={20} color={colors.primary} />
            </View>
            <Text style={[styles.pointsLabel, { color: colors.textSecondary }]}>REVPOINTS BALANCE</Text>
          </View>
          <Text style={[styles.pointsValue, { color: colors.text }]}>
            {points.toLocaleString()} pts
          </Text>
          <Text style={[styles.pointsHint, { color: colors.textSecondary }]}>
            Worth $ {(points / 100).toFixed(2)} · Earn 12% of every purchase, 100 points = $1.00
          </Text>
          <View style={styles.pointsFooter}>
            <Text style={[styles.pointsCashback, { color: colors.textSecondary }]}>
              Paid out to your USD account
            </Text>
            <TouchableOpacity
              style={[
                styles.redeemBtn,
                { backgroundColor: points > 0 ? colors.primary : colors.chip },
              ]}
              onPress={redeem}
              disabled={redeeming || points <= 0}
              activeOpacity={0.8}
            >
              <Text
                style={[styles.redeemText, { color: points > 0 ? '#FFFFFF' : colors.textSecondary }]}
              >
                {redeeming
                  ? 'Redeeming…'
                  : `Redeem ${points.toLocaleString()} pts → $${(points / 100).toFixed(2)}`}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <FeatureGrid items={FEATURES} onPress={openTravel} columns={3} />

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {term ? 'Matching offers' : 'Reward offers'}
          </Text>
          {loading ? (
            <ActivityIndicator color={colors.primary} style={{ alignSelf: 'flex-start' }} />
          ) : visibleOffers.length === 0 ? (
            <Text style={[styles.empty, { color: colors.textSecondary }]}>
              No reward offers match your search.
            </Text>
          ) : (
            <View style={[styles.listCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              {visibleOffers.map((offer, index) => (
                <TouchableOpacity
                  key={offer.offer_id}
                  style={[
                    styles.row,
                    index < visibleOffers.length - 1 && {
                      borderBottomWidth: 1,
                      borderBottomColor: colors.borderSubtle,
                    },
                  ]}
                  onPress={() => openTravel('reward')}
                  activeOpacity={0.75}
                >
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: colors.text }]}>{offer.title}</Text>
                    <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                      {offer.partner} · {offer.category} · {offer.country}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[styles.rowValue, { color: colors.primary }]}>
                      {offer.points_cost} pts
                    </Text>
                    <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                      {offer.currency} {((offer.cashback_minor || 0) / 100).toFixed(2)}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        <RecentTransactions
          transactions={visibleTransactions}
          onSelectTransaction={() => {}}
          onSeeAll={() => router.push('/history')}
          seeAllLabel="View more"
          title={term ? 'Matching transactions' : 'Recent transactions'}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingTop: 16, paddingBottom: 28 },
  pointsCard: {
    marginHorizontal: 20,
    marginBottom: 22,
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
  },
  pointsTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pointsIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointsLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6 },
  pointsValue: {
    fontSize: 36,
    fontWeight: '800',
    letterSpacing: -1,
    marginTop: 12,
  },
  pointsFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
  },
  pointsCashback: { fontSize: 12, fontWeight: '600', lineHeight: 17 },
  pointsHint: { fontSize: 11.5, lineHeight: 17, marginTop: 6 },
  redeemBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12 },
  redeemText: { fontSize: 12, fontWeight: '700' },
  section: { paddingHorizontal: 20, marginBottom: 20, gap: 10 },
  sectionTitle: { fontSize: 17, fontWeight: '700', letterSpacing: -0.2 },
  listCard: { borderRadius: 18, borderWidth: 1, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 14, fontWeight: '600' },
  rowSub: { fontSize: 11 },
  rowValue: { fontSize: 13, fontWeight: '700' },
  empty: { fontSize: 13, lineHeight: 19 },
});
