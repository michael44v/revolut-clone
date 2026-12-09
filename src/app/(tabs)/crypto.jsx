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
  Copy,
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
import { walletService } from '../../services/walletService';
import { transactionService } from '../../services/transactionService';

const FEATURES = [
  { id: 'trade', label: 'Trade', icon: TrendingUp },
  { id: 'deposit', label: 'Deposit', icon: ArrowDownLeft },
  { id: 'send', label: 'Send', icon: ArrowUpRight },
  { id: 'request', label: 'Request', icon: Repeat },
];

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
  const [copiedAsset, setCopiedAsset] = useState('');
  const [requestVisible, setRequestVisible] = useState(false);
  const [wallets, setWallets] = useState([]);
  const [pinSetupVisible, setPinSetupVisible] = useState(false);

  const load = useCallback(async () => {
    const res = await cryptoService.getHoldings();
    if (res.success) {
      setHoldings(Array.isArray(res.data?.holdings) ? res.data.holdings : []);
      setRates(res.data?.rates || {});
      setError('');
    } else {
      setHoldings([]);
      setRates({});
      setError(res.message || 'Crypto unavailable');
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

  // The coins with a deposit address belong to the cards above, so the list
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
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Your crypto</Text>
            <Text style={[styles.totalHint, { color: colors.textSecondary }]}>
              All crypto ≈ ${totalCryptoUsd.toFixed(2)}
            </Text>
          </View>

          {depositAssets.length === 0 ? (
            <Text style={[styles.empty, { color: colors.textSecondary }]}>
              Deposit addresses are loading…
            </Text>
          ) : (
            depositAssets.map((item) => {
              const holding = holdingFor(item.asset);
              const amount = Number(holding.amount || 0);
              return (
                <TouchableOpacity
                  key={item.asset}
                  style={[styles.coinCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                  onPress={() => openDeposit(item.asset)}
                  activeOpacity={0.85}
                >
                  <View style={styles.assetTop}>
                    <View style={styles.assetIdentity}>
                      <CryptoLogo asset={item.asset} size={42} />
                      <View>
                        <Text style={[styles.assetName, { color: colors.text }]}>{item.name}</Text>
                        <Text style={[styles.assetSub, { color: colors.textSecondary }]}>
                          {item.networkLabel}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.coinAmount}>
                      <Text style={[styles.coinBalance, { color: colors.text }]}>
                        {amount.toFixed(8)} {item.asset}
                      </Text>
                      <Text style={[styles.assetSub, { color: colors.textSecondary }]}>
                        ≈ ${Number(holding.usdValue || 0).toFixed(2)}
                      </Text>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.addressRow,
                      { backgroundColor: colors.cardSecondary, borderColor: colors.border },
                    ]}
                  >
                    <Text
                      style={[styles.addressText, { color: colors.textSecondary }]}
                      numberOfLines={1}
                    >
                      {item.address}
                    </Text>
                    <TouchableOpacity onPress={() => copyAddress(item)} hitSlop={8}>
                      <Copy size={15} color={colors.primary} />
                    </TouchableOpacity>
                  </View>

                  <View style={styles.coinFooter}>
                    <Text style={[styles.coinHint, { color: colors.textMuted }]}>
                      {copiedAsset === item.asset ? 'Address copied' : 'Tap to deposit'}
                    </Text>
                    <View style={[styles.changeBadge, { backgroundColor: colors.successLight }]}>
                      <TrendingUp size={12} color={colors.success} />
                      <Text style={[styles.changeText, { color: colors.success }]}>Deposit</Text>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </View>

        <FeatureGrid items={FEATURES} onPress={handleFeature} />

        <TouchableOpacity
          style={[styles.tradeBtn, { backgroundColor: colors.primary }]}
          onPress={() => router.push('/trade')}
          activeOpacity={0.85}
        >
          <CandlestickChart size={18} color="#FFFFFF" />
          <Text style={styles.tradeBtnText}>Trade crypto</Text>
        </TouchableOpacity>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Other crypto holdings</Text>
          {loading ? (
            <ActivityIndicator color={colors.primary} style={{ alignSelf: 'flex-start' }} />
          ) : visibleHoldings.length === 0 ? (
            <Text style={[styles.empty, { color: colors.textSecondary }]}>
              {error || 'No other crypto assets yet.'}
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
                  <CryptoLogo asset={holding.asset} size={38} />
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

      {/* Deposit crypto: fixed addresses, admin reviews, USD balance credited */}
      <CryptoDepositModal
        key={depositAsset}
        visible={depositVisible}
        initialAsset={depositAsset}
        onClose={() => setDepositVisible(false)}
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
            <Text style={[styles.modalTitle, { color: colors.text }]}>Transaction PIN required</Text>
            <Text style={[styles.receiveHint, { color: colors.textSecondary }]}>
              Set a transaction PIN in your profile before sending crypto.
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
              <Text style={[styles.copyBtnText, { color: colors.text }]}>Later</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingTop: 16, paddingBottom: 28 },
  assetCard: {
    marginHorizontal: 20,
    marginBottom: 22,
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
  },
  assetTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  assetIdentity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  btcBadge: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btcBadgeText: { fontSize: 13, fontWeight: '800' },
  assetName: { fontSize: 16, fontWeight: '700' },
  assetSub: { fontSize: 12, marginTop: 1 },
  changeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  changeText: { fontSize: 11, fontWeight: '700' },
  assetAmount: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.8,
    marginTop: 16,
  },
  assetHint: { fontSize: 12, marginTop: 2 },
  totalHint: { fontSize: 12, fontWeight: '600', marginTop: 10 },
  tradeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 50,
    marginHorizontal: 20,
    marginBottom: 24,
    borderRadius: 16,
  },
  tradeBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  section: { marginHorizontal: 20, marginBottom: 22, gap: 10 },
  sectionTitle: { fontSize: 17, fontWeight: '700', letterSpacing: -0.2 },
  listCard: { borderRadius: 18, borderWidth: 1, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
  assetIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  assetIconText: { fontSize: 10, fontWeight: '800' },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 14, fontWeight: '600' },
  rowSub: { fontSize: 11 },
  rowValue: { fontSize: 14, fontWeight: '700' },
  empty: { fontSize: 13, lineHeight: 19 },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: 'transparent' },
  detailCard: { width: '100%', borderRadius: 22, borderWidth: 1, padding: 20, alignItems: 'center' },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
  },
  modalTitle: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  qrWrap: {
    marginTop: 16,
    padding: 12,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
  },
  receiveTag: { fontSize: 15, fontWeight: '700', marginTop: 14 },
  receiveHint: { fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 6 },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 46,
    width: '100%',
    borderRadius: 14,
    marginTop: 12,
  },
  copyBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  coinCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  coinAmount: { alignItems: 'flex-end' },
  coinBalance: { fontSize: 13, fontWeight: '700' },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  addressText: { flex: 1, fontSize: 11, fontWeight: '600' },
  coinFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  coinHint: { fontSize: 11, fontWeight: '600' },
});
