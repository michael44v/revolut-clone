import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Image,
} from 'react-native';
import { X, Coins, Check, ArrowRight } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import { contactService } from '../services/contactService';
import CryptoLogo from './CryptoLogo';

const FIAT_CURRENCIES = ['USD', 'GBP', 'EUR', 'CAD'];

export default function CryptoConvertModal({
  visible,
  mode = 'convert',
  holdings = [],
  rates = {},
  wallets = [],
  holdingsError = '',
  onClose,
  onConvert,
  onBuy,
  onSend,
}) {
  const { colors } = useTheme();

  const [asset, setAsset] = useState('BTC');
  const [amount, setAmount] = useState('');
  const [toCurrency, setToCurrency] = useState('USD');
  const [fromCurrency, setFromCurrency] = useState('USD');
  const [recipient, setRecipient] = useState('');
  const [destinationType, setDestinationType] = useState('tag');
  const [destination, setDestination] = useState('');
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [recipientInfo, setRecipientInfo] = useState(null);
  const [recipientLoading, setRecipientLoading] = useState(false);
  const [recentRecipients, setRecentRecipients] = useState([]);

  const available = holdings.filter((holding) => Number(holding.units) > 0);
  const fromWallet = (wallets || []).find((wallet) => wallet.currency === fromCurrency);
  const selected = available.find((holding) => holding.asset === asset) || available[0] || null;
  const allAssets = holdings.length > 0 ? holdings : [{ asset: 'BTC', name: 'Bitcoin', units: 0, amount: 0, rateUsd: 94250 }];

  const targetRate = Number(rates[toCurrency]) || 1;
  const numericAmount = Number(amount);
  const estimate =
    selected && numericAmount > 0 && targetRate > 0
      ? (numericAmount * Number(selected.rateUsd || 0)) / targetRate
      : 0;

  const buyEstimate =
    numericAmount > 0
      ? (numericAmount * (Number(rates[fromCurrency]) || 1)) / (Number((allAssets.find((h) => h.asset === asset) || {}).rateUsd) || 1)
      : 0;

  useEffect(() => {
    if (available.length > 0 && !available.some((holding) => holding.asset === asset) && mode !== 'buy') {
      const t = setTimeout(() => setAsset(available[0].asset), 0);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [holdings, asset, mode, available]);

  useEffect(() => {
    if (!visible) {
      const t = setTimeout(() => {
        setAmount('');
        setRecipient('');
        setDestination('');
        setMessage('');
        setError('');
        setLoading(false);
      }, 0);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [visible]);

  const handleClose = () => {
    onClose();
  };

  useEffect(() => {
    const isTagSend = mode === 'send' && destinationType === 'tag';
    const isConvert = mode === 'convert';
    const q = isTagSend ? destination.trim() : isConvert ? recipient.trim() : '';
    if (!q || q.length < 2) {
      const t = setTimeout(() => {
        setRecipientInfo(null);
        setRecipientLoading(false);
      }, 0);
      return () => clearTimeout(t);
    }
    let cancelled = false;
    const t0 = setTimeout(() => setRecipientLoading(true), 0);
    const t = setTimeout(async () => {
      const res = await contactService.lookupUser(q);
      if (cancelled) return;
      setRecipientLoading(false);
      if (res?.success) setRecipientInfo(res.data.user);
      else setRecipientInfo(null);
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(t0);
      clearTimeout(t);
    };
  }, [destination, destinationType, mode, recipient]);

  useEffect(() => {
    if (!visible || mode !== 'send') return undefined;
    let cancelled = false;
    (async () => {
      const res = await contactService.getRecentSentTags(3);
      if (!cancelled) {
        setRecentRecipients(res?.success ? res.data.contacts : []);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, mode]);

  const handleSubmit = async () => {
    setError('');
    setMessage('');

    if (mode === 'convert') {
      if (!selected || !numericAmount || numericAmount <= 0) return;
      if (recipient.trim() && !recipientInfo) {
        setError('Recipient not found. Check the tag, email or name.');
        return;
      }
      setLoading(true);
      const res = await onConvert({
        asset: selected.asset,
        amount: numericAmount,
        toCurrency,
        recipient: recipientInfo ? recipientInfo.revtag || recipientInfo.name : '',
      });
      setLoading(false);
      if (res && res.success) {
        setMessage(res.message || 'Crypto converted to cash');
        setTimeout(handleClose, 1600);
      } else {
        setError(res?.message || 'Crypto conversion failed');
      }
    } else if (mode === 'buy') {
      if (!asset || !numericAmount || numericAmount <= 0) return;
      setLoading(true);
      const res = await onBuy({
        asset,
        amount: numericAmount,
        fromCurrency,
      });
      setLoading(false);
      if (res && res.success) {
        setMessage(res.message || 'Crypto purchased');
        setTimeout(handleClose, 1600);
      } else {
        setError(res?.message || 'Crypto purchase failed');
      }
    } else if (mode === 'send') {
      if (!asset || !numericAmount || numericAmount <= 0 || !destination.trim()) return;
      if (destinationType === 'tag' && !recipientInfo) {
        setError('Recipient tag not found');
        return;
      }
      setLoading(true);
      const res = await onSend({
        asset,
        amount: numericAmount,
        destinationType,
        destination: destination.trim(),
        pin: pin.trim(),
      });
      setLoading(false);
      if (res && res.success) {
        setMessage(res.message || 'Crypto sent');
        setTimeout(handleClose, 1600);
      } else {
        setError(res?.message || 'Crypto send failed');
      }
    }
  };

  const title =
    mode === 'buy'
      ? 'Buy Crypto'
      : mode === 'send'
      ? 'Send Crypto'
      : 'Crypto → Cash';

  return (
    <Modal visible={visible} transparent animationType="slide">
      <KeyboardAvoidingView
        style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 24 : 0}
      >
        <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
          <View style={styles.modalHeader}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>{title}</Text>
            <TouchableOpacity onPress={handleClose} style={styles.closeBtn} activeOpacity={0.7}>
              <X size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 10 }}>
            {message ? (
              <View style={[styles.statusBox, { backgroundColor: colors.successLight }]}>
                <Check size={20} color={colors.success} />
                <Text style={[styles.statusText, { color: colors.success }]}>{message}</Text>
              </View>
            ) : (
              <View style={styles.body}>
                {error ? (
                  <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
                ) : null}

                {mode === 'convert' && available.length === 0 ? (
                  <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                    {holdingsError || 'No crypto holdings available to convert.'}
                  </Text>
                ) : (
                  <>
                    {/* Asset selector */}
                    <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Asset</Text>
                    <View style={styles.pills}>
                      {(mode === 'buy' ? allAssets : available.length > 0 ? available : allAssets).map((holding) => (
                        <TouchableOpacity
                          key={holding.asset}
                          style={[
                            styles.pill,
                            styles.assetPill,
                            {
                              backgroundColor:
                                asset === holding.asset ? colors.primary : colors.chip,
                            },
                          ]}
                          onPress={() => setAsset(holding.asset)}
                        >
                          <CryptoLogo asset={holding.asset} size={18} />
                          <Text
                            style={[
                              styles.pillText,
                              { color: asset === holding.asset ? '#FFFFFF' : colors.text },
                            ]}
                          >
                            {holding.asset}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>

                    {mode === 'convert' && selected ? (
                      <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                        Available: {selected.amount} {selected.asset} ≈ ${selected.usdValue.toFixed(2)}
                      </Text>
                    ) : null}

                    {mode === 'buy' ? (
                      <>
                        <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 12 }]}>
                          Pay with
                        </Text>
                        <View style={styles.pills}>
                          {FIAT_CURRENCIES.map((currency) => (
                            <TouchableOpacity
                              key={currency}
                              style={[
                                styles.pill,
                                {
                                  backgroundColor:
                                    fromCurrency === currency ? colors.primary : colors.chip,
                                },
                              ]}
                              onPress={() => setFromCurrency(currency)}
                            >
                              <Text
                                style={[
                                  styles.pillText,
                                  { color: fromCurrency === currency ? '#FFFFFF' : colors.text },
                                ]}
                              >
                                {currency}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                        {fromWallet ? (
                          <TouchableOpacity onPress={() => setAmount(String(fromWallet.balance))} activeOpacity={0.7}>
                            <Text style={[styles.helperText, { color: colors.textSecondary, marginTop: 8 }]}>
                              Available: {Number(fromWallet.balance).toFixed(2)} {fromCurrency} (tap to use all)
                            </Text>
                          </TouchableOpacity>
                        ) : null}
                        <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 12 }]}>
                          Amount ({fromCurrency})
                        </Text>
                        <TextInput
                          style={[
                            styles.input,
                            { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border },
                          ]}
                          placeholder="100"
                          placeholderTextColor={colors.textMuted}
                          keyboardType="numeric"
                          value={amount}
                          onChangeText={setAmount}
                        />
                        <View style={[styles.previewBox, { backgroundColor: colors.cardSecondary }]}>
                          <Text style={[styles.previewText, { color: colors.text }]}>
                            Receives ≈ {buyEstimate.toFixed(8)} {asset}
                          </Text>
                        </View>
                      </>
                    ) : mode === 'send' ? (
                      <>
                        <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 12 }]}>
                          Amount ({asset})
                        </Text>
                        <TextInput
                          style={[
                            styles.input,
                            { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border },
                          ]}
                          placeholder="0.001"
                          placeholderTextColor={colors.textMuted}
                          keyboardType="numeric"
                          value={amount}
                          onChangeText={setAmount}
                        />
                        {selected ? (
                          <TouchableOpacity onPress={() => setAmount(String(selected.amount))} activeOpacity={0.7}>
                            <Text style={[styles.maxText, { color: colors.primary }]}>
                              Send all ({selected.amount} {selected.asset})
                            </Text>
                          </TouchableOpacity>
                        ) : null}
                        <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 12 }]}>
                          Destination type
                        </Text>
                        <View style={styles.pills}>
                          {['tag', 'address'].map((t) => (
                            <TouchableOpacity
                              key={t}
                              style={[
                                styles.pill,
                                {
                                  backgroundColor:
                                    destinationType === t ? colors.primary : colors.chip,
                                },
                              ]}
                              onPress={() => setDestinationType(t)}
                            >
                              <Text
                                style={[
                                  styles.pillText,
                                  { color: destinationType === t ? '#FFFFFF' : colors.text },
                                ]}
                              >
                                {t === 'tag' ? 'User tag' : 'External address'}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                        <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 12 }]}>
                          {destinationType === 'tag' ? 'Recipient @tag' : 'Crypto address'}
                        </Text>
                        <TextInput
                          style={[
                            styles.input,
                            { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border },
                          ]}
                          placeholder={destinationType === 'tag' ? '@revtag' : 'bc1...'}
                          placeholderTextColor={colors.textMuted}
                          autoCapitalize="none"
                          value={destination}
                          onChangeText={setDestination}
                        />
                        {destinationType === 'tag' && recentRecipients.length > 0 ? (
                          <View style={{ marginTop: 10 }}>
                            <Text style={[styles.recentLabel, { color: colors.textSecondary }]}>Last sent to</Text>
                            <ScrollView
                              horizontal
                              showsHorizontalScrollIndicator={false}
                              contentContainerStyle={{ gap: 8, paddingTop: 6 }}
                              keyboardShouldPersistTaps="handled"
                            >
                              {recentRecipients.map((person) => (
                                <TouchableOpacity
                                  key={`recent-${person.tag}`}
                                  style={[
                                    styles.recentChip,
                                    { backgroundColor: colors.chip, borderColor: colors.border },
                                  ]}
                                  onPress={() => setDestination(person.tag)}
                                  activeOpacity={0.7}
                                >
                                  {person.avatar ? (
                                    <Image source={{ uri: person.avatar }} style={styles.recentAvatar} />
                                  ) : (
                                    <View style={[styles.recentAvatar, { backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }]}>
                                      <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '700' }}>
                                        {person.initials}
                                      </Text>
                                    </View>
                                  )}
                                  <Text style={{ color: colors.text, fontSize: 12, fontWeight: '600' }}>
                                    {person.tag}
                                  </Text>
                                </TouchableOpacity>
                              ))}
                            </ScrollView>
                          </View>
                        ) : null}
                        {destinationType === 'tag' ? (
                          recipientLoading ? (
                            <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 6 }}>Searching...</Text>
                          ) : recipientInfo ? (
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8, padding: 8, borderRadius: 12, backgroundColor: colors.cardSecondary }}>
                              {recipientInfo.avatar ? (
                                <Image source={{ uri: recipientInfo.avatar }} style={{ width: 32, height: 32, borderRadius: 16 }} />
                              ) : (
                                <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
                                  <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>{(recipientInfo.name || '?').charAt(0)}</Text>
                                </View>
                              )}
                              <View>
                                <Text style={{ color: colors.text, fontWeight: '600', fontSize: 13 }}>{recipientInfo.name}</Text>
                                <Text style={{ color: colors.textSecondary, fontSize: 11 }}>{recipientInfo.revtag}</Text>
                              </View>
                            </View>
                          ) : destination.trim().length >= 2 ? (
                            <Text style={{ color: colors.danger, fontSize: 12, marginTop: 6 }}>Recipient tag not found</Text>
                          ) : null
                        ) : null}
                        <View style={{ marginTop: 12 }}>
                          <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                            Transaction PIN (if set)
                          </Text>
                          <TextInput
                            style={[
                              styles.input,
                              { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border },
                            ]}
                            placeholder="••••"
                            placeholderTextColor={colors.textMuted}
                            keyboardType="number-pad"
                            value={pin}
                            onChangeText={setPin}
                            maxLength={6}
                            secureTextEntry
                          />
                        </View>
                      </>
                    ) : (
                      <>
                        <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 12 }]}>
                          Amount to convert ({selected?.asset || 'asset'})
                        </Text>
                        <TextInput
                          style={[
                            styles.input,
                            { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border },
                          ]}
                          placeholder="0.001"
                          placeholderTextColor={colors.textMuted}
                          keyboardType="numeric"
                          value={amount}
                          onChangeText={setAmount}
                        />
                        {selected ? (
                          <TouchableOpacity onPress={() => setAmount(String(selected.amount))} activeOpacity={0.7}>
                            <Text style={[styles.maxText, { color: colors.primary }]}>
                              Convert all ({selected.amount} {selected.asset})
                            </Text>
                          </TouchableOpacity>
                        ) : null}

                        <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 12 }]}>
                          Cash currency
                        </Text>
                        <View style={styles.pills}>
                          {FIAT_CURRENCIES.map((currency) => (
                            <TouchableOpacity
                              key={currency}
                              style={[
                                styles.pill,
                                {
                                  backgroundColor:
                                    toCurrency === currency ? colors.primary : colors.chip,
                                },
                              ]}
                              onPress={() => setToCurrency(currency)}
                            >
                              <Text
                                style={[
                                  styles.pillText,
                                  { color: toCurrency === currency ? '#FFFFFF' : colors.text },
                                ]}
                              >
                                {currency}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>

                        <View style={[styles.previewBox, { backgroundColor: colors.cardSecondary }]}>
                          <View style={styles.rateRow}>
                            <Coins size={14} color={colors.primary} />
                            <Text style={[styles.rateText, { color: colors.textSecondary }]}>
                              1 {selected?.asset || 'asset'} ≈ ${Number(selected?.rateUsd || 0).toFixed(2)}
                            </Text>
                          </View>
                          <View style={styles.rateRow}>
                            <ArrowRight size={14} color={colors.success} />
                            <Text style={[styles.previewText, { color: colors.text }]}>
                              Receives: {estimate.toFixed(2)} {toCurrency}
                            </Text>
                          </View>
                        </View>

                        <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 12 }]}>
                          Send cash to (optional)
                        </Text>
                        <TextInput
                          style={[
                            styles.input,
                            { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border },
                          ]}
                          placeholder="@revtag, email or name"
                          placeholderTextColor={colors.textMuted}
                          autoCapitalize="none"
                          value={recipient}
                          onChangeText={setRecipient}
                        />
                        <Text style={[styles.helperText, { color: colors.textMuted }]}>
                          Leave empty to keep the cash in your {toCurrency} wallet.
                        </Text>
                        {recipient.trim().length >= 2 ? (
                          recipientLoading ? (
                            <Text style={[styles.helperText, { color: colors.textSecondary }]}>Searching...</Text>
                          ) : recipientInfo ? (
                            <Text style={[styles.helperText, { color: colors.success }]}>
                              Sending cash to {recipientInfo.name} ({recipientInfo.revtag})
                            </Text>
                          ) : (
                            <Text style={[styles.helperText, { color: colors.danger }]}>
                              Recipient not found — check the tag, email or name.
                            </Text>
                          )
                        ) : null}
                      </>
                    )}

                    <TouchableOpacity
                      style={[styles.actionBtn, { backgroundColor: colors.primary }]}
                      onPress={handleSubmit}
                      disabled={loading || !numericAmount || numericAmount <= 0}
                      activeOpacity={0.8}
                    >
                      {loading ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <Text style={styles.actionBtnText}>
                          {mode === 'buy'
                            ? 'Buy Crypto'
                            : mode === 'send'
                            ? 'Send Crypto'
                            : recipient.trim()
                            ? 'Convert and Send'
                            : 'Convert to Cash'}
                        </Text>
                      )}
                    </TouchableOpacity>
                  </>
                )}
              </View>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  modalCard: { borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 40, maxHeight: '90%', shadowColor: '#000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.15, shadowRadius: 12, elevation: 10 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  modalTitle: { fontSize: 18, fontWeight: '700' },
  closeBtn: { padding: 4 },
  body: { gap: 6 },
  inputLabel: { fontSize: 13, fontWeight: '500' },
  pills: { flexDirection: 'row', gap: 8, marginTop: 4, flexWrap: 'wrap' },
  recentLabel: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  recentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  recentAvatar: { width: 20, height: 20, borderRadius: 10 },
  pill: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 },
  assetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 9,
    paddingRight: 14,
  },
  pillText: { fontSize: 13, fontWeight: '600' },
  input: { height: 50, borderRadius: 14, paddingHorizontal: 16, fontSize: 16, borderWidth: 1, marginTop: 4 },
  helperText: { fontSize: 11, marginTop: 4 },
  maxText: { fontSize: 12, fontWeight: '600', marginTop: 6 },
  previewBox: { padding: 14, borderRadius: 14, marginVertical: 12, gap: 6 },
  rateRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rateText: { fontSize: 12, fontWeight: '500' },
  previewText: { fontSize: 14, fontWeight: '700' },
  actionBtn: { height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginTop: 14 },
  actionBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  statusBox: { padding: 20, borderRadius: 16, alignItems: 'center', gap: 10 },
  statusText: { fontSize: 15, fontWeight: '600', textAlign: 'center' },
  errorText: { fontSize: 13, fontWeight: '600', marginBottom: 6 },
  emptyText: { fontSize: 13, lineHeight: 19 },
});
