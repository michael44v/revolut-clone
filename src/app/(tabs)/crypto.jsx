import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import {
  TrendingUp,
  ArrowDownLeft,
  ArrowUpRight,
  Repeat,
  CandlestickChart,
} from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { cryptoService } from '../../services/cryptoService';
import { financialStore } from '../../services/financialStore';
import { apiRequest } from '../../services/api';
import TopBar from '../../components/TopBar';
import CryptoLogo from '../../components/CryptoLogo';
import FeatureGrid from '../../components/FeatureGrid';
import CryptoConvertModal from '../../components/CryptoConvertModal';
import CryptoDepositModal from '../../components/CryptoDepositModal';
import ActionModal from '../../components/ActionModal';
import ReceiptModal from '../../components/ReceiptModal';
import { buildCryptoDepositReceipt } from '../../utils/receipt';
import { walletService } from '../../services/walletService';
import { transactionService } from '../../services/transactionService';

const FEATURES = [
  { id: 'trade', label: 'Trade', icon: TrendingUp },
  { id: 'deposit', label: 'Deposit', icon: ArrowDownLeft },
  { id: 'send', label: 'Send', icon: ArrowUpRight },
  { id: 'request', label: 'Request', icon: Repeat },
];

const shortAddress = (addr = '') =>
  addr.length > 20 ? `${addr.slice(0, 8)}…${addr.slice(-6)}` : addr;

