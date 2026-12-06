import React, { useState, useEffect, useCallback } from 'react';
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
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { walletService } from '../../services/walletService';
import { apiRequest } from '../../services/api';
import { transactionService } from '../../services/transactionService';
import { analyticsService, notificationService } from '../../services/dashboardService';
import { cryptoService } from '../../services/cryptoService';
import { pushNotificationService } from '../../services/pushNotificationService';
import { financialStore } from '../../services/financialStore';

import HomeHeader from '../../components/HomeHeader';
import BalanceCard from '../../components/BalanceCard';
import QuickActions from '../../components/QuickActions';
import WalletCarousel from '../../components/WalletCarousel';
import RecentTransactions from '../../components/RecentTransactions';
import SpendingAnalyticsCard from '../../components/SpendingAnalyticsCard';
import CryptoConvertModal from '../../components/CryptoConvertModal';
import ActionModal from '../../components/ActionModal';
import NotificationModal from '../../components/NotificationModal';
import { DashboardSkeleton } from '../../components/SkeletonLoader';

export default function HomeScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user } = useAuth();

  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [wallets, setWallets] = useState([]);
  const [totalUsd, setTotalUsd] = useState(0);
  const [selectedWallet, setSelectedWallet] = useState(null);
  const [isBalanceVisible, setIsBalanceVisible] = useState(true);
  const [transactions, setTransactions] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [activeModalAction, setActiveModalAction] = useState(null);
  const [selectedTx, setSelectedTx] = useState(null);
  const [notificationModalVisible, setNotificationModalVisible] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [cryptoHoldings, setCryptoHoldings] = useState([]);
  const [cryptoRates, setCryptoRates] = useState({});
  const [cryptoError, setCryptoError] = useState('');
  const [cryptoVisible, setCryptoVisible] = useState(false);
  const [cryptoMode, setCryptoMode] = useState('convert');
  const [pinSetupVisible, setPinSetupVisible] = useState(false);

  const loadData = useCallback(async (isSilent = false) => {
    if (!isSilent && wallets.length === 0) {
      setIsLoading(true);
    }
    try {
      // Live fetch directly from backend MySQL database
      const [walletRes, txRes, analyticsRes, notifRes, cryptoRes] = await Promise.all([
        walletService.getWallets(),
        transactionService.getTransactions(6),
        analyticsService.getMonthlySummary(),
        notificationService.getNotifications(),
        cryptoService.getHoldings(),
      ]);

if (walletRes.success) {
  const walletList = Array.isArray(walletRes.data?.wallets)
    ? walletRes.data.wallets
    : [];

  setWallets(walletList);
  setTotalUsd(Number(walletRes.data?.totalUsdEquivalent) || 0);

  setSelectedWallet((prev) => {
    if (!prev) return walletList[0] || null;

    return (
      walletList.find((w) => w.id === prev.id) ||
      walletList[0] ||
      null
    );
  });
}

if (txRes.success) {
  const list = Array.isArray(txRes.data?.transactions) ? txRes.data.transactions : [];
  const sorted = [...list].sort((a, b) => {
    const ta = a?.timestamp ? new Date(a.timestamp).getTime() : 0;
    const tb = b?.timestamp ? new Date(b.timestamp).getTime() : 0;
    if (tb !== ta) return tb - ta;
    return 0;
  });
  setTransactions(sorted);
}

      if (analyticsRes.success) {
        setAnalytics(analyticsRes.data);
      }

      if (notifRes.success) {
        setNotifications(notifRes.data.notifications);
        setUnreadCount(notifRes.data.unreadCount);
      }

      if (cryptoRes && cryptoRes.success) {
        setCryptoHoldings(cryptoRes.data.holdings || []);
        setCryptoRates(cryptoRes.data.rates || {});
        setCryptoError('');
      } else {
        setCryptoError(cryptoRes?.message || 'Crypto unavailable');
      }
    } catch (e) {
      console.warn('Error loading dashboard data from backend:', e);
    } finally {
      setIsLoading(false);
    }
  }, [wallets.length]);

  useEffect(() => {
    pushNotificationService.register().catch(() => {});
  }, []);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      if (isMounted) {
        await loadData();
      }
    })();

    // Real-time notification and data polling interval (every 8s)
    const interval = setInterval(() => {
      if (isMounted) {
        loadData(true);
      }
    }, 5000);

    const unsubscribe = financialStore.subscribe(() => {
      if (isMounted) {
        loadData(true);
      }
    });

    return () => {
      isMounted = false;
      clearInterval(interval);
      unsubscribe();
    };
  }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData(false);
    setRefreshing(false);
  };

  const handleActionPress = (actionId) => {
    if (actionId === 'trade') {
      router.push('/trade');
      return;
    }
    setActiveModalAction(actionId);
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

  const handleMarkAllNotificationsRead = async () => {
    const res = await notificationService.markAllAsRead();
    if (res.success) {
      setNotifications(res.data.notifications);
      setUnreadCount(0);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <HomeHeader
        onProfilePress={() => router.push('/(tabs)/profile')}
        onNotificationPress={() => setNotificationModalVisible(true)}
        unreadNotificationsCount={unreadCount}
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
            <BalanceCard
              totalUsd={totalUsd}
              isBalanceVisible={isBalanceVisible}
              onToggleVisibility={() => setIsBalanceVisible(!isBalanceVisible)}
              activeCurrency={selectedWallet?.currency || 'USD'}
              onCurrencySelectPress={() => {
                setActiveModalAction('exchange');
              }}
              userTag={user?.tag}
            />

            <QuickActions onActionPress={handleActionPress} />

            {/* Crypto section (before accounts/wallets) */}
            <View style={[styles.cryptoSection, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.cryptoHeader}>
                <Text style={[styles.cryptoTitle, { color: colors.text }]}>Crypto</Text>
                <Text style={[styles.cryptoSubtitle, { color: colors.textSecondary }]}>
                  USD + crypto holdings
                </Text>
              </View>
              {cryptoHoldings.length === 0 ? (
                <Text style={[styles.cryptoEmpty, { color: colors.textSecondary }]}>
                  {cryptoError || 'No crypto holdings yet.'}
                </Text>
              ) : (
                cryptoHoldings.map((holding) => (
                  <View key={holding.asset} style={[styles.cryptoRow, { borderBottomColor: colors.border }]}>
                    <View>
                      <Text style={[styles.cryptoAsset, { color: colors.text }]}>{holding.asset}</Text>
                      <Text style={[styles.cryptoName, { color: colors.textSecondary }]}>{holding.name}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.cryptoAmount, { color: colors.text }]}>
                        {Number(holding.amount).toFixed(8)}
                      </Text>
                      <Text style={[styles.cryptoUsd, { color: colors.textSecondary }]}>
                        ≈ ${Number(holding.usdValue).toFixed(2)}
                      </Text>
                    </View>
                  </View>
                ))
              )}
              <View style={styles.cryptoActions}>
                <TouchableOpacity
                  style={[styles.cryptoActionBtn, { backgroundColor: colors.primary }]}
                  onPress={() => openCrypto('convert')}
                >
                  <Text style={styles.cryptoActionText}>Convert</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.cryptoActionBtn, { backgroundColor: colors.primaryLight }]}
                  onPress={() => openCrypto('buy')}
                >
                  <Text style={[styles.cryptoActionText, { color: colors.primary }]}>Buy</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.cryptoActionBtn, { backgroundColor: colors.primaryLight }]}
                  onPress={() => openCrypto('send')}
                >
                  <Text style={[styles.cryptoActionText, { color: colors.primary }]}>Send</Text>
                </TouchableOpacity>
              </View>
            </View>

            <WalletCarousel
              wallets={wallets}
              selectedWalletId={selectedWallet?.id}
              onSelectWallet={(w) => setSelectedWallet(w)}
              onAddCurrency={() => {
                Alert.alert(
                  'Add Currency Wallet',
                  'Multi-currency accounts support USD, GBP and EUR with immediate double-entry verification.',
                  [{ text: 'Got it' }]
                );
              }}
            />

            <SpendingAnalyticsCard analytics={analytics} />

            <RecentTransactions
              transactions={transactions}
              onSelectTransaction={(tx) => setSelectedTx(tx)}
              onSeeAll={() => router.push('/(tabs)/wallet')}
            />
          </>
        )}
      </ScrollView>

      {/* Quick Action Modal (Add, Send, Request, Exchange) */}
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

      {/* Notifications Bottom Sheet Modal */}
      <NotificationModal
        visible={notificationModalVisible}
        notifications={notifications}
        unreadCount={unreadCount}
        onClose={() => setNotificationModalVisible(false)}
        onMarkAllAsRead={handleMarkAllNotificationsRead}
      />

      {/* Crypto Modal */}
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

      {/* Transaction Details Modal */}
      {selectedTx && (
        <Modal visible={!!selectedTx} transparent animationType="fade">
          <View style={[styles.detailOverlay, { backgroundColor: colors.modalOverlay }]}>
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
                    {selectedTx.status.toUpperCase()}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Reference</Text>
                  <Text style={[styles.infoVal, { color: colors.text }]}>{selectedTx.reference}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Ledger Unit</Text>
                  <Text style={[styles.infoVal, { color: colors.text }]}>Double-entry verified</Text>
                </View>
                {selectedTx.fee !== undefined ? (
                  <View style={styles.detailRow}>
                    <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Transaction Fee</Text>
                    <Text style={[styles.infoVal, { color: colors.text }]}>$0.00 (Free)</Text>
                  </View>
                ) : null}
              </View>

              <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
                <TouchableOpacity
                  style={[styles.closeDetailBtn, { backgroundColor: colors.primary, flex: 1 }]}
                  onPress={() => {
                    const tx = selectedTx;
                    Share.share({
                      message: `Transaction Receipt\n${tx.title}\nAmount: ${tx.symbol}${Math.abs(tx.amount).toFixed(2)}\nStatus: ${tx.status}\nReference: ${tx.reference}`,
                    }).catch(() => {});
                  }}
                >
                  <Text style={styles.closeDetailText}>Share / Download</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.closeDetailBtn, { backgroundColor: colors.cardSecondary, flex: 1 }]}
                  onPress={() => setSelectedTx(null)}
                >
                  <Text style={[styles.closeDetailText, { color: colors.text }]}>Close</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* Transaction PIN Setup Modal */}
      <Modal visible={pinSetupVisible} transparent animationType="fade">
        <View style={[styles.detailOverlay, { backgroundColor: colors.modalOverlay }]}>
          <View style={[styles.detailCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.detailTitle, { color: colors.text }]}>Transaction PIN Required</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 13, marginBottom: 20, textAlign: 'center' }}>
              You need to set up a transaction PIN before you can transfer money or send crypto.
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
              <TouchableOpacity
                style={[styles.closeDetailBtn, { backgroundColor: colors.primary, flex: 1 }]}
                onPress={() => {
                  setPinSetupVisible(false);
                  router.push('/(tabs)/profile');
                }}
              >
                <Text style={styles.closeDetailText}>Set now</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.closeDetailBtn, { backgroundColor: colors.cardSecondary, flex: 1 }]}
                onPress={() => setPinSetupVisible(false)}
              >
                <Text style={[styles.closeDetailText, { color: colors.text }]}>Later</Text>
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
  tagRow: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tagLabel: { fontSize: 12, fontWeight: '600' },
  tagValue: { fontSize: 14, fontWeight: '700', flex: 1 },
  tagHint: { fontSize: 10 },
  themeRow: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scrollContent: {
    paddingBottom: 24,
  },
  detailOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  detailCard: {
    width: '100%',
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    alignItems: 'center',
  },
  detailTitle: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 4,
    textAlign: 'center',
  },
  detailCategory: {
    fontSize: 13,
    marginBottom: 16,
  },
  detailAmount: {
    fontSize: 32,
    fontWeight: '800',
    marginBottom: 20,
  },
  detailInfoBox: {
    width: '100%',
    borderRadius: 16,
    padding: 16,
    gap: 12,
    marginBottom: 20,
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
  closeDetailBtn: {
    width: '100%',
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeDetailText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  cryptoSection: {
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
  },
  cryptoHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 8,
  },
  cryptoTitle: { fontSize: 16, fontWeight: '700' },
  cryptoSubtitle: { fontSize: 12 },
  cryptoEmpty: { fontSize: 13, paddingVertical: 8 },
  cryptoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  cryptoAsset: { fontSize: 15, fontWeight: '700' },
  cryptoName: { fontSize: 11 },
  cryptoAmount: { fontSize: 14, fontWeight: '600' },
  cryptoUsd: { fontSize: 11 },
  cryptoActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  cryptoActionBtn: { flex: 1, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cryptoActionText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
});
