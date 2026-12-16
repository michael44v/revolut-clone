import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ScrollView,
  RefreshControl,
  StyleSheet,
  View,
  Alert,
  Modal,
  Text,
  TouchableOpacity,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Send,
  ArrowDownLeft,
  Repeat,
  TrendingUp,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Check,
  Wallet,
  Coins,
} from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { walletService } from '../../services/walletService';
import { apiRequest } from '../../services/api';
import { transactionService } from '../../services/transactionService';
import { cardService } from '../../services/dashboardService';
import { cryptoService } from '../../services/cryptoService';
import { financialStore } from '../../services/financialStore';

import TopBar from '../../components/TopBar';
import RecentTransactions from '../../components/RecentTransactions';
import CardSummary from '../../components/CardSummary';
import CryptoConvertModal from '../../components/CryptoConvertModal';
import ActionModal from '../../components/ActionModal';
import { DashboardSkeleton } from '../../components/SkeletonLoader';

const FEATURES = [
  { id: 'send', label: 'Send', icon: Send },
  { id: 'request', label: 'Request', icon: ArrowDownLeft },
  { id: 'exchange', label: 'Exchange', icon: Repeat },
  { id: 'trade', label: 'Trade', icon: TrendingUp },
];

export default function HomeScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user } = useAuth();

  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [wallets, setWallets] = useState([]);
  const [totalUsd, setTotalUsd] = useState(0);
  const [activeCurrency, setActiveCurrency] = useState('USD');
  const [accountPickerOpen, setAccountPickerOpen] = useState(false);
  const [transactions, setTransactions] = useState([]);
  const [cards, setCards] = useState([]);
  const [cardsLoading, setCardsLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [activeModalAction, setActiveModalAction] = useState(null);
  const [sendSheetOpen, setSendSheetOpen] = useState(false);
  const [selectedTx, setSelectedTx] = useState(null);
  const [pinSetupVisible, setPinSetupVisible] = useState(false);

  const [cryptoVisible, setCryptoVisible] = useState(false);
  const [cryptoMode, setCryptoMode] = useState('convert');
  const [cryptoHoldings, setCryptoHoldings] = useState([]);
  const [cryptoRates, setCryptoRates] = useState({});
  const [cryptoError, setCryptoError] = useState('');

  const loadData = useCallback(async (isSilent = false) => {
    if (!isSilent && wallets.length === 0) {
      setIsLoading(true);
    }
    try {
      const [walletRes, txRes, cardRes] = await Promise.all([
        walletService.getWallets(),
        transactionService.getTransactions(20),
        cardService.getCards(),
      ]);

      if (walletRes.success) {
        const walletList = Array.isArray(walletRes.data?.wallets) ? walletRes.data.wallets : [];
        setWallets(walletList);
        setTotalUsd(Number(walletRes.data?.totalUsdEquivalent) || 0);
      }

      if (txRes.success) {
        const list = Array.isArray(txRes.data?.transactions) ? txRes.data.transactions : [];
        const sorted = [...list].sort((a, b) => {
          const ta = a?.timestamp ? new Date(a.timestamp).getTime() : 0;
          const tb = b?.timestamp ? new Date(b.timestamp).getTime() : 0;
          return tb - ta;
        });
        setTransactions(sorted);
      }

      if (cardRes?.success) {
        const cardList = Array.isArray(cardRes.data)
          ? cardRes.data
          : Array.isArray(cardRes.data?.cards)
            ? cardRes.data.cards
            : [];
        setCards(cardList);
      } else {
        setCards([]);
      }
      setCardsLoading(false);
    } catch (e) {
      console.warn('Error loading dashboard data from backend:', e);
    } finally {
      setIsLoading(false);
    }
  }, [wallets.length]);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      if (isMounted) await loadData();
    })();

    // The app-wide sync watcher and push reload this screen when balance data
    // changes. A slower poll stays as a fallback.
    const interval = setInterval(() => {
      if (isMounted) loadData(true);
    }, 15000);

    const unsubscribe = financialStore.subscribe(() => {
      if (isMounted) loadData(true);
    });

    return () => {
      isMounted = false;
      clearInterval(interval);
      unsubscribe();
    };
  }, [loadData]);

  // Load crypto only when the crypto sheet is opened.
  useEffect(() => {
    if (!cryptoVisible) return undefined;
    let isMounted = true;
    (async () => {
      const res = await cryptoService.getHoldings();
      if (!isMounted) return;
      setCryptoHoldings(res.success ? res.data.holdings || [] : []);
      setCryptoRates(res.success ? res.data.rates || {} : {});
      setCryptoError(res.success ? '' : res.message || '');
    })();
    return () => {
      isMounted = false;
    };
  }, [cryptoVisible]);

  const activeWallet = useMemo(
    () => wallets.find((w) => w.currency === activeCurrency) || wallets[0] || null,
    [wallets, activeCurrency]
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData(false);
    setRefreshing(false);
  };

  const handleFeaturePress = (id) => {
    if (id === 'send') {
      setSendSheetOpen(true);
      return;
    }
    if (id === 'trade') {
      router.push('/trade');
      return;
    }
    setActiveModalAction(id);
  };

  const handleAddMoney = async (currency, amount) => {
    await walletService.addFunds(currency, amount);
    await loadData(true);
  };

  const handleTransfer = async ({ recipientName, amount, currency, reference, totpCode, pin }) => {
    try {
      const pinRes = await apiRequest('/auth/pin/status');
      if (!pinRes?.success || !pinRes?.data?.hasPin) {
        setPinSetupVisible(true);
        return { success: false, message: 'Transaction PIN required' };
      }
    } catch (_e) {}
    if (user?.kycStatus !== 'verified') {
      Alert.alert('KYC Required', 'Complete KYC verification in your Profile before transferring money.');
      return { success: false, message: 'KYC verification required' };
    }
    const res = await transactionService.createSimulatedTransfer({
      recipientName,
      amount,
      currency,
      reference,
      totpCode,
      pin,
    });
    await loadData(true);
    return res;
  };

  const handleRequest = async ({ fromName, amount, currency, note }) => {
    if (user?.kycStatus !== 'verified') {
      Alert.alert('KYC Required', 'Complete KYC verification in your Profile before requesting money.');
      return { success: false, message: 'KYC verification required' };
    }
    const res = await transactionService.createSimulatedRequest({
      fromName,
      amount,
      currency,
      note,
    });
    await loadData(true);
    return res;
  };

  const handleExchange = async ({ fromCurrency, toCurrency, amount }) => {
    const res = await walletService.convertCurrency(fromCurrency, toCurrency, amount);
    await loadData(true);
    return res;
  };

  const openCrypto = (mode) => {
    setCryptoMode(mode);
    setSendSheetOpen(false);
    setCryptoVisible(true);
  };

  const handleCryptoConvert = async (payload) => {
    const res = await cryptoService.convertToCash({
      asset: payload.asset,
      amount: payload.amount,
      toCurrency: payload.toCurrency,
      recipient: payload.recipient,
    });
    await loadData(true);
    return res;
  };

  const handleCryptoBuy = async (payload) => {
    const res = await cryptoService.buyCrypto({
      asset: payload.asset,
      amount: payload.amount,
      fromCurrency: payload.fromCurrency,
    });
    await loadData(true);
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
      Alert.alert('KYC Required', 'Complete KYC verification in your Profile before sending crypto.');
      return { success: false, message: 'KYC verification required' };
    }
    const res = await cryptoService.sendCrypto({
      asset: payload.asset,
      amount: payload.amount,
      destinationType: payload.destinationType,
      destination: payload.destination,
      pin: payload.pin,
    });
    await loadData(true);
    return res;
  };

  const searchTerm = search.trim().toLowerCase();
  const matchedTransactions = searchTerm
    ? transactions.filter((tx) =>
        `${tx.title || ''} ${tx.category || ''} ${tx.reference || ''}`
          .toLowerCase()
          .includes(searchTerm)
      )
    : transactions;
  const visibleTransactions = searchTerm
    ? matchedTransactions.slice(0, 12)
    : matchedTransactions.slice(0, 3);

  const balance = Number(activeWallet?.balance) || 0;
  const symbol = activeWallet?.symbol || '$';
  const currencyCode = activeWallet?.currency || 'USD';

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
<LinearGradient
  colors={[colors.primaryLight + '40', colors.background]}
  style={styles.topGradient}
  pointerEvents="none"
