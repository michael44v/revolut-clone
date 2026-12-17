import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  Image,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  Send,
  ArrowDownLeft,
  Repeat,
  Coins,
  CreditCard,
  Plus,
  ChevronRight,
  Inbox,
} from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../services/api';
import { transactionService } from '../../services/transactionService';
import { contactService } from '../../services/contactService';
import { cryptoService } from '../../services/cryptoService';
import { walletService } from '../../services/walletService';
import { cardService } from '../../services/dashboardService';
import { financialStore } from '../../services/financialStore';
import TopBar from '../../components/TopBar';
import CardSummary from '../../components/CardSummary';
import CryptoConvertModal from '../../components/CryptoConvertModal';
import ActionModal from '../../components/ActionModal';
import ReceiptModal from '../../components/ReceiptModal';
import { buildTransactionReceipt, buildRequestReceipt } from '../../utils/receipt';

const FILTERS = ['All', 'Income', 'Transfers', 'Shopping', 'Exchange'];
const SPACE = { xs: 6, sm: 10, md: 16, lg: 24, xl: 32 };

function ActionTile({ icon: Icon, label, onPress, colors }) {
  return (
    <TouchableOpacity
      style={[styles.actionTile, { backgroundColor: colors.card, borderColor: colors.border }]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      <View style={[styles.actionIcon, { backgroundColor: colors.primaryLight }]}>
        <Icon size={20} color={colors.primary} />
      </View>
      <Text style={[styles.actionLabel, { color: colors.text }]}>{label}</Text>
    </TouchableOpacity>
  );
}

export default function PaymentsScreen({ embedded = false } = {}) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const router = useRouter();

  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('All');
  const [transactions, setTransactions] = useState([]);
  const [selectedTx, setSelectedTx] = useState(null);
  const [receipt, setReceipt] = useState(null);

  const [cards, setCards] = useState([]);
  const [cardsLoading, setCardsLoading] = useState(true);
  const [wallets, setWallets] = useState([]);

  const [contacts, setContacts] = useState([]);
  const [contactsLoading, setContactsLoading] = useState(true);

  const [cryptoVisible, setCryptoVisible] = useState(false);
  const [cryptoHoldings, setCryptoHoldings] = useState([]);
  const [cryptoRates, setCryptoRates] = useState({});
  const [cryptoError, setCryptoError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const [activeModalAction, setActiveModalAction] = useState(null);

  const [requestsVisible, setRequestsVisible] = useState(false);
  const [incomingRequests, setIncomingRequests] = useState([]);
  const [outgoingRequests, setOutgoingRequests] = useState([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [requestPins, setRequestPins] = useState({});
  const [requestActionLoading, setRequestActionLoading] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const loadCore = useCallback(async () => {
    const [txRes, contactRes, cardRes, walletRes] = await Promise.all([
      transactionService.getTransactions(30),
      contactService.getRecentContacts(8),
      cardService.getCards(),
      walletService.getWallets(),
    ]);

    if (txRes.success) {
      const list = Array.isArray(txRes.data?.transactions) ? txRes.data.transactions : [];
      const filtered = list.filter((t) => {
        const title = String(t?.title || '');
        const subtitle = String(t?.subtitle || '');
        if (subtitle === 'Simulated Card Deposit') return false;
        if (title.startsWith('Deposit to ')) return false;
        return true;
      });
      const sorted = [...filtered].sort((a, b) => {
        const ta = a?.timestamp ? new Date(a.timestamp).getTime() : 0;
        const tb = b?.timestamp ? new Date(b.timestamp).getTime() : 0;
        return tb - ta;
      });
      setTransactions(sorted);
    }

    setContacts(Array.isArray(contactRes.data?.contacts) ? contactRes.data.contacts : []);
    setContactsLoading(false);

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

    if (walletRes.success) {
      setWallets(Array.isArray(walletRes.data?.wallets) ? walletRes.data.wallets : []);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      if (isMounted) await loadCore();
    })();

    const unsubscribe = financialStore.subscribe(() => {
      if (isMounted) loadCore();
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [loadCore, refreshKey]);

  useEffect(() => {
    if (!cryptoVisible) return undefined;
    let isMounted = true;

    (async () => {
      const res = await cryptoService.getHoldings();
      if (!isMounted) return;
      setCryptoHoldings(res.success ? res.data.holdings : []);
      setCryptoRates(res.success ? res.data.rates || {} : {});
      setCryptoError(res.success ? '' : res.message);
    })();

    return () => {
      isMounted = false;
    };
  }, [cryptoVisible, refreshKey]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadCore();
    setRefreshing(false);
  };

  const handleCryptoConvert = async ({ asset, amount, toCurrency, recipient }) => {
    const res = await cryptoService.convertToCash({ asset, amount, toCurrency, recipient });
    if (res.success) setRefreshKey((key) => key + 1);
    return res;
  };

  const handleAddMoney = async (currency, amount) => {
    const res = await walletService.addFunds(currency, amount);
    if (res?.success) setRefreshKey((key) => key + 1);
    return res;
  };

  const handleTransfer = async ({ recipientName, amount, currency, reference, totpCode, pin }) => {
    try {
      const pinRes = await apiRequest('/auth/pin/status');
      if (!pinRes?.success || !pinRes?.data?.hasPin) {
        Alert.alert('Transaction PIN required', 'Set up a transaction PIN in your Profile before transferring money.');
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
    if (res?.success) setRefreshKey((key) => key + 1);
    return res;
  };

  const handleRequestMoney = async ({ fromName, amount, currency, note }) => {
    const res = await transactionService.createSimulatedRequest({ fromName, amount, currency, note });
    if (res?.success) setRefreshKey((key) => key + 1);
    return res;
  };

  const loadRequests = async () => {
    setRequestsLoading(true);
    const [incomingRes, outgoingRes] = await Promise.all([
      transactionService.getIncomingRequests(),
      transactionService.getOutgoingRequests(),
    ]);
    setIncomingRequests(Array.isArray(incomingRes?.data?.requests) ? incomingRes.data.requests : []);
    setOutgoingRequests(Array.isArray(outgoingRes?.data?.requests) ? outgoingRes.data.requests : []);
    setRequestsLoading(false);
  };

  const openRequests = () => {
    setRequestsVisible(true);
    loadRequests();
  };

  const handleAcceptRequest = async (req) => {
    const pin = (requestPins[req.requestUid] || '').trim();
    if (!pin) {
      alert('Enter your transaction PIN');
      return;
    }
    setRequestActionLoading(req.requestUid);
    const res = await transactionService.acceptRequest({ requestUid: req.requestUid, pin });
    setRequestActionLoading('');
    if (res?.success) {
      setIncomingRequests((prev) => prev.filter((r) => r.requestUid !== req.requestUid));
      setRefreshKey((k) => k + 1);
    } else {
      alert(res?.message || 'Failed to approve request');
    }
  };

  const handleDeclineRequest = async (req) => {
    setRequestActionLoading(req.requestUid);
    const res = await transactionService.declineRequest(req.requestUid);
    setRequestActionLoading('');
    if (res?.success) {
      setIncomingRequests((prev) => prev.filter((r) => r.requestUid !== req.requestUid));
      setRefreshKey((k) => k + 1);
    } else {
      alert(res?.message || 'Failed to decline request');
    }
  };

  const handleCancelRequest = (req) => {
    Alert.alert(
      'Cancel request',
      `Cancel your request of ${req.symbol}${Number(req.amount).toFixed(2)} from ${req.payerName}?`,
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Cancel request',
          style: 'destructive',
          onPress: async () => {
            setRequestActionLoading(req.requestUid);
            const res = await transactionService.cancelRequest(req.requestUid);
            setRequestActionLoading('');
            if (res?.success) {
              setOutgoingRequests((prev) => prev.filter((r) => r.requestUid !== req.requestUid));
              setRefreshKey((k) => k + 1);
            } else {
              alert(res?.message || 'Failed to cancel request');
            }
          },
        },
      ]
    );
  };

  const filteredTransactions = transactions.filter((item) => {
    const term = search.trim().toLowerCase();
    const matchesSearch =
      !term ||
      `${item.title || ''} ${item.reference || ''} ${item.subtitle || ''} ${item.counterparty || ''}`.toLowerCase().includes(term);

    let matchesCategory = true;
    if (activeFilter === 'Income') {
      matchesCategory = item.amount > 0;
    } else if (activeFilter === 'Transfers') {
      matchesCategory = item.category === 'Transfer' || item.category === 'Deposit';
    } else if (activeFilter === 'Shopping') {
      matchesCategory = item.category === 'Shopping' || item.category === 'Food';
    } else if (activeFilter === 'Exchange') {
      matchesCategory = item.category === 'Exchange' || item.category === 'Crypto';
    }

    return matchesSearch && matchesCategory;
  });

  const pendingCount = incomingRequests.length;
  const Container = embedded ? View : SafeAreaView;

  return (
    <Container
      style={[styles.container, { backgroundColor: colors.background }]}
      {...(embedded ? {} : { edges: ['top'] })}
    >
      {!embedded ? (
        <TopBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search payments or contacts"
          actionIcon={CreditCard}
          actionLabel="Manage cards"
          onActionPress={() => router.push('/(tabs)/cards')}
        />
      ) : null}

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      >
        {/* Cards */}
        <View style={styles.cardsBlock}>
          <CardSummary
            title="Your cards"
            cards={cards}
            loading={cardsLoading}
            onAddCard={() => router.push('/(tabs)/cards')}
            onCardPress={() => router.push('/(tabs)/cards')}
          />
        </View>

        {/* Quick actions */}
        <View style={styles.section}>
          <View style={styles.actionsRow}>
            <ActionTile icon={Send} label="Transfer" colors={colors} onPress={() => setActiveModalAction('send')} />
            <ActionTile icon={ArrowDownLeft} label="Request" colors={colors} onPress={() => setActiveModalAction('request')} />
            <ActionTile icon={Coins} label="Crypto" colors={colors} onPress={() => setCryptoVisible(true)} />
          </View>

          <TouchableOpacity
            style={[styles.requestsRow, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={openRequests}
            activeOpacity={0.8}
          >
            <View style={[styles.requestsRowIcon, { backgroundColor: colors.primaryLight }]}>
              <Inbox size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.requestsRowTitle, { color: colors.text }]}>Payment requests</Text>
              <Text style={[styles.requestsRowSub, { color: colors.textSecondary }]}>
                Approve, decline or cancel requests
              </Text>
            </View>
            {pendingCount > 0 ? (
              <View style={[styles.badge, { backgroundColor: colors.primary }]}>
                <Text style={styles.badgeText}>{pendingCount}</Text>
              </View>
            ) : null}
            <ChevronRight size={18} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        {/* Recent contacts */}
        <View style={styles.section}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>Recent contacts</Text>

          {contactsLoading ? (
            <ActivityIndicator color={colors.primary} style={{ alignSelf: 'flex-start' }} />
          ) : contacts.length === 0 ? (
            <Text style={[styles.emptyContacts, { color: colors.textSecondary }]}>
              No recent contacts yet. People you pay or who pay you will appear here.
            </Text>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.contactsRow}
              style={styles.bleed}
            >
              {contacts.map((contact, idx) => (
                <TouchableOpacity
                  key={`${contact.id}-${idx}`}
                  style={styles.contactItem}
                  activeOpacity={0.7}
                  onPress={() => setSearch(contact.revtag || contact.name)}
                >
                  {contact.avatar ? (
                    <Image source={{ uri: contact.avatar }} style={styles.contactAvatarImage} />
                  ) : (
                    <View style={[styles.contactAvatar, { backgroundColor: colors.primaryLight }]}>
                      <Text style={[styles.avatarText, { color: colors.primary }]}>{contact.initials}</Text>
                    </View>
                  )}
                  <Text style={[styles.contactName, { color: colors.text }]} numberOfLines={1}>
                    {contact.revtag || contact.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </View>

        {/* Transactions */}
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionHeading, { color: colors.textSecondary, marginBottom: 0 }]}>
              Transactions ({filteredTransactions.length})
            </Text>
            <TouchableOpacity onPress={() => router.push('/history')} style={styles.viewAll} activeOpacity={0.7}>
              <Text style={[styles.viewAllText, { color: colors.primary }]}>History</Text>
              <ChevronRight size={14} color={colors.primary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
            style={[styles.bleed, { marginBottom: SPACE.md }]}
          >
            {FILTERS.map((f) => (
              <TouchableOpacity
                key={f}
                style={[styles.filterChip, { backgroundColor: activeFilter === f ? colors.primary : colors.chip }]}
                onPress={() => setActiveFilter(f)}
                activeOpacity={0.7}
              >
                <Text style={[styles.filterText, { color: activeFilter === f ? '#FFFFFF' : colors.textSecondary }]}>
                  {f}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {filteredTransactions.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                No transfers found matching your filter.
              </Text>
            </View>
          ) : (
            filteredTransactions.map((item) => {
              const isExchange = item.category === 'Exchange' || item.category === 'Crypto';
              const isIncome = item.amount > 0;
              return (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.txCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                  onPress={() => setSelectedTx(item)}
                  activeOpacity={0.7}
                >
                  <View
                    style={[
                      styles.txIconBox,
                      {
                        backgroundColor: isExchange
                          ? colors.primaryLight
                          : isIncome
                            ? colors.successLight
                            : colors.cardSecondary,
                      },
                    ]}
                  >
                    {isExchange ? (
                      <Repeat size={18} color={colors.primary} />
                    ) : isIncome ? (
                      <ArrowDownLeft size={18} color={colors.success} />
                    ) : (
                      <Send size={18} color={colors.primary} />
                    )}
                  </View>
                  <View style={styles.txDetails}>
                    <Text style={[styles.txTitle, { color: colors.text }]} numberOfLines={1}>
                      {item.title}
                    </Text>
                    <Text style={[styles.txRef, { color: colors.textSecondary }]} numberOfLines={1}>
                      {item.date} • {item.counterparty || item.subtitle || item.reference}
                    </Text>
                  </View>
                  <View style={styles.txRight}>
                    <Text style={[styles.txAmount, { color: isIncome ? colors.success : colors.text }]}>
                      {isIncome ? '+' : ''}
                      {item.symbol}
                      {Math.abs(item.amount).toFixed(2)}
                    </Text>
                    <Text
                      style={[
                        styles.txStatus,
                        { color: item.status === 'completed' ? colors.textMuted : colors.warning },
                      ]}
                    >
                      {item.status}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </View>
      </ScrollView>

      <ActionModal
        visible={!!activeModalAction}
        actionType={activeModalAction}
        wallets={wallets}
        onClose={() => setActiveModalAction(null)}
        onAddMoney={handleAddMoney}
        onSubmitTransfer={handleTransfer}
        onSubmitRequest={handleRequestMoney}
      />

      <CryptoConvertModal
        visible={cryptoVisible}
        holdings={cryptoHoldings}
        rates={cryptoRates}
        holdingsError={cryptoError}
        onClose={() => setCryptoVisible(false)}
        onConvert={handleCryptoConvert}
      />

      {/* Payment requests (bottom sheet) */}
      <Modal visible={requestsVisible} transparent animationType="slide">
        <View style={[styles.sheetOverlay, { backgroundColor: colors.modalOverlay }]}>
          <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={[styles.sheetHandle, { backgroundColor: colors.border }]} />
            <Text style={[styles.sheetTitle, { color: colors.text }]}>Payment requests</Text>

            {requestsLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginVertical: SPACE.xl }} />
            ) : (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: SPACE.sm }}>
                <Text style={[styles.requestsSectionTitle, { color: colors.textSecondary }]}>
                  To pay ({incomingRequests.length})
                </Text>
                {incomingRequests.length === 0 ? (
                  <Text style={[styles.sheetEmpty, { color: colors.textSecondary }]}>No incoming requests.</Text>
                ) : (
                  incomingRequests.map((req) => (
                    <View key={req.requestUid} style={[styles.requestCard, { backgroundColor: colors.cardSecondary }]}>
                      <Text style={[styles.requestName, { color: colors.text }]}>
                        {req.requesterName} ({req.requesterTag})
                      </Text>
                      <Text style={[styles.requestMeta, { color: colors.textSecondary }]}>
                        {req.symbol}{Number(req.amount).toFixed(2)} {req.currency} - {req.note}
                      </Text>
                      <TextInput
                        style={[styles.pinInput, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text }]}
                        placeholder="Transaction PIN"
                        placeholderTextColor={colors.textMuted}
                        keyboardType="number-pad"
                        secureTextEntry
                        value={requestPins[req.requestUid] || ''}
                        onChangeText={(v) => setRequestPins((p) => ({ ...p, [req.requestUid]: v }))}
                      />
                      <View style={styles.requestBtnRow}>
                        <TouchableOpacity
                          style={[styles.smallBtn, { backgroundColor: colors.success }]}
                          onPress={() => handleAcceptRequest(req)}
                          disabled={requestActionLoading === req.requestUid}
                        >
                          <Text style={styles.btnText}>
                            {requestActionLoading === req.requestUid ? 'Processing...' : 'Approve'}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.smallBtn, { backgroundColor: colors.danger }]}
                          onPress={() => handleDeclineRequest(req)}
                          disabled={requestActionLoading === req.requestUid}
                        >
                          <Text style={styles.btnText}>Decline</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.smallBtn, { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 }]}
                          onPress={() => setReceipt(buildRequestReceipt(req, 'incoming', user))}
                        >
                          <Text style={[styles.btnText, { color: colors.text }]}>Receipt</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                )}

                <Text style={[styles.requestsSectionTitle, { color: colors.textSecondary, marginTop: SPACE.lg }]}>
                  Sent by you ({outgoingRequests.length})
                </Text>
                {outgoingRequests.length === 0 ? (
                  <Text style={[styles.sheetEmpty, { color: colors.textSecondary }]}>No sent requests.</Text>
                ) : (
                  outgoingRequests.map((req) => (
                    <View key={req.requestUid} style={[styles.requestCard, { backgroundColor: colors.cardSecondary }]}>
                      <Text style={[styles.requestName, { color: colors.text }]}>
                        {req.payerName} ({req.payerTag})
                      </Text>
                      <Text style={[styles.requestMeta, { color: colors.textSecondary }]}>
                        {req.symbol}{Number(req.amount).toFixed(2)} {req.currency} - {req.note}
                      </Text>
                      <View style={styles.requestBtnRow}>
                        <TouchableOpacity
                          style={[styles.smallBtn, styles.outlineBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                          onPress={() => handleCancelRequest(req)}
                          disabled={requestActionLoading === req.requestUid}
                        >
                          <Text style={[styles.btnText, { color: colors.danger }]}>
                            {requestActionLoading === req.requestUid ? 'Cancelling...' : 'Cancel request'}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.smallBtn, { backgroundColor: colors.primary }]}
                          onPress={() => setReceipt(buildRequestReceipt(req, 'outgoing', user))}
                        >
                          <Text style={styles.btnText}>Receipt</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                )}
              </ScrollView>
            )}

            <TouchableOpacity
              style={[styles.btn, { backgroundColor: colors.cardSecondary, marginTop: SPACE.md }]}
              onPress={() => setRequestsVisible(false)}
            >
              <Text style={[styles.btnText, { color: colors.text }]}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Transaction details */}
      {selectedTx ? (
        <Modal visible={!!selectedTx} transparent animationType="fade">
          <View style={[styles.detailOverlay, { backgroundColor: colors.modalOverlay }]}>
            <View style={[styles.detailCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.detailTitle, { color: colors.text }]}>{selectedTx.title}</Text>
              <Text style={[styles.detailCategory, { color: colors.textSecondary }]}>
                {selectedTx.category} • {selectedTx.date}
              </Text>
              <Text style={[styles.detailAmount, { color: selectedTx.amount > 0 ? colors.success : colors.text }]}>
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
                <View style={[styles.divider, { backgroundColor: colors.border }]} />
                <View style={styles.detailRow}>
                  <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Reference</Text>
                  <Text style={[styles.infoVal, { color: colors.text }]} numberOfLines={1}>
                    {selectedTx.reference}
                  </Text>
                </View>
                <View style={[styles.divider, { backgroundColor: colors.border }]} />
                <View style={styles.detailRow}>
                  <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Settlement</Text>
                  <Text style={[styles.infoVal, { color: colors.text }]}>Double-entry verified</Text>
                </View>
              </View>

              <View style={styles.detailBtnRow}>
                <TouchableOpacity
                  style={[styles.btn, { backgroundColor: colors.primary, flex: 1 }]}
                  onPress={() => {
                    const tx = selectedTx;
                    setSelectedTx(null);
                    setReceipt(buildTransactionReceipt(tx, user));
                  }}
                >
                  <Text style={styles.btnText}>View receipt</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.btn, { backgroundColor: colors.cardSecondary, flex: 1 }]}
                  onPress={() => setSelectedTx(null)}
                >
                  <Text style={[styles.btnText, { color: colors.text }]}>Close</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}

      <ReceiptModal
        visible={!!receipt}
        receipt={receipt}
        onClose={() => setReceipt(null)}
      />
    </Container>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingTop: SPACE.lg, paddingBottom: 48 },

  cardsBlock: { marginBottom: SPACE.xl },
  section: { paddingHorizontal: 20, marginBottom: SPACE.xl },
  bleed: { marginHorizontal: -20 },

  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACE.md,
  },
  sectionHeading: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: SPACE.md,
  },
  viewAll: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 4 },
  viewAllText: { fontSize: 13, fontWeight: '700' },

  // Quick actions
  actionsRow: { flexDirection: 'row', gap: 12, marginBottom: SPACE.md },
  actionTile: {
    flex: 1,
    alignItems: 'center',
    gap: SPACE.sm,
    paddingVertical: SPACE.md,
    borderRadius: 18,
    borderWidth: 1,
  },
  actionIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  actionLabel: { fontSize: 12, fontWeight: '600' },

  requestsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: SPACE.md,
    borderRadius: 18,
    borderWidth: 1,
  },
  requestsRowIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  requestsRowTitle: { fontSize: 14, fontWeight: '600' },
  requestsRowSub: { fontSize: 12 },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },

  // Contacts
  emptyContacts: { fontSize: 13, lineHeight: 20 },
  contactsRow: { paddingHorizontal: 20, gap: 18 },
  contactItem: { alignItems: 'center', width: 64, gap: 8 },
  contactAvatar: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  contactAvatarImage: { width: 52, height: 52, borderRadius: 26 },
  avatarText: { fontSize: 16, fontWeight: '700' },
  contactName: { fontSize: 12, fontWeight: '500', textAlign: 'center' },

  // Filters
  filterRow: { paddingHorizontal: 20, gap: SPACE.sm },
  filterChip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 18 },
  filterText: { fontSize: 13, fontWeight: '600' },

  // Transactions
  txCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACE.md,
    paddingHorizontal: SPACE.md,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 12,
    gap: 14,
  },
  txIconBox: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  txDetails: { flex: 1, gap: 4 },
  txTitle: { fontSize: 15, fontWeight: '600' },
  txRef: { fontSize: 12 },
  txRight: { alignItems: 'flex-end', gap: 4 },
  txAmount: { fontSize: 15, fontWeight: '700' },
  txStatus: { fontSize: 11, textTransform: 'capitalize' },
  emptyContainer: { paddingVertical: 40, alignItems: 'center' },
  emptyText: { fontSize: 13 },

  // Requests sheet
  sheetOverlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '85%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    paddingHorizontal: SPACE.lg,
    paddingTop: 12,
    paddingBottom: SPACE.xl,
  },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: SPACE.md },
  sheetTitle: { fontSize: 18, fontWeight: '700', marginBottom: SPACE.lg },
  sheetEmpty: { fontSize: 13, marginBottom: SPACE.sm },
  requestsSectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginBottom: 12,
  },
  requestCard: { borderRadius: 16, padding: SPACE.md, marginBottom: 12 },
  requestName: { fontSize: 14, fontWeight: '600', marginBottom: 4 },
  requestMeta: { fontSize: 12, lineHeight: 18 },
  pinInput: {
    marginTop: 12,
    paddingHorizontal: 14,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    fontSize: 14,
  },
  requestBtnRow: { flexDirection: 'row', gap: SPACE.sm, marginTop: 12 },
  smallBtn: { flex: 1, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  outlineBtn: { flex: 0, marginTop: 12, borderWidth: 1 },

  // Detail modal
  detailOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACE.lg },
  detailCard: { width: '100%', borderRadius: 28, padding: 28, borderWidth: 1, alignItems: 'center' },
  detailTitle: { fontSize: 18, fontWeight: '700', marginBottom: SPACE.xs, textAlign: 'center' },
  detailCategory: { fontSize: 13, marginBottom: SPACE.lg },
  detailAmount: { fontSize: 32, fontWeight: '800', marginBottom: SPACE.lg },
  detailInfoBox: { width: '100%', borderRadius: 18, paddingHorizontal: SPACE.md, paddingVertical: 6, marginBottom: SPACE.lg },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, gap: SPACE.md },
  divider: { height: StyleSheet.hairlineWidth },
  infoLabel: { fontSize: 13 },
  infoVal: { fontSize: 13, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  detailBtnRow: { flexDirection: 'row', gap: 12, width: '100%' },

  // Buttons
  btn: { height: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
});