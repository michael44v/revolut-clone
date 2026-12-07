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
import { TrendingUp, ArrowDownLeft, ArrowUpRight, Globe } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { walletService } from '../../services/walletService';
import { cryptoService } from '../../services/cryptoService';
import { transactionService } from '../../services/transactionService';
import { exchangeRateService } from '../../services/dashboardService';
import { financialStore } from '../../services/financialStore';
import TopBar from '../../components/TopBar';
import FeatureGrid from '../../components/FeatureGrid';

const FEATURES = [
  { id: 'trade', label: 'Trade', icon: TrendingUp },
  { id: 'deposit', label: 'Deposit', icon: ArrowDownLeft },
  { id: 'withdraw', label: 'Withdraw', icon: ArrowUpRight },
];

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

  const openSheet = (mode) => {
    setSheetMode(mode);
    setAmount('');
    setPin('');
    setSheetCurrency(wallets[0]?.currency || 'USD');
  };

  const handleFeature = (id) => {
    if (id === 'trade') {
      router.push('/trade');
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

  const term = search.trim().toLowerCase();
  const visibleWallets = term
    ? wallets.filter((w) => `${w.currency} ${w.name}`.toLowerCase().includes(term))
    : wallets;
  const visibleHoldings = term
    ? holdings.filter((h) => `${h.asset} ${h.name}`.toLowerCase().includes(term))
    : holdings;

  const activeWallet = wallets.find((w) => w.currency === sheetCurrency) || wallets[0] || null;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <TopBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search accounts or assets"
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
        <View style={[styles.balanceCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.balanceLabel, { color: colors.textSecondary }]}>Total portfolio value</Text>
          <Text style={[styles.balanceValue, { color: colors.text }]}>
            ${totalUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </Text>
          <View style={styles.balanceFooter}>
            <View style={[styles.gainBadge, { backgroundColor: colors.successLight }]}>
              <TrendingUp size={12} color={colors.success} />
              <Text style={[styles.gainText, { color: colors.success }]}>Invest & earn</Text>
            </View>
            <Text style={[styles.balanceCrypto, { color: colors.textSecondary }]}>
              Crypto ≈ ${cryptoUsdTotal.toFixed(2)}
            </Text>
          </View>
        </View>

        <FeatureGrid items={FEATURES} onPress={handleFeature} />

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Your accounts</Text>
          {loading ? (
            <ActivityIndicator color={colors.primary} style={{ alignSelf: 'flex-start' }} />
          ) : visibleWallets.length === 0 ? (
            <Text style={[styles.empty, { color: colors.textSecondary }]}>No currency accounts found.</Text>
          ) : (
            <View style={[styles.listCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              {visibleWallets.map((wallet, index) => (
                <View
                  key={wallet.id}
                  style={[
                    styles.row,
                    index < visibleWallets.length - 1 && {
                      borderBottomWidth: 1,
                      borderBottomColor: colors.borderSubtle,
                    },
                  ]}
                >
                  <Text style={styles.flag}>{wallet.flag}</Text>
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: colors.text }]}>{wallet.currency} account</Text>
                    <Text style={[styles.rowSub, { color: colors.textSecondary }]}>{wallet.name}</Text>
                  </View>
                  <Text style={[styles.rowValue, { color: colors.text }]}>
                    {wallet.symbol}
                    {Number(wallet.balance).toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Crypto balances</Text>
          {loading ? (
            <ActivityIndicator color={colors.primary} style={{ alignSelf: 'flex-start' }} />
          ) : visibleHoldings.length === 0 ? (
            <Text style={[styles.empty, { color: colors.textSecondary }]}>
              No crypto holdings yet. Buy crypto from the Crypto tab.
            </Text>
          ) : (
            <View style={[styles.listCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              {visibleHoldings.map((holding, index) => (
                <View
                  key={holding.asset}
                  style={[
                    styles.row,
                    index < visibleHoldings.length - 1 && {
                      borderBottomWidth: 1,
                      borderBottomColor: colors.borderSubtle,
                    },
                  ]}
                >
                  <View style={[styles.assetBadge, { backgroundColor: colors.primaryLight }]}>
                    <Text style={[styles.assetBadgeText, { color: colors.primary }]}>
                      {holding.asset}
                    </Text>
                  </View>
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: colors.text }]}>{holding.name || holding.asset}</Text>
                    <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                      {Number(holding.amount).toFixed(8)} {holding.asset}
                    </Text>
                  </View>
                  <Text style={[styles.rowValue, { color: colors.text }]}>
                    ${Number(holding.usdValue || 0).toFixed(2)}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Deposit / withdraw sheet */}
      <Modal visible={!!sheetMode} transparent animationType="fade">
        <TouchableOpacity
          style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}
          activeOpacity={1}
          onPress={() => setSheetMode(null)}
        >
          <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.sheetTitle, { color: colors.text }]}>
              {sheetMode === 'deposit' ? 'Deposit money' : 'Withdraw money'}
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
                      {
                        backgroundColor: selected ? colors.primary : colors.chip,
                      },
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
              style={[
                styles.input,
                { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border },
              ]}
              placeholder={`Amount in ${sheetCurrency}`}
              placeholderTextColor={colors.textMuted}
              keyboardType="decimal-pad"
              value={amount}
              onChangeText={setAmount}
            />

            {sheetMode === 'withdraw' ? (
              <TextInput
                style={[
                  styles.input,
                  { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border },
                ]}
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
          <View style={[styles.detailCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.sheetTitle, { color: colors.text }]}>Global exchange rates</Text>
            {ratesLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} />
            ) : rates.length === 0 ? (
              <Text style={[styles.sheetSub, { color: colors.textSecondary }]}>Rates are unavailable right now.</Text>
            ) : (
              <ScrollView style={{ width: '100%', maxHeight: 320, marginTop: 8 }}>
                {rates.map((rate, index) => (
                  <View
                    key={`${rate.pair || rate.currency || index}`}
                    style={[styles.row, { borderBottomWidth: 1, borderBottomColor: colors.borderSubtle }]}
                  >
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
  content: { paddingBottom: 28 },
  balanceCard: {
    marginHorizontal: 20,
    marginTop: 16,
    marginBottom: 22,
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
  },
  balanceLabel: { fontSize: 13, fontWeight: '600' },
  balanceValue: {
    fontSize: 40,
    fontWeight: '800',
    letterSpacing: -1.2,
    marginTop: 4,
  },
  balanceFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  gainBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  gainText: { fontSize: 11, fontWeight: '700' },
  balanceCrypto: { fontSize: 12, fontWeight: '600' },
  section: { marginHorizontal: 20, marginBottom: 22, gap: 10 },
  sectionTitle: { fontSize: 17, fontWeight: '700', letterSpacing: -0.2 },
  listCard: { borderRadius: 18, borderWidth: 1, paddingHorizontal: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
  },
  flag: { fontSize: 20 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 14, fontWeight: '600' },
  rowSub: { fontSize: 11 },
  rowValue: { fontSize: 14, fontWeight: '700' },
  assetBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  assetBadgeText: { fontSize: 11, fontWeight: '800' },
  empty: { fontSize: 13, lineHeight: 19 },
  overlay: { flex: 1, justifyContent: 'flex-end', padding: 16 },
  overlayCenter: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  sheet: { borderRadius: 22, borderWidth: 1, padding: 18, gap: 10 },
  sheetTitle: { fontSize: 17, fontWeight: '700' },
  sheetSub: { fontSize: 12, lineHeight: 17 },
  currencyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  currencyChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 12 },
  currencyChipText: { fontSize: 12, fontWeight: '700' },
  input: {
    height: 48,
    borderRadius: 13,
    borderWidth: 1,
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
  detailCard: {
    width: '100%',
    maxHeight: '80%',
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
  },
});