/>
      <TopBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search"
        actionIcon={CreditCard}
        actionLabel="My cards"
        onActionPress={() => router.push('/(tabs)/cards')}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {isLoading && !refreshing ? (
          <DashboardSkeleton />
        ) : (
          <>
            {/* Hero balance */}
            <View style={styles.hero}>
              <Text style={[styles.heroEyebrow, { color: colors.textSecondary }]}>
                Personal · {currencyCode}
              </Text>
              <Text style={[styles.heroBalance, { color: colors.text }]}>
                {currencyCode}
                {symbol}
                {balance.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </Text>
              <TouchableOpacity
  style={[styles.accountsBtn, { backgroundColor: colors.card, borderColor: colors.border + '55' }]}
  onPress={() => setAccountPickerOpen(true)}
  activeOpacity={0.85}
>
                <Text style={[styles.accountsBtnText, { color: colors.text }]}>Accounts</Text>
              </TouchableOpacity>
            </View>

            {/* Page dots */}
            <View style={styles.dotsRow}>
              <View style={[styles.dot, { backgroundColor: colors.border }]} />
              <View style={[styles.dot, styles.dotActive, { backgroundColor: colors.textSecondary }]} />
              <View style={[styles.dot, { backgroundColor: colors.border }]} />
            </View>

            {/* Quick actions */}
            <View style={styles.actionsRow}>
              {FEATURES.map((feature) => {
                const Icon = feature.icon;
                return (
                  <TouchableOpacity
                    key={feature.id}
                    style={styles.actionItem}
                    onPress={() => handleFeaturePress(feature.id)}
                    activeOpacity={0.75}
                  >
                    <View
                      style={[
                        styles.actionCircle,
                        { backgroundColor: colors.card, borderColor: colors.border },
                      ]}
                    >
                      <Icon size={21} color={colors.text} />
                    </View>
                    <Text style={[styles.actionLabel, { color: colors.text }]} numberOfLines={1}>
                      {feature.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <RecentTransactions
              transactions={visibleTransactions}
              onSelectTransaction={(tx) => setSelectedTx(tx)}
              onSeeAll={() => router.push('/(tabs)/payments')}
              seeAllLabel="See all"
              title={searchTerm ? 'Search results' : 'Transactions'}
            />

            <CardSummary
              title="Cards"
              cards={cards}
              loading={cardsLoading}
              onAddCard={() => router.push('/(tabs)/cards')}
              onCardPress={() => router.push('/(tabs)/cards')}
            />

            {/* Total wealth */}
            <View style={styles.wealthBlock}>
              <TouchableOpacity
                style={styles.wealthHeader}
                onPress={() => router.push('/analytics')}
                activeOpacity={0.7}
              >
                <Text style={[styles.wealthLabel, { color: colors.textSecondary }]}>Total wealth</Text>
                <ChevronRight size={14} color={colors.textSecondary} />
              </TouchableOpacity>
              <Text style={[styles.wealthValue, { color: colors.text }]}>
                ${totalUsd.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </Text>
            </View>
          </>
        )}
      </ScrollView>

      {/* Account type picker */}
      <Modal visible={accountPickerOpen} transparent animationType="fade">
        <TouchableOpacity
          style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}
          activeOpacity={1}
          onPress={() => setAccountPickerOpen(false)}
        >
          <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.sheetTitle, { color: colors.text }]}>Account type</Text>
            <Text style={[styles.sheetSub, { color: colors.textSecondary }]}>
              Choose which currency account your home screen shows.
            </Text>
            {wallets.map((wallet) => {
              const selected = wallet.currency === activeWallet?.currency;
              return (
                <TouchableOpacity
                  key={wallet.id}
                  style={[
                    styles.optionRow,
                    {
                      backgroundColor: selected ? colors.primaryLight : colors.cardSecondary,
                      borderColor: selected ? colors.primary : colors.border,
                    },
                  ]}
                  onPress={() => {
                    setActiveCurrency(wallet.currency);
                    setAccountPickerOpen(false);
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={styles.accountFlag}>{wallet.flag}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.optionTitle, { color: colors.text }]}>
                      {wallet.currency} account
                    </Text>
                    <Text style={[styles.optionSub, { color: colors.textSecondary }]}>
                      {wallet.name}
                    </Text>
                  </View>
                  <Text style={[styles.optionValue, { color: colors.text }]}>
                    {wallet.symbol}
                    {Number(wallet.balance).toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </Text>
                  {selected ? <Check size={16} color={colors.primary} /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Send chooser: deposit or crypto */}
      <Modal visible={sendSheetOpen} transparent animationType="fade">
        <TouchableOpacity
          style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}
          activeOpacity={1}
          onPress={() => setSendSheetOpen(false)}
        >
          <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.sheetTitle, { color: colors.text }]}>Send</Text>
            <Text style={[styles.sheetSub, { color: colors.textSecondary }]}>
              Transfer to another user, deposit money, or move your crypto.
            </Text>

            <TouchableOpacity
              style={[styles.optionRow, { backgroundColor: colors.cardSecondary, borderColor: colors.border }]}
              onPress={() => {
                setSendSheetOpen(false);
                setActiveModalAction('send');
              }}
              activeOpacity={0.8}
            >
              <View style={[styles.optionIcon, { backgroundColor: colors.primaryLight }]}>
                <Send size={18} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.optionTitle, { color: colors.text }]}>Transfer</Text>
                <Text style={[styles.optionSub, { color: colors.textSecondary }]}>
                  Send money to another Revolut user
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.optionRow, { backgroundColor: colors.cardSecondary, borderColor: colors.border }]}
              onPress={() => {
                setSendSheetOpen(false);
                setActiveModalAction('add');
              }}
              activeOpacity={0.8}
            >
              <View style={[styles.optionIcon, { backgroundColor: colors.primaryLight }]}>
                <Wallet size={18} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.optionTitle, { color: colors.text }]}>Deposit</Text>
                <Text style={[styles.optionSub, { color: colors.textSecondary }]}>
                  Add money to your {activeWallet?.currency || 'USD'} account
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.optionRow, { backgroundColor: colors.cardSecondary, borderColor: colors.border }]}
              onPress={() => openCrypto('convert')}
              activeOpacity={0.8}
            >
              <View style={[styles.optionIcon, { backgroundColor: colors.primaryLight }]}>
                <Coins size={18} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.optionTitle, { color: colors.text }]}>Crypto</Text>
                <Text style={[styles.optionSub, { color: colors.textSecondary }]}>
                  Send or convert your crypto holdings
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      <ActionModal
        visible={!!activeModalAction}
        actionType={activeModalAction}
        wallets={wallets}
        onClose={() => setActiveModalAction(null)}
        onAddMoney={handleAddMoney}
        onSubmitTransfer={handleTransfer}
        onSubmitRequest={handleRequest}
        onSubmitExchange={handleExchange}
      />

      <CryptoConvertModal
        visible={cryptoVisible}
        mode={cryptoMode}
        holdings={cryptoHoldings}
        rates={cryptoRates}
        wallets={wallets}
        holdingsError={cryptoError}
        onClose={() => setCryptoVisible(false)}
        onConvert={handleCryptoConvert}
        onBuy={handleCryptoBuy}
        onSend={handleCryptoSend}
      />

      {/* Transaction details */}
      {selectedTx ? (
        <Modal visible={!!selectedTx} transparent animationType="fade">
          <View style={[styles.overlay, styles.overlayCenter, { backgroundColor: colors.modalOverlay }]}>
            <View style={[styles.detailCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.detailTitle, { color: colors.text }]}>{selectedTx.title}</Text>
              <Text style={[styles.detailCategory, { color: colors.textSecondary }]}>
                {selectedTx.category} • {selectedTx.date}
              </Text>
              <Text
                style={[
                  styles.detailAmount,
                  { color: selectedTx.amount > 0 ? colors.success : colors.text },
                ]}
              >
                {selectedTx.amount > 0 ? '+' : ''}
                {selectedTx.symbol}
                {Math.abs(selectedTx.amount).toFixed(2)}
              </Text>

              <View style={[styles.detailInfoBox, { backgroundColor: colors.cardSecondary }]}>
                <View style={styles.detailRow}>
                  <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Status</Text>
                  <Text
                    style={[
                      styles.infoVal,
                      { color: selectedTx.status === 'completed' ? colors.success : colors.warning },
                    ]}
                  >
                    {String(selectedTx.status || '').toUpperCase()}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Reference</Text>
                  <Text style={[styles.infoVal, { color: colors.text }]}>{selectedTx.reference}</Text>
                </View>
              </View>

              <View style={styles.detailActions}>
                <TouchableOpacity
                  style={[styles.detailBtn, { backgroundColor: colors.primary }]}
                  onPress={() => {
                    const tx = selectedTx;
                    Share.share({
                      message: `Transaction Receipt\n${tx.title}\nAmount: ${tx.symbol}${Math.abs(tx.amount).toFixed(2)}\nStatus: ${tx.status}\nReference: ${tx.reference}`,
                    }).catch(() => {});
                  }}
                >
                  <Text style={styles.detailBtnText}>Share</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.detailBtn, { backgroundColor: colors.cardSecondary }]}
                  onPress={() => setSelectedTx(null)}
                >
                  <Text style={[styles.detailBtnText, { color: colors.text }]}>Close</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}

      {/* Transaction PIN setup */}
      <Modal visible={pinSetupVisible} transparent animationType="fade">
        <View style={[styles.overlay, styles.overlayCenter, { backgroundColor: colors.modalOverlay }]}>
          <View style={[styles.detailCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.detailTitle, { color: colors.text }]}>Transaction PIN Required</Text>
            <Text style={[styles.pinText, { color: colors.textSecondary }]}>
              You need to set up a transaction PIN before you can transfer money or send crypto.
            </Text>
            <View style={styles.detailActions}>
              <TouchableOpacity
                style={[styles.detailBtn, { backgroundColor: colors.primary }]}
                onPress={() => {
                  setPinSetupVisible(false);
                  router.push('/(tabs)/profile');
                }}
              >
                <Text style={styles.detailBtnText}>Set now</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.detailBtn, { backgroundColor: colors.cardSecondary }]}
                onPress={() => setPinSetupVisible(false)}
              >
                <Text style={[styles.detailBtnText, { color: colors.text }]}>Later</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
 topGradient: {
  position: 'absolute',
  top: 0,
  left: 0,
  right: 0,
  height: 200,
},
  scrollContent: {
    paddingBottom: 32,
  },
  hero: {
    alignItems: 'center',
    paddingTop: 30,
    paddingBottom: 8,
    paddingHorizontal: 20,
  },
  heroEyebrow: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  heroBalance: {
    fontSize: 44,
    fontWeight: '800',
    letterSpacing: -1.4,
    marginTop: 6,
  },
  accountsBtn: {
    marginTop: 16,
    paddingHorizontal: 26,
    paddingVertical: 10,
    borderRadius: 22,
    borderWidth: 1,
    
  },
  accountsBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 5,
    marginTop: 26,
    marginBottom: 22,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  dotActive: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 28,
    marginBottom: 30,
  },
  actionItem: {
    alignItems: 'center',
    width: 72,
    gap: 9,
  },
  actionCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  wealthBlock: {
    paddingHorizontal: 20,
    marginTop: 24,
  },
  wealthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  wealthLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  wealthValue: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.8,
    marginTop: 4,
  },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 16,
  },
  overlayCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  sheet: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    gap: 10,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  sheetSub: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 4,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  optionIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  optionSub: {
    fontSize: 11,
    marginTop: 1,
  },
  optionValue: {
    fontSize: 13,
    fontWeight: '700',
  },
  detailCard: {
    width: '100%',
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    alignItems: 'center',
  },
  detailTitle: {
    fontSize: 19,
    fontWeight: '700',
    marginBottom: 4,
    textAlign: 'center',
  },
  detailCategory: {
    fontSize: 13,
    marginBottom: 14,
  },
  detailAmount: {
    fontSize: 30,
    fontWeight: '800',
    marginBottom: 18,
  },
  detailInfoBox: {
    width: '100%',
    borderRadius: 16,
    padding: 16,
    gap: 12,
    marginBottom: 18,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  infoLabel: {
    fontSize: 13,
  },
  infoVal: {
    fontSize: 13,
    fontWeight: '600',
  },
  detailActions: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  detailBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  pinText: {
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 18,
    textAlign: 'center',
  },
  accountFlag: {
    fontSize: 16,
  },
});
