import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  RefreshControl,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  TrendingUp,
  Plus,
  ArrowUp,
  Coins,
  BarChart3,
  Wallet,
  Globe,
} from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { walletService } from '../../services/walletService';
import { cryptoService } from '../../services/cryptoService';
import { investService } from '../../services/investService';
import TopBar from '../../components/TopBar';
import CryptoLogo from '../../components/CryptoLogo';

const FEATURES = [
  { id: 'trade', label: 'Trade', icon: TrendingUp },
  { id: 'deposit', label: 'Add money', icon: Plus },
  { id: 'withdraw', label: 'Withdraw', icon: ArrowUp },
  { id: 'buy', label: 'Buy crypto', icon: Coins },
];

const CRYPTO_ASSETS = ['BTC', 'ETH', 'SOL', 'XRP', 'ADA'];

const MARKET_TABS = [
  { id: 'currencies', label: 'Currencies' },
  { id: 'crypto', label: 'Crypto' },
  { id: 'stocks', label: 'Stocks' },
];

// Currency code -> flag country code (anything missing falls back to the first 2 letters)
const FLAG_CODES = {
  USD: 'us',
  EUR: 'eu',
  GBP: 'gb',
  JPY: 'jp',
  CHF: 'ch',
  CAD: 'ca',
  AUD: 'au',
  NZD: 'nz',
  CNY: 'cn',
  INR: 'in',
  NGN: 'ng',
  ZAR: 'za',
  GHS: 'gh',
  KES: 'ke',
  AED: 'ae',
  SAR: 'sa',
  BRL: 'br',
  MXN: 'mx',
  SGD: 'sg',
  HKD: 'hk',
  SEK: 'se',
  NOK: 'no',
  DKK: 'dk',
  TRY: 'tr',
  RUB: 'ru',
  KRW: 'kr',
  PLN: 'pl',
};

const flagUrl = (code) =>
  `https://flagcdn.com/w80/${FLAG_CODES[code] || String(code || '').slice(0, 2).toLowerCase()}.png`;

const fmt = (n) =>
  Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const priceLabel = (value) => {
  const number = Number(value) || 0;
  if (number >= 1000) return number.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (number >= 1) return number.toFixed(2);
  return number.toFixed(4);
};

// Round image that tries each URL in turn, then falls back to a lettered circle
function RoundLogo({ uris, label, size, colors, ring }) {
  const [idx, setIdx] = useState(0);
  const key = uris.join('|');
  const [prevKey, setPrevKey] = useState(key);

  if (prevKey !== key) {
    setPrevKey(key);
    setIdx(0);
  }

  const ringStyle = ring ? { borderWidth: 2, borderColor: colors.card } : null;

  if (idx >= uris.length) {
    return (
      <View
        style={[
          { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.primaryLight },
          styles.logoFallback,
          ringStyle,
        ]}
      >
        <Text style={{ color: colors.primary, fontSize: size * 0.34, fontWeight: '800' }} numberOfLines={1}>
          {String(label || '?').slice(0, 2)}
        </Text>
      </View>
    );
  }

  return (
    <Image
      source={{ uri: uris[idx] }}
      resizeMode="cover"
      onError={() => setIdx((i) => i + 1)}
      style={[
        { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.cardSecondary },
        ringStyle,
      ]}
    />
  );
}

// "EUR/USD" -> big EUR flag with a small USD flag as a subscript
function PairLogo({ pair, code, size = 40, colors }) {
  const [base, quote] = String(pair || '').includes('/')
    ? String(pair).split('/')
    : [code, 'USD'];
  const small = Math.round(size * 0.52);

  return (
    <View style={{ width: size + 6, height: size + 4 }}>
      <RoundLogo uris={[flagUrl(base)]} label={base} size={size} colors={colors} />
      {quote && quote !== base ? (
        <View style={styles.subscript}>
          <RoundLogo uris={[flagUrl(quote)]} label={quote} size={small} colors={colors} ring />
        </View>
      ) : null}
    </View>
  );
}

function StockLogo({ symbol, logo, size = 40, colors }) {
  const uris = [
    logo,
    `https://financialmodelingprep.com/image-stock/${String(symbol || '').toUpperCase()}.png`,
  ].filter(Boolean);
  return <RoundLogo uris={uris} label={symbol} size={size} colors={colors} />;
}

