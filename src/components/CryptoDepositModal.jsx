import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import { Copy, X, ShieldCheck } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import { cryptoService } from '../services/cryptoService';

const STATUS_COLORS = {
  pending: 'textMuted',
  approved: 'success',
  rejected: 'danger',
};

/**
 * Crypto deposit: shows the fixed addresses every user sends to, takes the
 * amount and the transaction hash, and lists the user's requests while an
 * admin reviews them.
 */
export default function CryptoDepositModal({ visible, onClose, initialAsset = 'BTC' }) {
  const { colors } = useTheme();

  const [addresses, setAddresses] = useState([]);
  const [deposits, setDeposits] = useState([]);
  const [asset, setAsset] = useState(initialAsset);
  const [amount, setAmount] = useState('');
  const [txHash, setTxHash] = useState('');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const [infoRes, listRes] = await Promise.all([
      cryptoService.getDepositInfo(),
      cryptoService.listDeposits(),
    ]);
    if (infoRes.success) {
      setAddresses(Array.isArray(infoRes.data.addresses) ? infoRes.data.addresses : []);
    } else {
      setError(infoRes.message || 'Deposit addresses unavailable');
    }
    if (listRes.success) {
      setDeposits(Array.isArray(listRes.data.deposits) ? listRes.data.deposits : []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!visible) return undefined;
    // Defer the first fetch so the sheet can paint before the request starts.
    const id = setTimeout(load, 0);
    return () => clearTimeout(id);
  }, [visible, load]);

  // Clear the messages when the sheet closes, so the next visit starts clean.
  const handleClose = () => {
    setCopied(false);
    setError('');
    setNotice('');
    onClose();
  };

  const selected = useMemo(
    () => addresses.find((item) => item.asset === asset) || addresses[0] || null,
    [addresses, asset]
  );

  const minAmount = Number(selected?.minAmount) || 10;

  const handleCopy = async () => {
    if (!selected?.address) return;
    await Clipboard.setStringAsync(selected.address);
    setCopied(true);
  };

  const handleSubmit = async () => {
    setError('');
    setNotice('');
    if (!amount || isNaN(Number(amount)) || Number(amount) <= 0) {
      setError('Enter the amount you sent, in USD.');
      return;
    }
    if (Number(amount) < minAmount) {
      setError(`The smallest accepted deposit is $${minAmount.toFixed(2)}.`);
      return;
    }
    if (!txHash.trim()) {
      setError('Paste the transaction hash of your transfer.');
      return;
    }
    setSending(true);
    const res = await cryptoService.submitDeposit({
      asset,
      amount: Number(amount),
      txHash: txHash.trim(),
    });
    setSending(false);
    if (!res.success) {
      setError(res.message || 'Could not send the deposit for review');
      return;
    }
    setAmount('');
    setTxHash('');
    setNotice('Deposit sent. It shows in your USD balance after an admin approves it.');
    await load();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <KeyboardAvoidingView
        style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text }]}>Deposit crypto</Text>
            <TouchableOpacity onPress={handleClose} hitSlop={10} accessibilityLabel="Close">
              <X size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 12 }}
          >
            <Text style={[styles.hint, { color: colors.textSecondary }]}>
              Send the coin to the address below. Then enter the amount and the transaction hash.
              Your USD balance goes up when an admin approves the deposit.
            </Text>

            <View style={styles.pills}>
              {addresses.map((item) => (
                <TouchableOpacity
                  key={item.asset}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: item.asset === asset ? colors.primary : colors.chip,
                    },
                  ]}
                  onPress={() => {
                    setAsset(item.asset);
                    setCopied(false);
                    setError('');
                  }}
                >
                  <Text
                    style={[
                      styles.pillText,
                      { color: item.asset === asset ? '#FFFFFF' : colors.text },
                    ]}
                  >
                    {item.asset} · {item.networkLabel}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {loading && addresses.length === 0 ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: 18 }} />
            ) : null}

            {selected ? (
              <View style={[styles.addressCard, { backgroundColor: colors.cardSecondary, borderColor: colors.border }]}>
                <Text style={[styles.addressLabel, { color: colors.textSecondary }]}>
                  {selected.name} · {selected.networkLabel} address
                </Text>
                <View style={styles.qrWrap}>
                  <QRCode value={selected.address} size={132} backgroundColor="#FFFFFF" color="#111318" />
                </View>
                <Text selectable style={[styles.address, { color: colors.text }]}>
                  {selected.address}
                </Text>
                <TouchableOpacity
                  style={[styles.copyBtn, { backgroundColor: colors.primary }]}
                  onPress={handleCopy}
                  activeOpacity={0.85}
                >
                  <Copy size={15} color="#FFFFFF" />
                  <Text style={styles.copyBtnText}>{copied ? 'Copied' : 'Copy address'}</Text>
                </TouchableOpacity>
                <Text style={[styles.minHint, { color: colors.textMuted }]}>
                  Smallest deposit ${minAmount.toFixed(2)}. Send only {selected.asset} on{' '}
                  {selected.networkLabel}. A different network loses your funds.
                </Text>
              </View>
            ) : null}

            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
              Amount sent in USD
            </Text>
            <TextInput
              style={[
                styles.input,
                { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border },
              ]}
              placeholder="100.00"
              placeholderTextColor={colors.textMuted}
              keyboardType="numeric"
              value={amount}
              onChangeText={setAmount}
            />

            <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 12 }]}>
              Transaction hash
            </Text>
            <TextInput
              style={[
                styles.input,
                { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border },
              ]}
              placeholder="Paste the hash from your wallet"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              value={txHash}
              onChangeText={setTxHash}
            />

            {error ? (
              <View style={[styles.banner, { backgroundColor: colors.dangerLight }]}>
                <Text style={[styles.bannerText, { color: colors.danger }]}>{error}</Text>
              </View>
            ) : null}

            {notice ? (
              <View style={[styles.banner, { backgroundColor: colors.successLight }]}>
                <ShieldCheck size={16} color={colors.success} />
                <Text style={[styles.bannerText, { color: colors.success }]}>{notice}</Text>
              </View>
            ) : null}

            <TouchableOpacity
              style={[styles.submitBtn, { backgroundColor: colors.primary }]}
              onPress={handleSubmit}
              disabled={sending || !selected}
              activeOpacity={0.85}
            >
              {sending ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.submitBtnText}>Send deposit for review</Text>
              )}
            </TouchableOpacity>

            {deposits.length > 0 ? (
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>Your deposits</Text>
                {deposits.map((item) => (
                  <View
                    key={item.id}
                    style={[styles.row, { backgroundColor: colors.cardSecondary, borderColor: colors.border }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowTitle, { color: colors.text }]}>
                        ${Number(item.amount || 0).toFixed(2)} · {item.asset} ({item.network})
                      </Text>
                      <Text style={[styles.rowSub, { color: colors.textSecondary }]} numberOfLines={1}>
                        {item.date}
                        {item.txHash ? ` · ${item.txHash.slice(0, 12)}…` : ''}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.status,
                        { color: colors[STATUS_COLORS[item.status] || 'textMuted'] },
                      ]}
                    >
                      {item.status}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  card: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    padding: 22,
    paddingBottom: 30,
    maxHeight: '92%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  title: { fontSize: 18, fontWeight: '700' },
  hint: { fontSize: 12, lineHeight: 18, marginBottom: 12 },
  pills: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 12 },
  pill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18 },
  pillText: { fontSize: 12, fontWeight: '700' },
  addressCard: { borderRadius: 18, borderWidth: 1, padding: 14, alignItems: 'center', gap: 10 },
  addressLabel: { fontSize: 12, fontWeight: '600' },
  qrWrap: { padding: 10, borderRadius: 14, backgroundColor: '#FFFFFF' },
  address: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    width: '100%',
    borderRadius: 12,
  },
  copyBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  minHint: { fontSize: 11, lineHeight: 16, textAlign: 'center' },
  inputLabel: { fontSize: 12, fontWeight: '600', marginTop: 14 },
  input: {
    height: 48,
    borderRadius: 14,
    paddingHorizontal: 14,
    fontSize: 15,
    borderWidth: 1,
    marginTop: 6,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
  },
  bannerText: { flex: 1, fontSize: 12, lineHeight: 17, fontWeight: '600' },
  submitBtn: {
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  submitBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  section: { marginTop: 18, gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  rowTitle: { fontSize: 13, fontWeight: '600' },
  rowSub: { fontSize: 11, marginTop: 2 },
  status: { fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
});
