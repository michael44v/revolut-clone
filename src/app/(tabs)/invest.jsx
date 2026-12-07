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
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  TrendingUp,
  ArrowDownLeft,
  ArrowUpRight,
  Globe,
  Coins,
} from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { walletService } from '../../services/walletService';
import { cryptoService } from '../../services/cryptoService';
import { investService } from '../../services/investService';
import TopBar from '../../components/TopBar';
import FeatureGrid from '../../components/FeatureGrid';

const FEATURES = [
  { id: 'trade', label: 'Trade', icon: TrendingUp },
  { id: 'deposit', label: 'Add money', icon: ArrowDownLeft },
  { id: 'withdraw', label: 'Withdraw', icon: ArrowUpRight },
  { id: 'buy', label: 'Buy crypto', icon: Coins },
];

const CRYPTO_ASSETS = [
  { asset: 'BTC', name: 'Bitcoin' },
  { asset: 'ETH', name: 'Ethereum' },
  { asset: 'SOL', name: 'Solana' },
  { asset: 'XRP', name: 'XRP' },
  { asset: 'ADA', name: 'Cardano' },
];

const MARKET_TABS = [
  { id: 'currencies', label: 'Currencies' },
  { id: 'crypto', label: 'Crypto' },
  { id: 'stocks', label: 'Stocks' },
];