function SummaryRow({ icon: Icon, title, value, sub, tone, colors }) {
  return (
    <View style={styles.summaryRow}>
      <View style={[styles.iconBox, { backgroundColor: colors.primaryLight }]}>
        <Icon size={18} color={colors.text} />
      </View>
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: colors.text }]}>{title}</Text>
        {sub ? <Text style={[styles.rowSub, { color: colors.textSecondary }]}>{sub}</Text> : null}
      </View>
      {value ? <Text style={[styles.rowValue, { color: tone || colors.text }]}>{value}</Text> : null}
    </View>
  );
}

export default function InvestScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const [account, setAccount] = useState(null);
  const [wallets, setWallets] = useState([]);
  const [totalUsd, setTotalUsd] = useState(0);
  const [holdings, setHoldings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');

  const [sheetMode, setSheetMode] = useState(null); // 'deposit' | 'withdraw' | 'buy'
  const [sheetCurrency, setSheetCurrency] = useState('USD');
  const [cryptoAsset, setCryptoAsset] = useState('BTC');
  const [amount, setAmount] = useState('');
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);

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
      setTotalUsd(Number(walletRes.data?.totalUsdEquivalent) || 0);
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

    // Live profit/loss and ROI while the page is open.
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
    if (sheetMode === 'withdraw' && !pin.trim()) {
      Alert.alert('PIN required', 'Enter your transaction PIN to withdraw.');
      return;
    }

    setSubmitting(true);
    let res;
    try {
      if (sheetMode === 'deposit') {
        res = await investService.deposit({ currency: sheetCurrency, amount: value });
      } else if (sheetMode === 'withdraw') {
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
      setSheetMode(null);
      await load();
    } else {
      Alert.alert(
        sheetMode === 'deposit'
          ? 'Deposit failed'
          : sheetMode === 'withdraw'
            ? 'Withdrawal failed'
            : 'Purchase failed',
        res?.message || 'Please try again.'
      );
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
  const up = roi >= 0;

  const marketRows =
    marketTab === 'currencies'
      ? market.currencies.map((c) => ({
          key: c.code,
          kind: 'currency',
          pair: c.pair,
          code: c.code,
          title: c.pair,
          subtitle: c.code === 'USD' ? 'US Dollar' : `${c.code} account`,
          value: priceLabel(c.rate),
          change: c.change,
          isUp: c.isUp,
        }))
      : marketTab === 'crypto'
        ? market.crypto.map((c) => ({
            key: c.symbol,
            kind: 'crypto',
            symbol: c.symbol,
            title: c.symbol,
            subtitle: c.name,
            value: `$${priceLabel(c.price)}`,
            change: `${c.changePct > 0 ? '+' : ''}${c.changePct}%`,
            isUp: c.isUp,
          }))
        : market.stocks.map((s) => ({
            key: s.symbol,
            kind: 'stock',
            symbol: s.symbol,
            logo: s.logo || s.logo_url,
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
        {/* Hero: the separate investing account */}
        <View style={styles.hero}>
          <Text style={[styles.heroEyebrow, { color: colors.textSecondary }]}>
            Investing account · capital at risk
          </Text>
          <Text style={[styles.heroValue, { color: colors.text }]}>US${fmt(account?.equity)}</Text>
          <Text style={[styles.heroChange, { color: up ? colors.success : colors.danger }]}>
            {up ? '+' : '-'}US${fmt(Math.abs(totalPnl))} · {up ? '+' : ''}
            {roi.toFixed(2)}% ROI
          </Text>
          <Text style={[styles.heroFootnote, { color: colors.textSecondary }]}>
            Unrealized US${fmt(account?.unrealizedPnl)} · Realized US${fmt(account?.realizedPnl)} ·{' '}
            {account?.openPositions || 0} open
          </Text>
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

        {/* Investing summary */}
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          <SummaryRow
            colors={colors}
            icon={BarChart3}
            title="Net invested"
            sub="Money moved in from your accounts"
            value={`US$${fmt(account?.netDeposited)}`}
          />
          <SummaryRow
            colors={colors}
            icon={TrendingUp}
            title="Total profit / loss"
            value={`${totalPnl >= 0 ? '+' : '-'}US$${fmt(Math.abs(totalPnl))}`}
            tone={up ? colors.success : colors.danger}
          />
          <SummaryRow
            colors={colors}
            icon={Wallet}
            title="Cash available to trade"
            value={`US$${fmt(account?.balance)}`}
          />
          <SummaryRow
            colors={colors}
            icon={Coins}
            title="Brokerage (crypto)"
            sub={`Wallet cash US$${fmt(totalUsd)}`}
            value={`US$${fmt(cryptoUsdTotal)}`}
          />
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
            No crypto holdings yet. Tap Buy crypto to buy with any of your currency accounts.
          </Text>
        ) : (
          <View style={[styles.card, { backgroundColor: colors.card }]}>
            {visibleHoldings.map((holding) => (
              <View key={holding.asset} style={styles.summaryRow}>
                <CryptoLogo asset={holding.asset} size={34} />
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

      {/* Deposit / withdraw / buy sheet */}
      <Modal
        visible={!!sheetMode}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setSheetMode(null)}
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <TouchableOpacity
            style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}
            activeOpacity={1}
            onPress={() => setSheetMode(null)}
          >
            <TouchableOpacity
              activeOpacity={1}
              onPress={() => {}}
              style={[styles.sheet, { backgroundColor: colors.card }]}
            >
              <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: 12 }}
              >
                <Text style={[styles.sheetTitle, { color: colors.text }]}>
                  {sheetMode === 'deposit'
                    ? 'Add money to investing'
                    : sheetMode === 'withdraw'
                      ? 'Withdraw from investing'
                      : 'Buy crypto'}
                </Text>

                <Text style={[styles.sheetSub, { color: colors.textSecondary }]}>
                  {sheetMode === 'deposit'
                    ? 'Move funds from any currency account into your investing account.'
                    : sheetMode === 'withdraw'
                      ? 'Send profits back to one of your currency accounts.'
                      : 'Buy crypto straight from any of your currency accounts.'}
                </Text>

                {sheetMode === 'buy' ? (
                  <View style={styles.currencyRow}>
                    {CRYPTO_ASSETS.map((asset) => {
                      const selected = asset === cryptoAsset;
                      return (
                        <TouchableOpacity
                          key={asset}
                          style={[styles.cryptoChip, { backgroundColor: selected ? colors.primary : colors.chip }]}
                          onPress={() => setCryptoAsset(asset)}
                        >
                          <CryptoLogo asset={asset} size={16} />
                          <Text
                            style={[styles.currencyChipText, { color: selected ? '#FFFFFF' : colors.textSecondary }]}
                          >
                            {asset}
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
                        style={[styles.currencyChip, { backgroundColor: selected ? colors.primary : colors.chip }]}
                        onPress={() => setSheetCurrency(wallet.currency)}
                      >
                        <Text
                          style={[styles.currencyChipText, { color: selected ? '#FFFFFF' : colors.textSecondary }]}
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
                  {sheetMode === 'withdraw'
                    ? `Investing cash available: US$${fmt(account?.balance)}`
                    : `Available: ${activeWallet?.symbol || ''}${fmt(activeWallet?.balance)}`}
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
                      {sheetMode === 'deposit'
                        ? 'Move to investing'
                        : sheetMode === 'withdraw'
                          ? 'Withdraw to account'
                          : `Buy ${cryptoAsset}`}
                    </Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
            </TouchableOpacity>
          </TouchableOpacity>
        </KeyboardAvoidingView>
      </Modal>

      {/* Live markets */}
      <Modal visible={marketVisible} transparent animationType="fade" onRequestClose={() => setMarketVisible(false)}>
        <View style={[styles.overlay, styles.overlayCenter, { backgroundColor: colors.modalOverlay }]}>
          <View style={[styles.detailCard, { backgroundColor: colors.card }]}>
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
                    style={[styles.marketTab, { backgroundColor: selected ? colors.primary : colors.chip }]}
                    onPress={() => setMarketTab(tab.id)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.marketTabText, { color: selected ? '#FFFFFF' : colors.textSecondary }]}>
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <ScrollView style={{ width: '100%', maxHeight: 340 }} showsVerticalScrollIndicator={false}>
              {marketRows.length === 0 ? (
                <Text style={[styles.sheetSub, { color: colors.textSecondary, marginTop: 12 }]}>
                  Prices are unavailable right now.
                </Text>
              ) : (
                marketRows.map((row) => (
                  <View key={row.key} style={styles.summaryRow}>
                    {row.kind === 'currency' ? (
                      <PairLogo pair={row.pair} code={row.code} size={38} colors={colors} />
                    ) : row.kind === 'crypto' ? (
                      <CryptoLogo asset={row.symbol} size={38} />
                    ) : (
                      <StockLogo symbol={row.symbol} logo={row.logo} size={38} colors={colors} />
                    )}
                    <View style={styles.rowText}>
                      <Text style={[styles.rowTitle, { color: colors.text }]}>{row.title}</Text>
                      <Text style={[styles.rowSub, { color: colors.textSecondary }]} numberOfLines={1}>
                        {row.subtitle}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.rowValue, { color: colors.text }]}>{row.value}</Text>
                      <Text
                        style={[
                          styles.rowSub,
                          { color: row.isUp ? colors.success : colors.danger, fontWeight: '700' },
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
              Simulated live feed · 12 currencies, 5 cryptos, 15 stocks
            </Text>

            <TouchableOpacity
              style={[styles.submitBtn, { backgroundColor: colors.cardSecondary, marginTop: 12 }]}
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
  hero: { alignItems: 'center', paddingTop: 36, paddingHorizontal: 20 },
  heroEyebrow: { fontSize: 12, fontWeight: '600', lineHeight: 17 },
  heroValue: { fontSize: 44, fontWeight: '800', letterSpacing: -1.4, marginTop: 4, lineHeight: 52 },
  heroChange: { fontSize: 13, fontWeight: '700', marginTop: 6, lineHeight: 18 },
  heroFootnote: { fontSize: 11.5, fontWeight: '500', marginTop: 4, lineHeight: 16 },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    marginTop: 32,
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
  actionLabel: { fontSize: 12, fontWeight: '600', textAlign: 'center', lineHeight: 16 },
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
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 15, fontWeight: '700', lineHeight: 20 },
  rowSub: { fontSize: 12.5, fontWeight: '500', lineHeight: 17 },
  rowValue: { fontSize: 14, fontWeight: '700', lineHeight: 20 },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginHorizontal: 20,
    marginTop: 8,
    marginBottom: 10,
    lineHeight: 23,
  },
  loader: { alignSelf: 'flex-start', marginHorizontal: 20, marginBottom: 16 },
  empty: { fontSize: 13, lineHeight: 19, marginHorizontal: 20, marginBottom: 16 },
  overlay: { flex: 1, justifyContent: 'flex-end', padding: 16 },
  overlayCenter: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  sheet: {
    borderRadius: 26,
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 32,
    gap: 18,
    maxHeight: '90%',
  },
  sheetTitle: { fontSize: 17, fontWeight: '700', lineHeight: 23 },
  sheetSub: { fontSize: 12, lineHeight: 18 },
  currencyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 8,
  },
  currencyChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  cryptoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 8,
    paddingRight: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  currencyChipText: { fontSize: 12, fontWeight: '700', lineHeight: 16 },
  input: {
    height: 54,
    borderRadius: 15,
    paddingHorizontal: 16,
    fontSize: 16,
    marginTop: 6,
  },
  balanceHint: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 18,
    marginTop: 2,
  },
  submitBtn: {
    height: 54,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  submitText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', lineHeight: 19 },
  detailCard: { width: '100%', maxHeight: '84%', borderRadius: 22, padding: 20 },
  marketHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  marketTabs: { flexDirection: 'row', gap: 8, marginTop: 10, marginBottom: 4 },
  marketTab: { flex: 1, paddingVertical: 9, borderRadius: 12, alignItems: 'center' },
  marketTabText: { fontSize: 12, fontWeight: '700', lineHeight: 16 },
  marketFootnote: { fontSize: 10.5, lineHeight: 15, marginTop: 8 },

  // Logos
  logoFallback: { alignItems: 'center', justifyContent: 'center' },
  subscript: { position: 'absolute', right: 0, bottom: 0 },
});