const usd = (n) =>
  `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function CryptoScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user } = useAuth();

  const [holdings, setHoldings] = useState([]);
  const [rates, setRates] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');

  const [cryptoVisible, setCryptoVisible] = useState(false);
  const [cryptoMode, setCryptoMode] = useState('convert');
  const [depositVisible, setDepositVisible] = useState(false);
  const [depositAsset, setDepositAsset] = useState('BTC');
  const [depositAssets, setDepositAssets] = useState([]);
  const [deposits, setDeposits] = useState([]);
  const [selectedDeposit, setSelectedDeposit] = useState(null);
  const [copiedAsset, setCopiedAsset] = useState('');
  const [requestVisible, setRequestVisible] = useState(false);
  const [wallets, setWallets] = useState([]);
  const [pinSetupVisible, setPinSetupVisible] = useState(false);

  const load = useCallback(async () => {
    const [holdRes, depRes] = await Promise.all([
      cryptoService.getHoldings(),
      cryptoService.listDeposits(),
    ]);
    if (holdRes.success) {
      setHoldings(Array.isArray(holdRes.data?.holdings) ? holdRes.data.holdings : []);
      setRates(holdRes.data?.rates || {});
      setError('');
    } else {
      setHoldings([]);
      setRates({});
      setError(holdRes.message || 'Crypto unavailable');
    }
    if (depRes.success) {
      setDeposits(Array.isArray(depRes.data?.deposits) ? depRes.data.deposits : []);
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

  useEffect(() => {
    (async () => {
      const res = await walletService.getWallets();
      if (res.success) setWallets(Array.isArray(res.data?.wallets) ? res.data.wallets : []);
      const info = await cryptoService.getDepositInfo();
      if (info.success) {
        setDepositAssets(Array.isArray(info.data.addresses) ? info.data.addresses : []);
      }
    })();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const holdingFor = (asset) =>
    holdings.find((h) => String(h.asset).toUpperCase() === asset) || { amount: 0, usdValue: 0 };

  // The coins with a deposit address belong to the list above, so the list
  // below only shows the other coins the user holds.
  const otherHoldings = useMemo(
    () => holdings.filter((h) => !['BTC', 'ETH', 'USDT'].includes(String(h.asset).toUpperCase())),
    [holdings]
  );

  const totalCryptoUsd = useMemo(
    () => holdings.reduce((sum, h) => sum + (Number(h.usdValue) || 0), 0),
    [holdings]
  );

  const openCrypto = (mode) => {
    setCryptoMode(mode);
    setCryptoVisible(true);
  };

  const openDeposit = (asset = 'BTC') => {
    setDepositAsset(asset);
    setCopiedAsset('');
    setDepositVisible(true);
  };

  const copyAddress = async (item) => {
    await Clipboard.setStringAsync(item.address);
    setCopiedAsset(item.asset);
    setTimeout(() => setCopiedAsset(''), 1500);
  };

  const handleFeature = (id) => {
    if (id === 'trade') {
      router.push('/trade');
      return;
    }
    if (id === 'deposit') {
      openDeposit('BTC');
      return;
    }
    if (id === 'send') {
      openCrypto('send');
      return;
    }
    setRequestVisible(true);
  };

  const handleCryptoConvert = async (payload) => {
    const res = await cryptoService.convertToCash({
      asset: payload.asset,
      amount: payload.amount,
      toCurrency: payload.toCurrency,
      recipient: payload.recipient,
    });
    if (res.success) await load();
    return res;
  };

  const handleCryptoBuy = async (payload) => {
    const res = await cryptoService.buyCrypto({
      asset: payload.asset,
      amount: payload.amount,
      fromCurrency: payload.fromCurrency,
    });
    if (res.success) await load();
    return res;
  };

  const handleCryptoSend = async (payload) => {
    try {
      const pinRes = await apiRequest('/auth/pin/status');
      if (!pinRes?.success || !pinRes?.data?.hasPin) {
        setPinSetupVisible(true);
        return { success: false, message: 'Transaction PIN required' };
      }
    } catch (_e) {}
    if (user?.kycStatus !== 'verified') {
      Alert.alert('KYC Required', 'Complete KYC verification before sending crypto.');
      return { success: false, message: 'KYC verification required' };
    }
    const res = await cryptoService.sendCrypto({
      asset: payload.asset,
      amount: payload.amount,
      destinationType: payload.destinationType,
      destination: payload.destination,
      pin: payload.pin,
    });
    if (res.success) await load();
    return res;
  };

  const handleCryptoRequest = async ({ fromName, amount, currency, note }) => {
    const res = await transactionService.createSimulatedRequest({ fromName, amount, currency, note });
    return res;
  };

  const term = search.trim().toLowerCase();
  const visibleHoldings = term
    ? otherHoldings.filter((h) => `${h.asset} ${h.name}`.toLowerCase().includes(term))
    : otherHoldings;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <TopBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search crypto assets"
        actionIcon={CandlestickChart}
        actionLabel="Open trading"
        onActionPress={() => router.push('/trade')}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      >
        {/* Balance */}
        <View style={styles.hero}>
          <Text style={[styles.heroLabel, { color: colors.textSecondary }]}>Crypto balance</Text>
          <Text style={[styles.heroAmount, { color: colors.text }]}>{usd(totalCryptoUsd)}</Text>
        </View>

        <FeatureGrid items={FEATURES} onPress={handleFeature} />

        {/* Deposit wallets */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Wallets</Text>

          {depositAssets.length === 0 ? (
            <Text style={[styles.empty, { color: colors.textSecondary }]}>
              Loading deposit addresses…
            </Text>
          ) : (
            <View style={[styles.ledger, { borderTopColor: colors.border }]}>
              {depositAssets.map((item) => {
                const holding = holdingFor(item.asset);
                const amount = Number(holding.amount || 0);
                const copied = copiedAsset === item.asset;
                return (
                  <TouchableOpacity
                    key={item.asset}
                    style={[styles.walletRow, { borderBottomColor: colors.borderSubtle }]}
                    onPress={() => openDeposit(item.asset)}
                    activeOpacity={0.6}
                  >
                    <View style={styles.walletMain}>
                      <CryptoLogo asset={item.asset} size={36} />
                      <View style={styles.walletText}>
                        <Text style={[styles.assetName, { color: colors.text }]}>{item.name}</Text>
                        <Text style={[styles.assetSub, { color: colors.textSecondary }]}>
                          {item.networkLabel}
                        </Text>
                      </View>
                      <View style={styles.walletValue}>
                        <Text style={[styles.valueUsd, { color: colors.text }]}>
                          {usd(holding.usdValue)}
                        </Text>
                        <Text style={[styles.assetSub, { color: colors.textSecondary }]}>
                          {amount.toFixed(6)} {item.asset}
                        </Text>
                      </View>
                    </View>

                    <TouchableOpacity
                      onPress={() => copyAddress(item)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      style={styles.addressLine}
                    >
                      <Text style={[styles.addressText, { color: colors.textMuted }]} numberOfLines={1}>
                        {shortAddress(item.address)}
                      </Text>
                      <Text style={[styles.copyLink, { color: copied ? colors.success : colors.primary }]}>
                        {copied ? 'Copied' : 'Copy'}
                      </Text>
                    </TouchableOpacity>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>

        {/* Other holdings */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Other assets</Text>
          {loading ? (
            <ActivityIndicator color={colors.primary} style={{ alignSelf: 'flex-start' }} />
          ) : visibleHoldings.length === 0 ? (
            <Text style={[styles.empty, { color: colors.textSecondary }]}>
              {error || 'No other crypto assets yet.'}
            </Text>
          ) : (
            <View style={[styles.ledger, { borderTopColor: colors.border }]}>
              {visibleHoldings.map((holding) => (
                <View
                  key={holding.asset}
                  style={[styles.row, { borderBottomColor: colors.borderSubtle }]}
                >
                  <CryptoLogo asset={holding.asset} size={32} />
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: colors.text }]}>
                      {holding.name || holding.asset}
                    </Text>
                    <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                      {Number(holding.amount).toFixed(6)} {holding.asset}
                    </Text>
                  </View>
                  <Text style={[styles.rowValue, { color: colors.text }]}>{usd(holding.usdValue)}</Text>
                </View>
              ))}
            </View>
          )}
        </View>

        {/* Your deposits */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Your deposits</Text>
          {deposits.length === 0 ? (
            <Text style={[styles.empty, { color: colors.textSecondary }]}>
              No crypto deposits yet.
            </Text>
          ) : (
            <View style={[styles.ledger, { borderTopColor: colors.border }]}>
              {deposits.map((item) => {
                const statusColor =
                  item.status === 'approved'
                    ? colors.success
                    : item.status === 'rejected'
                    ? colors.danger
                    : colors.textMuted;
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[styles.row, { borderBottomColor: colors.borderSubtle }]}
                    onPress={() => setSelectedDeposit(item)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.rowText}>
                      <Text style={[styles.rowTitle, { color: colors.text }]}>
                        ${Number(item.amount || 0).toFixed(2)} · {item.asset}
                      </Text>
                      <Text style={[styles.rowSub, { color: colors.textSecondary }]} numberOfLines={1}>
                        {item.date}
                        {item.txHash ? ` · ${String(item.txHash).slice(0, 12)}…` : ''}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 3 }}>
                      <Text style={[styles.rowValue, { color: statusColor, textTransform: 'capitalize' }]}>
                        {item.status}
                      </Text>
                      <Text style={[styles.rowSub, { color: colors.primary, fontWeight: '600' }]}>Receipt</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>

        <TouchableOpacity
          style={[styles.tradeBtn, { backgroundColor: colors.primary }]}
          onPress={() => router.push('/trade')}
          activeOpacity={0.85}
        >
          <Text style={styles.tradeBtnText}>Trade crypto</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Deposit crypto: fixed addresses, admin reviews, USD balance credited */}
      <CryptoDepositModal
        key={depositAsset}
        visible={depositVisible}
        initialAsset={depositAsset}
        onClose={() => setDepositVisible(false)}
      />

      <ReceiptModal
        visible={!!selectedDeposit}
        receipt={buildCryptoDepositReceipt(selectedDeposit, user)}
        onClose={() => setSelectedDeposit(null)}
      />

      {/* Request */}
      <ActionModal
        visible={requestVisible}
        actionType="request"
        wallets={wallets}
        onClose={() => setRequestVisible(false)}
        onSubmitRequest={handleCryptoRequest}
      />

      <CryptoConvertModal
        visible={cryptoVisible}
        mode={cryptoMode}
        holdings={holdings}
        rates={rates}
        wallets={wallets}
        holdingsError={error}
        onClose={() => setCryptoVisible(false)}
        onConvert={handleCryptoConvert}
        onBuy={handleCryptoBuy}
        onSend={handleCryptoSend}
      />

      <Modal visible={pinSetupVisible} transparent animationType="fade">
        <View style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}>
          <View style={[styles.detailCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>Set a transaction PIN</Text>
            <Text style={[styles.receiveHint, { color: colors.textSecondary }]}>
              You need a transaction PIN before you can send crypto. Set one in your profile.
            </Text>
            <TouchableOpacity
              style={[styles.copyBtn, { backgroundColor: colors.primary }]}
              onPress={() => {
                setPinSetupVisible(false);
                router.push('/(tabs)/profile');
              }}
            >
              <Text style={styles.copyBtnText}>Set PIN</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.copyBtn, { backgroundColor: colors.cardSecondary }]}
              onPress={() => setPinSetupVisible(false)}
            >
              <Text style={[styles.copyBtnText, { color: colors.text }]}>Not now</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const tabular = { fontVariant: ['tabular-nums'] };

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingTop: 8, paddingBottom: 32 },

  hero: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20 },
  heroLabel: { fontSize: 13, fontWeight: '500' },
  heroAmount: { fontSize: 40, fontWeight: '700', letterSpacing: -1.2, marginTop: 4, ...tabular },

  section: { marginHorizontal: 20, marginTop: 28, gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '600' },
  empty: { fontSize: 13, lineHeight: 19 },

  ledger: { borderTopWidth: StyleSheet.hairlineWidth },

  walletRow: {
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  walletMain: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  walletText: { flex: 1 },
  walletValue: { alignItems: 'flex-end' },
  assetName: { fontSize: 15, fontWeight: '600' },
  assetSub: { fontSize: 12, marginTop: 2, ...tabular },
  valueUsd: { fontSize: 15, fontWeight: '600', ...tabular },
  addressLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 48,
  },
  addressText: { fontSize: 12, ...tabular },
  copyLink: { fontSize: 12, fontWeight: '600' },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 14, fontWeight: '600' },
  rowSub: { fontSize: 12, ...tabular },
  rowValue: { fontSize: 14, fontWeight: '600', ...tabular },

  tradeBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 48,
    marginHorizontal: 20,
    marginTop: 32,
    borderRadius: 10,
  },
  tradeBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },

  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  detailCard: { width: '100%', borderRadius: 14, borderWidth: 1, padding: 20, alignItems: 'center' },
  modalTitle: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  receiveHint: { fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 6 },
  copyBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 46,
    width: '100%',
    borderRadius: 10,
    marginTop: 12,
  },
  copyBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
});