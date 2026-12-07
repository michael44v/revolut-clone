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
  Share,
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

const FILTERS = ['All', 'Income', 'Transfers', 'Shopping', 'Exchange'];

export default function PaymentsScreen({ embedded = false } = {}) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const router = useRouter();

  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('All');
  const [transactions, setTransactions] = useState([]);
  const [selectedTx, setSelectedTx] = useState(null);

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
      const sorted = [...list].sort((a, b) => {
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
    if (res.success) {
      setRefreshKey((key) => key + 1);
    }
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
      `${item.title || ''} ${item.reference || ''} ${item.subtitle || ''}`
        .toLowerCase()
        .includes(term);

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
        <CardSummary
          title="Your cards"
          cards={cards}
          loading={cardsLoading}
          onAddCard={() => router.push('/(tabs)/cards')}
          onCardPress={() => router.push('/(tabs)/cards')}
        />

        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={[styles.actionTile, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => setActiveModalAction('send')}
            activeOpacity={0.8}
          >
            <View style={[styles.actionIcon, { backgroundColor: colors.primaryLight }]}>
              <Send size={18} color={colors.primary} />
            </View>
            <Text style={[styles.actionLabel, { color: colors.text }]}>Transfer</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionTile, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => setActiveModalAction('request')}
            activeOpacity={0.8}
          >
            <View style={[styles.actionIcon, { backgroundColor: colors.primaryLight }]}>
              <ArrowDownLeft size={18} color={colors.primary} />
            </View>
            <Text style={[styles.actionLabel, { color: colors.text }]}>Request</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionTile, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => setActiveModalAction('add')}
            activeOpacity={0.8}
          >
            <View style={[styles.actionIcon, { backgroundColor: colors.primaryLight }]}>
              <Plus size={18} color={colors.primary} />
            </View>
            <Text style={[styles.actionLabel, { color: colors.text }]}>Deposit</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionTile, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={openRequests}
            activeOpacity={0.8}
          >
            <View style={[styles.actionIcon, { backgroundColor: colors.primaryLight }]}>
              <Send size={18} color={colors.primary} />
            </View>
            <Text style={[styles.actionLabel, { color: colors.text }]}>Requests</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionTile, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => setCryptoVisible(true)}
            activeOpacity={0.8}
          >
            <View style={[styles.actionIcon, { backgroundColor: colors.primaryLight }]}>
              <Coins size={18} color={colors.primary} />
            </View>
            <Text style={[styles.actionLabel, { color: colors.text }]}>Crypto</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.section}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>Recent contacts</Text>

          {contactsLoading ? (
            <ActivityIndicator color={colors.primary} style={{ alignSelf: 'flex-start' }} />
          ) : contacts.length === 0 ? (
            <Text style={[styles.emptyContacts, { color: colors.textSecondary }]}>
              No recent contacts yet. People you pay or who pay you will appear here.
            </Text>
          ) : (
            <View style={styles.contactsRow}>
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
                      <Text style={[styles.avatarText, { color: colors.primary }]}>
                        {contact.initials}
                      </Text>
                    </View>
                  )}
                  <Text style={[styles.contactName, { color: colors.text }]} numberOfLines={1}>
                    {contact.revtag || contact.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>
              Transactions ({filteredTransactions.length})
            </Text>
            <TouchableOpacity
              onPress={() => router.push('/history')}
              style={styles.viewAll}
              activeOpacity={0.7}
            >
              <Text style={[styles.viewAllText, { color: colors.primary }]}>History</Text>
              <ChevronRight size={14} color={colors.primary} />
            </TouchableOpacity>
          </View>

          <View style={styles.filterRow}>
            {FILTERS.map((f) => (
              <TouchableOpacity
                key={f}
                style={[
                  styles.filterChip,
                  { backgroundColor: activeFilter === f ? colors.primary : colors.chip },
                ]}
                onPress={() => setActiveFilter(f)}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.filterText,
                    { color: activeFilter === f ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  {f}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {filteredTransactions.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                No transfers found matching your filter.
              </Text>
            </View>
          ) : (
            filteredTransactions.map((item) => (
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
                      backgroundColor:
                        item.category === 'Exchange' || item.category === 'Crypto'
                          ? colors.primaryLight
                          : item.amount > 0
                            ? colors.successLight
                            : colors.cardSecondary,
                    },
                  ]}
                >
                  {item.category === 'Exchange' || item.category === 'Crypto' ? (
                    <Repeat size={18} color={colors.primary} />
                  ) : item.amount > 0 ? (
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
                    {item.date} • {item.reference || item.subtitle}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <Text
                    style={[
                      styles.txAmount,
                      { color: item.amount > 0 ? colors.success : colors.text },
                    ]}
                  >
                    {item.amount > 0 ? '+' : ''}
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
            ))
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

      {/* Incoming / outgoing payment requests */}
      <Modal visible={requestsVisible} transparent animationType="slide">
        <View style={[styles.detailOverlay, { backgroundColor: colors.modalOverlay }]}>
          <View style={[styles.detailCard, { backgroundColor: colors.card, borderColor: colors.border, maxHeight: '80%' }]}>
            <Text style={[styles.detailTitle, { color: colors.text }]}>Payment Requests</Text>
            {requestsLoading ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <ScrollView style={{ width: '100%' }} showsVerticalScrollIndicator={false}>
                <Text style={[styles.requestsSectionTitle, { color: colors.textSecondary }]}>
                  TO PAY ({incomingRequests.length})
                </Text>
                {incomingRequests.length === 0 ? (
                  <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No incoming requests.</Text>
                ) : (
                  incomingRequests.map((req) => (
                    <View key={req.requestUid} style={{ marginBottom: 12, width: '100%' }}>
                      <Text style={{ color: colors.text, fontWeight: '600' }}>
                        {req.requesterName} ({req.requesterTag})
                      </Text>
                      <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                        {req.symbol}{Number(req.amount).toFixed(2)} {req.currency} - {req.note}
                      </Text>
                      <TextInput
                        style={[
                          styles.pinInput,
                          { backgroundColor: colors.cardSecondary, borderColor: colors.border, color: colors.text },
                        ]}
                        placeholder="Transaction PIN"
                        placeholderTextColor={colors.textMuted}
                        keyboardType="number-pad"
                        secureTextEntry
                        value={requestPins[req.requestUid] || ''}
                        onChangeText={(v) => setRequestPins((p) => ({ ...p, [req.requestUid]: v }))}
                      />
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                        <TouchableOpacity
                          style={[styles.closeDetailBtn, { backgroundColor: colors.success, flex: 1, height: 40 }]}
                          onPress={() => handleAcceptRequest(req)}
                          disabled={requestActionLoading === req.requestUid}
                        >
                          <Text style={styles.closeDetailText}>
                            {requestActionLoading === req.requestUid ? 'Processing...' : 'Approve'}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.closeDetailBtn, { backgroundColor: colors.danger, flex: 1, height: 40 }]}
                          onPress={() => handleDeclineRequest(req)}
                          disabled={requestActionLoading === req.requestUid}
                        >
                          <Text style={styles.closeDetailText}>Decline</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                )}

                <Text style={[styles.requestsSectionTitle, { color: colors.textSecondary, marginTop: 16 }]}>
                  SENT BY YOU ({outgoingRequests.length})
                </Text>
                {outgoingRequests.length === 0 ? (
                  <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No sent requests.</Text>
                ) : (
                  outgoingRequests.map((req) => (
                    <View key={req.requestUid} style={{ marginBottom: 12, width: '100%' }}>
                      <Text style={{ color: colors.text, fontWeight: '600' }}>
                        {req.payerName} ({req.payerTag})
                      </Text>
                      <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                        {req.symbol}{Number(req.amount).toFixed(2)} {req.currency} - {req.note}
                      </Text>
                      <TouchableOpacity
                        style={[
                          styles.closeDetailBtn,
                          {
                            backgroundColor: colors.cardSecondary,
                            marginTop: 8,
                            height: 40,
                            borderWidth: 1,
                            borderColor: colors.border,
                          },
                        ]}
                        onPress={() => handleCancelRequest(req)}
                        disabled={requestActionLoading === req.requestUid}
                      >
                        <Text style={[styles.closeDetailText, { color: colors.danger }]}>
                          {requestActionLoading === req.requestUid ? 'Cancelling...' : 'Cancel request'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ))
                )}
              </ScrollView>
            )}
            <TouchableOpacity
              style={[styles.closeDetailBtn, { backgroundColor: colors.cardSecondary, marginTop: 12 }]}
              onPress={() => setRequestsVisible(false)}
            >
              <Text style={[styles.closeDetailText, { color: colors.text }]}>Close</Text>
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
                <View style={styles.detailRow}>
                  <Text style={[styles.infoLabel, { color: colors.textSecondary }]}>Settlement</Text>
                  <Text style={[styles.infoVal, { color: colors.text }]}>Double-entry verified</Text>
                </View>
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
      ) : null}
    </Container>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingTop: 16, paddingBottom: 28 },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    marginBottom: 22,
  },
  actionTile: {
    flex: 1,
    alignItems: 'center',
    gap: 7,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  actionIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: { fontSize: 12, fontWeight: '600' },
  section: { paddingHorizontal: 20, marginBottom: 20 },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionHeading: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  viewAll: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  viewAllText: { fontSize: 12, fontWeight: '700' },
  emptyContacts: { fontSize: 13, lineHeight: 19 },
  contactsRow: { flexDirection: 'row', justifyContent: 'space-between' },
  contactItem: { alignItems: 'center', width: 70, gap: 6 },
  contactAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contactAvatarImage: { width: 48, height: 48, borderRadius: 24 },
  avatarText: { fontSize: 15, fontWeight: '700' },
  contactName: { fontSize: 12, fontWeight: '500', textAlign: 'center' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14 },
  filterText: { fontSize: 12, fontWeight: '600' },
  txCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 10,
    gap: 12,
  },
  txIconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txDetails: { flex: 1, gap: 2 },
  txTitle: { fontSize: 14, fontWeight: '600' },
  txRef: { fontSize: 11 },
  txAmount: { fontSize: 15, fontWeight: '700' },
  txStatus: { fontSize: 10, textTransform: 'capitalize' },
  emptyContainer: { paddingVertical: 28, alignItems: 'center' },
  emptyText: { fontSize: 13 },
  requestsSectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  pinInput: {
    marginTop: 8,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    fontSize: 14,
  },
  detailOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  detailCard: { width: '100%', borderRadius: 24, padding: 24, borderWidth: 1, alignItems: 'center' },
  detailTitle: { fontSize: 18, fontWeight: '700', marginBottom: 4, textAlign: 'center' },
  detailCategory: { fontSize: 13, marginBottom: 16 },
  detailAmount: { fontSize: 30, fontWeight: '800', marginBottom: 20 },
  detailInfoBox: { width: '100%', borderRadius: 16, padding: 16, gap: 10, marginBottom: 20 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between' },
  infoLabel: { fontSize: 13 },
  infoVal: { fontSize: 13, fontWeight: '600' },
  closeDetailBtn: { width: '100%', height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  closeDetailText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
});
