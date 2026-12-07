import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  TrendingUp,
  Plus,
  ArrowDown,
  MoreHorizontal,
  BarChart3,
  Wallet,
  Globe,
} from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { walletService } from '../../services/walletService';
import { cryptoService } from '../../services/cryptoService';
import { transactionService } from '../../services/transactionService';
import { exchangeRateService } from '../../services/dashboardService';
import { financialStore } from '../../services/financialStore';
import TopBar from '../../components/TopBar';

const FEATURES = [
  { id: 'trade', label: 'Trade', icon: TrendingUp },
  { id: 'deposit', label: 'Add money', icon: Plus },
  { id: 'withdraw', label: 'Withdraw', icon: ArrowDown },
  { id: 'more', label: 'More', icon: MoreHorizontal },
];

const fmt = (n) =>
  Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function InvestScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const [wallets, setWallets] = useState([]);
  const [totalUsd, setTotalUsd] = useState(0);
  const [holdings, setHoldings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');

  const [sheetMode, setSheetMode] = useState(null); // 'deposit' | 'withdraw'
  const [sheetCurrency, setSheetCurrency] = useState('USD');
  const [amount, setAmount] = useState('');
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [ratesVisible, setRatesVisible] = useState(false);
  const [rates, setRates] = useState([]);
  const [ratesLoading, setRatesLoading] = useState(false);

  const load = useCallback(async () => {
    const [walletRes, cryptoRes] = await Promise.all([
      walletService.getWallets(),
      cryptoService.getHoldings(),
    ]);
    if (walletRes.success) {
      setWallets(Array.isArray(walletRes.data?.wallets) ? walletRes.data.wallets : []);
      setTotalUsd(Number(walletRes.data?.totalUsdEquivalent) || 0);
    }
    if (cryptoRes.success) {
      setHoldings(Array.isArray(cryptoRes.data?.holdings) ? cryptoRes.data.holdings : []);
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

  const cryptoUsdTotal = useMemo(
    () => holdings.reduce((sum, h) => sum + (Number(h.usdValue) || 0), 0),
    [holdings]
  );
  const portfolioTotal = totalUsd + cryptoUsdTotal;

  const openSheet = (mode) => {
    setSheetMode(mode);
    setAmount('');
    setPin('');
    setSheetCurrency(wallets[0]?.currency || 'USD');
  };

  const openRates = async () => {
    setRatesVisible(true);
    setRatesLoading(true);
    const res = await exchangeRateService.getLiveRates();
    const raw = res?.data?.rates;
    const list = Array.isArray(raw)
      ? raw
      : Object.entries(raw || {}).map(([pair, rate]) => ({ pair, rate }));
    setRates(list);
    setRatesLoading(false);
  };

  const handleFeature = (id) => {
    if (id === 'trade') {
      router.push('/trade');
      return;
    }
    if (id === 'more') {
      openRates();
      return;
    }
    openSheet(id);
  };

  const submitSheet = async () => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      Alert.alert('Enter an amount', 'Please enter an amount greater than zero.');
      return;
    }

    setSubmitting(true);
    try {
      if (sheetMode === 'deposit') {
        const res = await walletService.addFunds(sheetCurrency, value);
        if (res?.success) {
          setSheetMode(null);
          await load();
        } else {
          Alert.alert('Deposit failed', res?.message || 'Please try again.');
        }
      } else {
        if (!pin.trim()) {
          Alert.alert('PIN required', 'Enter your transaction PIN to withdraw.');
          return;
        }
        const res = await transactionService.createSimulatedTransfer({
          recipientName: 'Bank withdrawal',
          amount: value,
          currency: sheetCurrency,
          reference: 'Withdrawal to linked bank account',
          pin: pin.trim(),
        });
        if (res?.success) {
          setSheetMode(null);
          await load();
        } else {
          Alert.alert('Withdrawal failed', res?.message || 'Please try again.');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const term = search.trim().toLowerCase();
  const visibleWallets = term
    ? wallets.filter((w) => `${w.currency} ${w.name}`.toLowerCase().includes(term))
    : wallets;
  const visibleHoldings = term
    ? holdings.filter((h) => `${h.asset} ${h.name}`.toLowerCase().includes(term))
    : holdings;

  const activeWallet = wallets.find((w) => w.currency === sheetCurrency) || wallets[0] || null;

  const SummaryRow = ({ icon: Icon, title, value, sub }) => (
    <View style={styles.summaryRow}>
      <View style={[styles.iconBox, { backgroundColor: colors.primaryLight }]}>
        <Icon size={18} color={colors.text} />
      </View>
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: colors.text }]}>{title}</Text>
        {sub ? <Text style={[styles.rowSub, { color: colors.textSecondary }]}>{sub}</Text> : null}
      </View>
      {value ? <Text style={[styles.rowValue, { color: colors.text }]}>{value}</Text> : null}
    </View>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <TopBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search"
        actionIcon={Globe}
        actionLabel="Global exchange rates"
        onActionPress={openRates}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      >
        {/* Hero */}
        <View style={styles.hero}>
          <Text style={[styles.heroEyebrow, { color: colors.textSecondary }]}>Capital at risk</Text>
          <Text style={[styles.heroValue, { color: colors.text }]}>US${fmt(portfolioTotal)}</Text>
          <Text style={[styles.heroChange, { color: colors.textSecondary }]}>US$0 0.00%</Text>
        </View>

        {/* Quick actions */}
        <View style={styles.actionsRow}>
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <TouchableOpacity
                key={f.id}
                style={styles.actionItem}
                onPress={() => handleFeature(f.id)}
                activeOpacity={0.75}
              >
                <View style={[styles.actionCircle, { backgroundColor: colors.primaryLight }]}>
                  <Icon size={20} color={colors.text} />
                </View>
                <Text style={[styles.actionLabel, { color: colors.text }]} numberOfLines={1}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Summary card */}
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <SummaryRow
            icon={BarChart3}
            title="Brokerage account"
            sub={`US$${fmt(cryptoUsdTotal)}`}
          />
          <SummaryRow icon={Wallet} title="Cash balance" value={`US$${fmt(totalUsd)}`} />
        </View>

        {/* Accounts */}
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Your accounts</Text>
        {loading ? (
          <ActivityIndicator color={colors.primary} style={styles.loader} />
        ) : visibleWallets.length === 0 ? (
          <Text style={[styles.empty, { color: colors.textSecondary }]}>No currency accounts found.</Text>
        ) : (
          <View style={[styles.card, { backgroundColor: colors.card }]}>
            {visibleWallets.map((wallet) => (
              <View key={wallet.id} style={styles.summaryRow}>
                <View style={[styles.iconBox, { backgroundColor: colors.primaryLight }]}>
                  <Text style={styles.flag}>{wallet.flag}</Text>
                </View>
                <View style={styles.rowText}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>{wallet.currency} account</Text>
                  <Text style={[styles.rowSub, { color: colors.textSecondary }]}>{wallet.name}</Text>
                </View>
                <Text style={[styles.rowValue, { color: colors.text }]}>
                  {wallet.symbol}
                  {fmt(wallet.balance)}
                </Text>
              </View>
            ))}
          </View>
        )}

        {/* Crypto */}
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Crypto balances</Text>
        {loading ? (
          <ActivityIndicator color={colors.primary} style={styles.loader} />
        ) : visibleHoldings.length === 0 ? (
          <Text style={[styles.empty, { color: colors.textSecondary }]}>
            No crypto holdings yet. Buy crypto from the Crypto tab.
          </Text>
        ) : (
          <View style={[styles.card, { backgroundColor: colors.card }]}>
            {visibleHoldings.map((holding) => (
              <View key={holding.asset} style={styles.summaryRow}>
                <View style={[styles.iconBox, { backgroundColor: colors.primaryLight }]}>
                  <Text style={[styles.assetBadgeText, { color: colors.primary }]}>{holding.asset}</Text>
                </View>
                <View style={styles.rowText}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>
                    {holding.name || holding.asset}
                  </Text>
                  <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                    {Number(holding.amount).toFixed(8)} {holding.asset}
                  </Text>
                </View>
                <Text style={[styles.rowValue, { color: colors.text }]}>
                  ${fmt(holding.usdValue)}
                </Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Deposit / withdraw sheet */}
      <Modal visible={!!sheetMode} transparent animationType="fade">
        <TouchableOpacity
          style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}
          activeOpacity={1}
          onPress={() => setSheetMode(null)}
        >
          <View style={[styles.sheet, { backgroundColor: colors.card }]}>
            <Text style={[styles.sheetTitle, { color: colors.text }]}>
              {sheetMode === 'deposit' ? 'Add money' : 'Withdraw money'}
            </Text>
            <Text style={[styles.sheetSub, { color: colors.textSecondary }]}>
              {sheetMode === 'deposit'
                ? 'Add funds to one of your currency accounts.'
                : 'Send funds from a currency account to your linked bank account.'}
            </Text>

            <View style={styles.currencyRow}>
              {wallets.map((wallet) => {
                const selected = wallet.currency === sheetCurrency;
                return (
                  <TouchableOpacity
                    key={wallet.id}
                    style={[
                      styles.currencyChip,
                      { backgroundColor: selected ? colors.primary : colors.chip },
                    ]}
                    onPress={() => setSheetCurrency(wallet.currency)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.currencyChipText,
                        { color: selected ? '#FFFFFF' : colors.textSecondary },
                      ]}
                    >
                      {wallet.currency}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TextInput
              style={[styles.input, { backgroundColor: colors.cardSecondary, color: colors.text }]}
              placeholder={`Amount in ${sheetCurrency}`}
              placeholderTextColor={colors.textMuted}
              keyboardType="decimal-pad"
              value={amount}
              onChangeText={setAmount}
            />

            {sheetMode === 'withdraw' ? (
              <TextInput
                style={[styles.input, { backgroundColor: colors.cardSecondary, color: colors.text }]}
                placeholder="Transaction PIN"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={6}
                value={pin}
                onChangeText={setPin}
              />
            ) : null}

            <Text style={[styles.balanceHint, { color: colors.textSecondary }]}>
              Available: {activeWallet?.symbol}
              {Number(activeWallet?.balance || 0).toFixed(2)}
            </Text>

            <TouchableOpacity
              style={[styles.submitBtn, { backgroundColor: colors.primary }]}
              onPress={submitSheet}
              disabled={submitting}
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.submitText}>
                  Confirm {sheetMode === 'deposit' ? 'deposit' : 'withdrawal'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Live rates */}
      <Modal visible={ratesVisible} transparent animationType="fade">
        <View style={[styles.overlay, styles.overlayCenter, { backgroundColor: colors.modalOverlay }]}>
          <View style={[styles.detailCard, { backgroundColor: colors.card }]}>
            <Text style={[styles.sheetTitle, { color: colors.text }]}>Global exchange rates</Text>
            {ratesLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} />
            ) : rates.length === 0 ? (
              <Text style={[styles.sheetSub, { color: colors.textSecondary }]}>
                Rates are unavailable right now.
              </Text>
            ) : (
              <ScrollView style={{ width: '100%', maxHeight: 320, marginTop: 8 }}>
                {rates.map((rate, index) => (
                  <View key={`${rate.pair || rate.currency || index}`} style={styles.summaryRow}>
                    <Text style={[styles.rowTitle, { color: colors.text, flex: 1 }]}>
                      {rate.pair || rate.currency || rate.code}
                    </Text>
                    <Text style={[styles.rowValue, { color: colors.text }]}>
                      {Number(rate.rate ?? rate.value ?? 0).toFixed(4)}
                    </Text>
                  </View>
                ))}
              </ScrollView>
            )}
            <TouchableOpacity
              style={[styles.submitBtn, { backgroundColor: colors.cardSecondary, marginTop: 12 }]}
              onPress={() => setRatesVisible(false)}
            >
              <Text style={[styles.submitText, { color: colors.text }]}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingBottom: 32 },
  hero: { alignItems: 'center', paddingTop: 36, paddingHorizontal: 20 },
  heroEyebrow: { fontSize: 12, fontWeight: '600' },
  heroValue: { fontSize: 44, fontWeight: '800', letterSpacing: -1.4, marginTop: 4 },
  heroChange: { fontSize: 12, fontWeight: '600', marginTop: 4 },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    marginTop: 44,
    marginBottom: 26,
  },
  actionItem: { alignItems: 'center', width: 76, gap: 8 },
  actionCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
  card: {
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flag: { fontSize: 18 },
  assetBadgeText: { fontSize: 10, fontWeight: '800' },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 15, fontWeight: '700' },
  rowSub: { fontSize: 13, fontWeight: '500' },
  rowValue: { fontSize: 14, fontWeight: '700' },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginHorizontal: 20,
    marginTop: 8,
    marginBottom: 10,
  },
  loader: { alignSelf: 'flex-start', marginHorizontal: 20, marginBottom: 16 },
  empty: { fontSize: 13, lineHeight: 19, marginHorizontal: 20, marginBottom: 16 },
  overlay: { flex: 1, justifyContent: 'flex-end', padding: 16 },
  overlayCenter: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  sheet: { borderRadius: 22, padding: 18, gap: 10 },
  sheetTitle: { fontSize: 17, fontWeight: '700' },
  sheetSub: { fontSize: 12, lineHeight: 17 },
  currencyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  currencyChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 12 },
  currencyChipText: { fontSize: 12, fontWeight: '700' },
  input: {
    height: 48,
    borderRadius: 13,
    paddingHorizontal: 14,
    fontSize: 15,
    marginTop: 4,
  },
  balanceHint: { fontSize: 12, fontWeight: '500' },
  submitBtn: {
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  detailCard: { width: '100%', maxHeight: '80%', borderRadius: 22, padding: 20 },
});