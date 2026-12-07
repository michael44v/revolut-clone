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
import QRCode from 'react-native-qrcode-svg';
import {
  TrendingUp,
  ArrowDownLeft,
  ArrowUpRight,
  Repeat,
  CandlestickChart,
  Copy,
  X,
} from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { cryptoService } from '../../services/cryptoService';
import { financialStore } from '../../services/financialStore';
import { apiRequest } from '../../services/api';
import TopBar from '../../components/TopBar';
import FeatureGrid from '../../components/FeatureGrid';
import CryptoConvertModal from '../../components/CryptoConvertModal';
import ActionModal from '../../components/ActionModal';
import { walletService } from '../../services/walletService';
import { transactionService } from '../../services/transactionService';

const FEATURES = [
  { id: 'trade', label: 'Trade', icon: TrendingUp },
  { id: 'receive', label: 'Receive', icon: ArrowDownLeft },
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
  const [receiveVisible, setReceiveVisible] = useState(false);
  const [copied, setCopied] = useState(false);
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
    })();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const btc = useMemo(
    () =>
      holdings.find((h) => String(h.asset).toUpperCase() === 'BTC') || {
        asset: 'BTC',
        name: 'Bitcoin',
        amount: 0,
        usdValue: 0,
      },
    [holdings]
  );

  const otherHoldings = useMemo(
    () => holdings.filter((h) => String(h.asset).toUpperCase() !== 'BTC'),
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

  const handleFeature = (id) => {
    if (id === 'trade') {
      router.push('/trade');
      return;
    }
    if (id === 'receive') {
      setCopied(false);
      setReceiveVisible(true);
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

  const receiveValue = `bitcoin:${user?.tag || 'revtag'}?asset=BTC&label=Revolut%20Clone`;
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
        <View style={[styles.assetCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.assetTop}>
            <View style={styles.assetIdentity}>
              <View style={[styles.btcBadge, { backgroundColor: colors.primaryLight }]}>
                <Text style={[styles.btcBadgeText, { color: colors.primary }]}>BTC</Text>
              </View>
              <View>
                <Text style={[styles.assetName, { color: colors.text }]}>Bitcoin</Text>
                <Text style={[styles.assetSub, { color: colors.textSecondary }]}>
                  ≈ ${Number(btc.usdValue || 0).toFixed(2)}
                </Text>
              </View>
            </View>
            <View style={[styles.changeBadge, { backgroundColor: colors.successLight }]}>
              <TrendingUp size={12} color={colors.success} />
              <Text style={[styles.changeText, { color: colors.success }]}>BTC</Text>
            </View>
          </View>

          <Text style={[styles.assetAmount, { color: colors.text }]}>
            {Number(btc.amount || 0).toFixed(8)} BTC
          </Text>
          <Text style={[styles.assetHint, { color: colors.textMuted }]}>
            {Number(btc.amount) > 0
              ? 'Your Bitcoin balance'
              : 'No Bitcoin yet — buy or receive BTC to get started.'}
          </Text>
          <Text style={[styles.totalHint, { color: colors.textSecondary }]}>
            All crypto ≈ ${totalCryptoUsd.toFixed(2)}
          </Text>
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
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Your crypto assets</Text>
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
                  <View style={[styles.assetIcon, { backgroundColor: colors.cardSecondary }]}>
                    <Text style={[styles.assetIconText, { color: colors.primary }]}>
                      {String(holding.asset).slice(0, 3).toUpperCase()}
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

      {/* Receive */}
      <Modal visible={receiveVisible} transparent animationType="fade">
        <View style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}>
          <View style={[styles.detailCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Receive BTC</Text>
              <TouchableOpacity onPress={() => setReceiveVisible(false)} hitSlop={10} accessibilityLabel="Close">
                <X size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <View style={styles.qrWrap}>
              <QRCode value={receiveValue} size={168} backgroundColor="#FFFFFF" color="#111318" />
            </View>
            <Text style={[styles.receiveTag, { color: colors.text }]}>{user?.tag || 'your revtag'}</Text>
            <Text style={[styles.receiveHint, { color: colors.textSecondary }]}>
              Share this receive address to get Bitcoin into your account.
            </Text>
            <TouchableOpacity
              style={[styles.copyBtn, { backgroundColor: colors.primary }]}
              onPress={async () => {
                await Clipboard.setStringAsync(receiveValue);
                setCopied(true);
              }}
              activeOpacity={0.85}
            >
              <Copy size={15} color="#FFFFFF" />
              <Text style={styles.copyBtnText}>{copied ? 'Copied' : 'Copy address'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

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
});
