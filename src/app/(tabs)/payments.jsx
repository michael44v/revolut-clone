import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  Modal,
  Image,
  ActivityIndicator,
  Share,
  ScrollView,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Search, Send, ArrowDownLeft, Repeat, Coins, Crown } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { transactionService } from '../../services/transactionService';
import { contactService } from '../../services/contactService';
import { cryptoService } from '../../services/cryptoService';
import { financialStore } from '../../services/financialStore';
import CryptoConvertModal from '../../components/CryptoConvertModal';

const FILTERS = ['All', 'Income', 'Transfers', 'Shopping', 'Exchange'];

const ALL_PLANS = ['Basic', 'Standard', 'Premium', 'Metal', 'Metal Premium'];

const PLAN_PERKS = {
  Basic: 'Everyday transfers, budgeting and card controls.',
  Standard: 'Savings plans, analytics and higher transfer limits.',
  Premium: 'Travel insurance, priority support and higher limits.',
  Metal: 'Metal card, cashback and airport lounge access.',
  'Metal Premium': 'Everything in Metal plus concierge and the highest limits.',
};

export default function PaymentsScreen({ embedded = false } = {}) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const activePlan = user?.tier || 'Standard';
  const activePerks = PLAN_PERKS[activePlan] || PLAN_PERKS.Standard;
  const [plansVisible, setPlansVisible] = useState(false);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('All');
  const [transactions, setTransactions] = useState([]);
  const [selectedTx, setSelectedTx] = useState(null);

  const [contacts, setContacts] = useState([]);
  const [contactsLoading, setContactsLoading] = useState(true);

  const [cryptoVisible, setCryptoVisible] = useState(false);
  const [cryptoHoldings, setCryptoHoldings] = useState([]);
  const [cryptoRates, setCryptoRates] = useState({});
  const [cryptoError, setCryptoError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const [requestsVisible, setRequestsVisible] = useState(false);
  const [incomingRequests, setIncomingRequests] = useState([]);
  const [outgoingRequests, setOutgoingRequests] = useState([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [requestPins, setRequestPins] = useState({});
  const [requestActionLoading, setRequestActionLoading] = useState('');

  useEffect(() => {
    let isMounted = true;

    async function loadTransactions() {
      const res = await transactionService.getTransactions(30);
      if (res.success && isMounted) {
        const list = Array.isArray(res.data?.transactions) ? res.data.transactions : [];
        const sorted = [...list].sort((a, b) => {
          const ta = a?.timestamp ? new Date(a.timestamp).getTime() : 0;
          const tb = b?.timestamp ? new Date(b.timestamp).getTime() : 0;
          return tb - ta;
        });
        setTransactions(sorted);
      }
    }

    async function loadContacts() {
      const res = await contactService.getRecentContacts(8);
      if (isMounted) {
        setContacts(Array.isArray(res.data?.contacts) ? res.data.contacts : []);
        setContactsLoading(false);
      }
    }

    loadTransactions();
    loadContacts();

    const unsubscribe = financialStore.subscribe(() => {
      if (isMounted) {
        loadTransactions();
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [refreshKey]);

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

  const handleCryptoConvert = async ({ asset, amount, toCurrency, recipient }) => {
    const res = await cryptoService.convertToCash({ asset, amount, toCurrency, recipient });
    if (res.success) {
      setRefreshKey((key) => key + 1);
    }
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
    // Search query
    const matchesSearch =
      !search ||
      item.title.toLowerCase().includes(search.toLowerCase()) ||
      (item.reference && item.reference.toLowerCase().includes(search.toLowerCase())) ||
      (item.subtitle && item.subtitle.toLowerCase().includes(search.toLowerCase()));

    // Category filter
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
      <View style={styles.header}>
        {!embedded && <Text style={[styles.title, { color: colors.text }]}>Transfers & Payments</Text>}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TouchableOpacity
            style={[styles.cryptoBtn, { backgroundColor: colors.primaryLight }]}
            onPress={openRequests}
            activeOpacity={0.8}
          >
            <ArrowDownLeft size={14} color={colors.primary} />
            <Text style={[styles.cryptoBtnText, { color: colors.primary }]}>Requests</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.cryptoBtn, { backgroundColor: colors.primaryLight }]}
            onPress={() => setCryptoVisible(true)}
            activeOpacity={0.8}
          >
            <Coins size={14} color={colors.primary} />
            <Text style={[styles.cryptoBtnText, { color: colors.primary }]}>Crypto</Text>
          </TouchableOpacity>
        </View>
      </View>

      <TouchableOpacity
        style={[styles.planCard, { backgroundColor: colors.card, borderColor: colors.border }]}
        onPress={() => setPlansVisible(true)}
        activeOpacity={0.8}
      >
        <View style={[styles.planIcon, { backgroundColor: colors.primaryLight }]}>
          <Crown size={20} color={colors.primary} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.planLabel, { color: colors.textSecondary }]}>YOUR PLAN</Text>
          <Text style={[styles.planName, { color: colors.text }]}>{activePlan}</Text>
          <Text style={[styles.planPerk, { color: colors.textSecondary }]} numberOfLines={2}>
            {activePerks}
          </Text>
        </View>
        <View style={[styles.planBadge, { backgroundColor: colors.successLight }]}>
          <Text style={[styles.planBadgeText, { color: colors.success }]}>ACTIVE</Text>
        </View>
      </TouchableOpacity>

      <View style={[styles.searchBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Search size={18} color={colors.textSecondary} />
        <TextInput
          style={[styles.searchInput, { color: colors.text }]}
          placeholder="Search name, revtag, or reference"
          placeholderTextColor={colors.textMuted}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {/* Filter Chips */}
      <View style={styles.filterRow}>
        {FILTERS.map((f) => (
          <TouchableOpacity
            key={f}
            style={[
              styles.filterChip,
              {
                backgroundColor: activeFilter === f ? colors.primary : colors.chip,
              },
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

      <View style={styles.recipientsSection}>
        <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>Recent Contacts</Text>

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

      <View style={styles.historySection}>
        <View style={styles.historyHeader}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>
            Ledger History ({filteredTransactions.length})
          </Text>
        </View>

        <FlatList
          data={filteredTransactions}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                No transfers found matching your filter.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[
                styles.txCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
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
                <Text style={[styles.txRef, { color: colors.textSecondary }]}>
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
          )}
        />
      </View>

      <Modal visible={plansVisible} transparent animationType="fade">
        <View style={[styles.detailOverlay, { backgroundColor: colors.modalOverlay }]}>
          <View style={[styles.detailCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.detailTitle, { color: colors.text }]}>Your plan</Text>
            <Text style={[styles.detailCategory, { color: colors.textSecondary }]}>
              Plans on your account and their current status
            </Text>
            <View style={{ width: '100%', gap: 8 }}>
              {ALL_PLANS.map((plan) => {
                const current = plan === activePlan;
                return (
                  <View
                    key={plan}
                    style={[
                      styles.planRow,
                      {
                        backgroundColor: colors.cardSecondary,
                        borderColor: current ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.planRowName, { color: colors.text }]}>{plan}</Text>
                      <Text style={[styles.planRowPerk, { color: colors.textSecondary }]}>
                        {PLAN_PERKS[plan]}
                      </Text>
                    </View>
                    {current ? (
                      <View style={[styles.planBadge, { backgroundColor: colors.successLight }]}>
                        <Text style={[styles.planBadgeText, { color: colors.success }]}>ACTIVE</Text>
                      </View>
                    ) : (
                      <Text style={[styles.planRowMuted, { color: colors.textMuted }]}>Not active</Text>
                    )}
                  </View>
                );
              })}
            </View>
            <TouchableOpacity
              style={[styles.closeDetailBtn, { backgroundColor: colors.cardSecondary, marginTop: 14 }]}
              onPress={() => setPlansVisible(false)}
            >
              <Text style={[styles.closeDetailText, { color: colors.text }]}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <CryptoConvertModal
        visible={cryptoVisible}
        holdings={cryptoHoldings}
        rates={cryptoRates}
        holdingsError={cryptoError}
        onClose={() => setCryptoVisible(false)}
        onConvert={handleCryptoConvert}
      />

      {/* Incoming Payment Requests Modal */}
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
                        style={[styles.searchInput, { backgroundColor: colors.cardSecondary, marginTop: 8, paddingHorizontal: 12, height: 40, borderRadius: 10, borderWidth: 1, borderColor: colors.border, color: colors.text }]}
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
      )}
    </Container>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  cryptoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  cryptoBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  planCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  planIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.6 },
  planName: { fontSize: 16, fontWeight: '700' },
  planPerk: { fontSize: 11, lineHeight: 15 },
  planBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10 },
  planBadgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  planRowName: { fontSize: 13, fontWeight: '700' },
  planRowPerk: { fontSize: 10, lineHeight: 14 },
  planRowMuted: { fontSize: 10, fontWeight: '600' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    gap: 10,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  filterText: {
    fontSize: 12,
    fontWeight: '600',
  },
  recipientsSection: {
    marginBottom: 16,
  },
  sectionHeading: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  emptyContacts: {
    fontSize: 13,
    lineHeight: 19,
  },
  contactsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  contactItem: {
    alignItems: 'center',
    width: 70,
    gap: 6,
  },
  contactAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contactAvatarImage: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  avatarText: {
    fontSize: 15,
    fontWeight: '700',
  },
  contactName: {
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
  },
  historySection: {
    flex: 1,
  },
  historyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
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
  txDetails: {
    flex: 1,
    gap: 2,
  },
  txTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  txRef: {
    fontSize: 11,
  },
  txAmount: {
    fontSize: 15,
    fontWeight: '700',
  },
  txStatus: {
    fontSize: 10,
    textTransform: 'capitalize',
  },
  emptyContainer: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
  },
  requestsSectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 8,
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
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 4,
    textAlign: 'center',
  },
  detailCategory: {
    fontSize: 13,
    marginBottom: 16,
  },
  detailAmount: {
    fontSize: 30,
    fontWeight: '800',
    marginBottom: 20,
  },
  detailInfoBox: {
    width: '100%',
    borderRadius: 16,
    padding: 16,
    gap: 10,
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
});