function money(value) {
  const number = Number(value) || 0;
  return number.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function priceLabel(value) {
  const number = Number(value) || 0;
  if (number >= 1000) return number.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (number >= 1) return number.toFixed(2);
  return number.toFixed(4);
}

export default function InvestScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const [account, setAccount] = useState(null);
  const [wallets, setWallets] = useState([]);
  const [holdings, setHoldings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');

  const [sheet, setSheet] = useState(null); // 'deposit' | 'withdraw' | 'buy'
  const [sheetCurrency, setSheetCurrency] = useState('USD');
  const [cryptoAsset, setCryptoAsset] = useState('BTC');
  const [amount, setAmount] = useState('');
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [marketVisible, setMarketVisible] = useState(false);
  const [marketTab, setMarketTab] = useState('currencies');
  const [market, setMarket] = useState({ currencies: [], crypto: [], stocks: [] });
  const [marketLoading, setMarketLoading] = useState(false);

  const load = useCallback(async () => {
    const [accountRes, walletRes, cryptoRes] = await Promise.all([
      investService.getAccount(),
      walletService.getWallets(),
      cryptoService.getHoldings(),
    ]);

    if (accountRes?.data?.account) setAccount(accountRes.data.account);
    if (walletRes.success) {
      setWallets(Array.isArray(walletRes.data?.wallets) ? walletRes.data.wallets : []);
    }
    if (cryptoRes.success) {
      setHoldings(Array.isArray(cryptoRes.data?.holdings) ? cryptoRes.data.holdings : []);
    }
    setLoading(false);
  }, []);

  const loadMarket = useCallback(async () => {
    setMarketLoading(true);
    const res = await investService.getMarketWatch();
    if (res?.success) {
      setMarket({
        currencies: res.data?.currencies || [],
        crypto: res.data?.crypto || [],
        stocks: res.data?.stocks || [],
      });
    }
    setMarketLoading(false);
  }, []);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      if (isMounted) await load();
    })();

    // Live P&L and ROI while the page is open.
    const interval = setInterval(() => {
      if (isMounted) load();
    }, 8000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [load]);

  useEffect(() => {
    if (!marketVisible) return undefined;
    let active = true;
    (async () => {
      if (active) await loadMarket();
    })();
    const interval = setInterval(() => {
      if (active) loadMarket();
    }, 5000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [marketVisible, loadMarket]);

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
    setSheet(mode);
    setAmount('');
    setPin('');
    setFeedback(null);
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
      setFeedback({ tone: 'error', message: 'Enter an amount greater than zero.' });
      return;
    }

    if (sheet === 'withdraw' && !pin.trim()) {
      setFeedback({ tone: 'error', message: 'Enter your transaction PIN to withdraw.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    let res;
    try {
      if (sheet === 'deposit') {
        res = await investService.deposit({ currency: sheetCurrency, amount: value });
      } else if (sheet === 'withdraw') {
        res = await investService.withdraw({
          currency: sheetCurrency,
          amount: value,
          pin: pin.trim(),
        });
      } else {
        res = await cryptoService.buyCrypto({
          asset: cryptoAsset,
          amount: value,
          fromCurrency: sheetCurrency,
        });
      }
    } catch (_e) {
      res = { success: false, message: 'Something went wrong. Please try again.' };
    }

    setSubmitting(false);

    if (res?.success) {
      await load();
      setSheet(null);
      setFeedback(null);
    } else {
      setFeedback({ tone: 'error', message: res?.message || 'Please try again.' });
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
  const roi = Number(account?.roiPercent) || 0;
  const totalPnl = Number(account?.totalPnl) || 0;
  const positive = roi >= 0;

  const marketRows =
    marketTab === 'currencies'
      ? market.currencies.map((c) => ({
          key: c.code,
          title: c.pair,
          subtitle: c.code === 'USD' ? 'US Dollar' : `${c.code} account`,
          value: priceLabel(c.rate),
          change: c.change,
          isUp: c.isUp,
        }))
      : marketTab === 'crypto'
        ? market.crypto.map((c) => ({
            key: c.symbol,
            title: c.symbol,
            subtitle: c.name,
            value: `$${priceLabel(c.price)}`,
            change: `${c.changePct > 0 ? '+' : ''}${c.changePct}%`,
            isUp: c.isUp,
          }))
        : market.stocks.map((s) => ({
            key: s.symbol,
            title: s.symbol,
            subtitle: s.name,
            value: `$${priceLabel(s.price)}`,
            change: `${s.changePct > 0 ? '+' : ''}${s.changePct}%`,
            isUp: s.isUp,
          }));

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <TopBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search accounts or assets"
        actionIcon={Globe}
        actionLabel="Live markets"
        onActionPress={() => setMarketVisible(true)}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      >
        <View style={[styles.balanceCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.balanceTop}>
            <Text style={[styles.balanceLabel, { color: colors.textSecondary }]}>Investing account</Text>
            <View
              style={[
                styles.roiPill,
                { backgroundColor: positive ? colors.successLight : colors.dangerLight },
              ]}
            >
              <TrendingUp
                size={12}
                color={positive ? colors.success : colors.danger}
                style={positive ? undefined : { transform: [{ scaleY: -1 }] }}
              />
              <Text
                style={[styles.roiText, { color: positive ? colors.success : colors.danger }]}
              >
                {positive ? '+' : ''}
                {roi.toFixed(2)}% ROI
              </Text>
            </View>
          </View>

          <Text style={[styles.balanceValue, { color: colors.text }]}>${money(account?.equity)}</Text>

          <View style={styles.balanceMeta}>
            <View style={styles.metaItem}>
              <Text style={[styles.metaLabel, { color: colors.textSecondary }]}>Total P&L</Text>
              <Text
                style={[styles.metaValue, { color: positive ? colors.success : colors.danger }]}
              >
                {totalPnl >= 0 ? '+' : '-'}${money(Math.abs(totalPnl))}
              </Text>
            </View>
            <View style={styles.metaItem}>
              <Text style={[styles.metaLabel, { color: colors.textSecondary }]}>Net invested</Text>
              <Text style={[styles.metaValue, { color: colors.text }]}>
                ${money(account?.netDeposited)}
              </Text>
            </View>
            <View style={styles.metaItem}>
              <Text style={[styles.metaLabel, { color: colors.textSecondary }]}>Cash available</Text>
              <Text style={[styles.metaValue, { color: colors.text }]}>
                ${money(account?.balance)}
              </Text>
            </View>
          </View>

          <Text style={[styles.balanceFootnote, { color: colors.textSecondary }]}>
            Unrealized ${money(account?.unrealizedPnl)} · Realized ${money(account?.realizedPnl)} ·{' '}
            {account?.openPositions || 0} open position{(account?.openPositions || 0) === 1 ? '' : 's'}
          </Text>
        </View>

        <FeatureGrid items={FEATURES} onPress={handleFeature} columns={4} />

        <Text style={[styles.hint, { color: colors.textSecondary }]}>
          Move money in from any currency account, trade from it, and withdraw your profits back to
          your main account whenever you like.
        </Text>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Currency accounts</Text>
          {loading ? (
            <ActivityIndicator color={colors.primary} style={{ alignSelf: 'flex-start' }} />
          ) : visibleWallets.length === 0 ? (
            <Text style={[styles.empty, { color: colors.textSecondary }]}>
              No currency accounts found.
            </Text>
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
                    <Text style={[styles.rowTitle, { color: colors.text }]}>
                      {wallet.currency} account
                    </Text>
                    <Text style={[styles.rowSub, { color: colors.textSecondary }]}>{wallet.name}</Text>
                  </View>
                  <Text style={[styles.rowValue, { color: colors.text }]}>
                    {wallet.symbol}
                    {money(wallet.balance)}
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
              No crypto holdings yet. Use Buy crypto above to add some from any account.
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
                    <Text style={[styles.rowTitle, { color: colors.text }]}>
                      {holding.name || holding.asset}
                    </Text>
                    <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                      {Number(holding.amount).toFixed(8)} {holding.asset}
                    </Text>
                  </View>
                  <Text style={[styles.rowValue, { color: colors.text }]}>
                    ${money(holding.usdValue)}
                  </Text>
                </View>
              ))}
              <Text style={[styles.listFooter, { color: colors.textSecondary }]}>
                Crypto total ≈ ${money(cryptoUsdTotal)}
              </Text>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Deposit / withdraw / buy sheet */}
      <Modal visible={!!sheet} transparent animationType="fade" onRequestClose={() => setSheet(null)}>
        <TouchableOpacity
          style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}
          activeOpacity={1}
          onPress={() => setSheet(null)}
        >
          <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.sheetTitle, { color: colors.text }]}>
              {sheet === 'deposit'
                ? 'Add money to investing'
                : sheet === 'withdraw'
                  ? 'Withdraw from investing'
                  : 'Buy crypto'}
            </Text>
            <Text style={[styles.sheetSub, { color: colors.textSecondary }]}>
              {sheet === 'deposit'
                ? 'Move funds from any currency account into your investing account.'
                : sheet === 'withdraw'
                  ? 'Send profits back to one of your currency accounts.'
                  : 'Buy crypto straight from any of your currency accounts.'}
            </Text>

            {sheet === 'buy' ? (
              <View style={styles.currencyRow}>
                {CRYPTO_ASSETS.map((item) => {
                  const selected = item.asset === cryptoAsset;
                  return (
                    <TouchableOpacity
                      key={item.asset}
                      style={[
                        styles.currencyChip,
                        { backgroundColor: selected ? colors.primary : colors.chip },
                      ]}
                      onPress={() => setCryptoAsset(item.asset)}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.currencyChipText,
                          { color: selected ? '#FFFFFF' : colors.textSecondary },
                        ]}
                      >
                        {item.asset}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}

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

            {sheet === 'withdraw' ? (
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
              {sheet === 'withdraw'
                ? `Investing cash available: $${money(account?.balance)}`
                : `Available: ${activeWallet?.symbol || ''}${money(activeWallet?.balance)}`}
            </Text>

            {feedback ? (
              <Text
                style={[
                  styles.feedback,
                  { color: feedback.tone === 'error' ? colors.danger : colors.success },
                ]}
              >
                {feedback.message}
              </Text>
            ) : null}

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
                  {sheet === 'deposit'
                    ? 'Move to investing'
                    : sheet === 'withdraw'
                      ? 'Withdraw to account'
                      : `Buy ${cryptoAsset}`}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Live markets */}
      <Modal visible={marketVisible} transparent animationType="fade" onRequestClose={() => setMarketVisible(false)}>
        <View style={[styles.overlay, styles.overlayCenter, { backgroundColor: colors.modalOverlay }]}>
          <View style={[styles.marketCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.marketHeader}>
              <Text style={[styles.sheetTitle, { color: colors.text }]}>Live markets</Text>
              {marketLoading ? <ActivityIndicator size="small" color={colors.primary} /> : null}
            </View>

            <View style={styles.marketTabs}>
              {MARKET_TABS.map((tab) => {
                const selected = marketTab === tab.id;
                return (
                  <TouchableOpacity
                    key={tab.id}
                    style={[
                      styles.marketTab,
                      { backgroundColor: selected ? colors.primary : colors.chip },
                    ]}
                    onPress={() => setMarketTab(tab.id)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.marketTabText,
                        { color: selected ? '#FFFFFF' : colors.textSecondary },
                      ]}
                    >
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
              {marketRows.length === 0 ? (
                <Text style={[styles.sheetSub, { color: colors.textSecondary, marginTop: 12 }]}>
                  Prices are unavailable right now.
                </Text>
              ) : (
                marketRows.map((row, index) => (
                  <View
                    key={row.key}
                    style={[
                      styles.row,
                      index < marketRows.length - 1 && {
                        borderBottomWidth: 1,
                        borderBottomColor: colors.borderSubtle,
                      },
                    ]}
                  >
                    <View style={styles.rowText}>
                      <Text style={[styles.rowTitle, { color: colors.text }]}>{row.title}</Text>
                      <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                        {row.subtitle}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.rowValue, { color: colors.text }]}>{row.value}</Text>
                      <Text
                        style={[
                          styles.rowSub,
                          { color: row.isUp ? colors.success : colors.danger, fontWeight: '600' },
                        ]}
                      >
                        {row.change}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </ScrollView>

            <Text style={[styles.marketFootnote, { color: colors.textSecondary }]}>
              Simulated live feed · refreshes every 5 seconds
            </Text>

            <TouchableOpacity
              style={[styles.submitBtn, { backgroundColor: colors.cardSecondary }]}
              onPress={() => setMarketVisible(false)}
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
  balanceCard: {
    marginHorizontal: 20,
    marginTop: 16,
    marginBottom: 20,
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
    gap: 6,
  },
  balanceTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  balanceLabel: { fontSize: 13, fontWeight: '600', lineHeight: 18 },
  roiPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
  },
  roiText: { fontSize: 11.5, fontWeight: '700', lineHeight: 16 },
  balanceValue: { fontSize: 40, fontWeight: '800', letterSpacing: -1.2, lineHeight: 48 },
  balanceMeta: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8, gap: 8 },
  metaItem: { flex: 1, gap: 2 },
  metaLabel: { fontSize: 10.5, fontWeight: '600', lineHeight: 15 },
  metaValue: { fontSize: 13.5, fontWeight: '700', lineHeight: 19 },
  balanceFootnote: { fontSize: 11.5, lineHeight: 17, marginTop: 8 },
  hint: {
    marginHorizontal: 20,
    marginTop: 2,
    marginBottom: 20,
    fontSize: 12,
    lineHeight: 18,
  },
  section: { marginHorizontal: 20, marginBottom: 22, gap: 10 },
  sectionTitle: { fontSize: 17, fontWeight: '700', letterSpacing: -0.2, lineHeight: 23 },
  listCard: { borderRadius: 18, borderWidth: 1, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
  flag: { fontSize: 20 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 14, fontWeight: '600', lineHeight: 20 },
  rowSub: { fontSize: 11.5, lineHeight: 16 },
  rowValue: { fontSize: 14, fontWeight: '700', lineHeight: 20 },
  listFooter: {
    fontSize: 11.5,
    fontWeight: '600',
    lineHeight: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(148,163,184,0.25)',
  },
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
  overlayCenter: { alignItems: 'center', justifyContent: 'center', padding: 22 },
  sheet: { borderRadius: 22, borderWidth: 1, padding: 20, gap: 10 },
  sheetTitle: { fontSize: 17, fontWeight: '700', lineHeight: 24 },
  sheetSub: { fontSize: 12, lineHeight: 18 },
  currencyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  currencyChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  currencyChipText: { fontSize: 12, fontWeight: '700', lineHeight: 16 },
  input: {
    height: 50,
    borderRadius: 13,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
    marginTop: 4,
  },
  balanceHint: { fontSize: 12, fontWeight: '500', lineHeight: 17 },
  feedback: { fontSize: 12, lineHeight: 17, fontWeight: '600' },
  submitBtn: {
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  submitText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '700', lineHeight: 20 },
  marketCard: {
    width: '100%',
    maxHeight: '86%',
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
    gap: 8,
  },
  marketHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  marketTabs: { flexDirection: 'row', gap: 8, marginVertical: 8 },
  marketTab: { flex: 1, paddingVertical: 9, borderRadius: 12, alignItems: 'center' },
  marketTabText: { fontSize: 12, fontWeight: '700', lineHeight: 16 },
  marketFootnote: { fontSize: 10.5, lineHeight: 15, marginTop: 6 },
});
