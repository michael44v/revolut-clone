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
} from 'react-native';
import { X, Coins, Check, ArrowRight } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';

const FIAT_CURRENCIES = ['USD', 'GBP', 'EUR', 'NGN'];

export default function CryptoConvertModal({
  visible,
  holdings = [],
  rates = {},
  holdingsError = '',
  onClose,
  onConvert,
}) {
  const { colors } = useTheme();

  const [asset, setAsset] = useState('BTC');
  const [amount, setAmount] = useState('');
  const [toCurrency, setToCurrency] = useState('USD');
  const [recipient, setRecipient] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const available = holdings.filter((holding) => Number(holding.units) > 0);
  const selected = available.find((holding) => holding.asset === asset) || available[0] || null;

  const targetRate = Number(rates[toCurrency]) || 1;
  const numericAmount = Number(amount);
  const estimate =
    selected && numericAmount > 0 && targetRate > 0
      ? (numericAmount * Number(selected.rateUsd || 0)) / targetRate
      : 0;

  useEffect(() => {
    if (available.length > 0 && !available.some((holding) => holding.asset === asset)) {
      setAsset(available[0].asset);
    }
  }, [holdings, asset]);

  useEffect(() => {
    if (!visible) {
      setAmount('');
      setRecipient('');
      setMessage('');
      setError('');
      setLoading(false);
    }
  }, [visible]);

  const handleClose = () => {
    onClose();
  };

  const handleSubmit = async () => {
    if (!selected || !numericAmount || numericAmount <= 0) return;

    setLoading(true);
    setError('');
    setMessage('');

    const res = await onConvert({
      asset: selected.asset,
      amount: numericAmount,
      toCurrency,
      recipient: recipient.trim(),
    });

    setLoading(false);

    if (res && res.success) {
      setMessage(res.message || 'Crypto converted to cash');
      setTimeout(handleClose, 1600);
    } else {
      setError(res?.message || 'Crypto conversion failed');
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide">
      <View style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}>
        <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
          <View style={styles.modalHeader}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>Crypto → Cash</Text>
            <TouchableOpacity onPress={handleClose} style={styles.closeBtn} activeOpacity={0.7}>
              <X size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 10 }}>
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

                {available.length === 0 ? (
                  <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                    {holdingsError || 'No crypto holdings available to convert.'}
                  </Text>
                ) : (
                  <>
                    <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Asset</Text>
                    <View style={styles.pills}>
                      {available.map((holding) => (
                        <TouchableOpacity
                          key={holding.asset}
                          style={[
                            styles.pill,
                            {
                              backgroundColor:
                                selected?.asset === holding.asset ? colors.primary : colors.chip,
                            },
                          ]}
                          onPress={() => setAsset(holding.asset)}
                        >
                          <Text
                            style={[
                              styles.pillText,
                              {
                                color:
                                  selected?.asset === holding.asset ? '#FFFFFF' : colors.text,
                              },
                            ]}
                          >
                            {holding.asset}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>

                    {selected ? (
                      <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                        Available: {selected.amount} {selected.asset} ≈ ${selected.usdValue.toFixed(2)}
                      </Text>
                    ) : null}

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
                          {recipient.trim() ? 'Convert and Send' : 'Convert to Cash'}
                        </Text>
                      )}
                    </TouchableOpacity>
                  </>
                )}
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    paddingBottom: 40,
    maxHeight: '90%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  closeBtn: {
    padding: 4,
  },
  body: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  pills: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
    flexWrap: 'wrap',
  },
  pill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    height: 50,
    borderRadius: 14,
    paddingHorizontal: 16,
    fontSize: 16,
    borderWidth: 1,
    marginTop: 4,
  },
  helperText: {
    fontSize: 11,
    marginTop: 4,
  },
  maxText: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 6,
  },
  previewBox: {
    padding: 14,
    borderRadius: 14,
    marginVertical: 12,
    gap: 6,
  },
  rateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rateText: {
    fontSize: 12,
    fontWeight: '500',
  },
  previewText: {
    fontSize: 14,
    fontWeight: '700',
  },
  actionBtn: {
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  actionBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  statusBox: {
    padding: 20,
    borderRadius: 16,
    alignItems: 'center',
    gap: 10,
  },
  statusText: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 19,
  },
});
