import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  Image,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { X, Check, ShieldCheck, ArrowRight, Repeat, AlertCircle, Lock } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import { getExchangeRate } from '../services/financialStore';
import { contactService } from '../services/contactService';
import { apiRequest } from '../services/api';
import * as Haptics from 'expo-haptics';
import PinPadModal from './PinPadModal';
import TransferSuccessModal from './TransferSuccessModal';

export default function ActionModal({
  visible,
  actionType,
  wallets = [],
  onClose,
  onAddMoney,
  onSubmitTransfer,
  onSubmitRequest,
  onSubmitExchange,
}) {
  const { colors } = useTheme();

  const [selectedCurrency, setSelectedCurrency] = useState('USD');
  const [targetCurrency, setTargetCurrency] = useState('EUR');
  const [amount, setAmount] = useState('');
  const [recipient, setRecipient] = useState('');
  const [reference, setReference] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [requires2fa, setRequires2fa] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [pin, setPin] = useState('');
  const [pinSheetVisible, setPinSheetVisible] = useState(false);
  const [pinError, setPinError] = useState('');
  const [recipientInfo, setRecipientInfo] = useState(null);
  const [recipientLoading, setRecipientLoading] = useState(false);
  const [statusError, setStatusError] = useState(false);
  const [recentRecipients, setRecentRecipients] = useState([]);
  const [successInfo, setSuccessInfo] = useState(null);

  const resetFields = () => {
    setAmount('');
    setRecipient('');
    setReference('');
    setStatusMessage('');
    setLoading(false);
    setRequires2fa(false);
    setTotpCode('');
    setPin('');
    setPinSheetVisible(false);
    setPinError('');
    setSuccessInfo(null);
    setRecipientInfo(null);
    setRecipientLoading(false);
    setStatusError(false);
  };

  useEffect(() => {
    if (actionType !== 'send' && actionType !== 'request') {
      const id = setTimeout(() => setRecipientInfo(null), 0);
      return () => clearTimeout(id);
    }
    const q = recipient.trim();
    if (q.length < 2) {
      const id = setTimeout(() => setRecipientInfo(null), 0);
      return () => clearTimeout(id);
    }
    let cancelled = false;
    const loadingId = setTimeout(() => setRecipientLoading(true), 0);
    const t = setTimeout(async () => {
      const res = await contactService.lookupUser(q);
      if (cancelled) return;
      setRecipientLoading(false);
      if (res?.success) setRecipientInfo(res.data.user);
      else setRecipientInfo(null);
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(loadingId);
      clearTimeout(t);
    };
  }, [recipient, actionType]);

  useEffect(() => {
    if (!visible || actionType !== 'send') return undefined;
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
  }, [visible, actionType]);

  const handleModalClose = () => {
    resetFields();
    onClose();
  };

  const handleAddSubmit = async () => {
    if (!amount || isNaN(Number(amount)) || Number(amount) <= 0) return;
    setLoading(true);
    await onAddMoney(selectedCurrency, Number(amount));
    setLoading(false);
    setStatusMessage(`Successfully deposited ${selectedCurrency} ${Number(amount).toFixed(2)}`);
    setTimeout(handleModalClose, 1200);
  };

  // Step 1: validate the form, then slide up the PIN pad instead of sending.
  const handleTransferContinue = async () => {
    if (!amount || !recipient || Number(amount) <= 0) {
      setStatusError(true);
      setStatusMessage('Enter a recipient and an amount greater than zero.');
      return;
    }
    if (!recipientInfo) {
      setStatusError(true);
      setStatusMessage('Recipient not found. Check the @tag, email or name and try again.');
      return;
    }
    if (requires2fa && !totpCode) {
      setStatusError(true);
      setStatusMessage('Please enter your 2FA code');
      return;
    }

    setLoading(true);
    // A PIN is required to send; tell the user before they type one.
    try {
      const pinRes = await apiRequest('/auth/pin/status');
      if (pinRes?.success && pinRes?.data && pinRes.data.hasPin === false) {
        setStatusError(true);
        setStatusMessage(
          'No transaction PIN set. Open Profile → Transaction PIN to create one, then send again.'
        );
        return;
      }
    } catch (_e) {
      // If the check fails, let the transfer endpoint decide.
    } finally {
      setLoading(false);
    }

    setStatusError(false);
    setStatusMessage('');
    setPin('');
    setPinError('');
    setPinSheetVisible(true);
  };

  // Step 2: the PIN is complete in the keypad sheet, submit the transfer.
  const handlePinSubmit = async () => {
    if (pin.length < 4 || !recipientInfo) return;
    setPinError('');
    setLoading(true);
    try {
      const res = await onSubmitTransfer({
        recipientName: recipientInfo.revtag || recipientInfo.name,
        amount: Number(amount),
        currency: selectedCurrency,
        reference,
        totpCode: requires2fa ? totpCode : '',
        pin,
      });
      if (res && res.success === false) {
        const is2fa = Boolean(res?.requires2fa || res?.data?.requires2fa);
        if (is2fa) {
          setPinSheetVisible(false);
          setRequires2fa(true);
          setStatusError(false);
          setStatusMessage(res.message || '2FA code required');
          return;
        }
        const pinProblem = /pin/i.test(res.message || '') || Boolean(res.needsPin);
        if (pinProblem) {
          // Keep the keypad open and let the user retry the PIN.
          setPin('');
          setPinError(res.message || 'PIN could not be verified. Try again.');
          return;
        }
        setPinSheetVisible(false);
        setStatusError(true);
        setStatusMessage(res.message || 'Transfer failed');
        return;
      }
      setPinSheetVisible(false);
      // A successful transfer gives a short confirming buzz and a large receipt.
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setStatusError(false);
      setStatusMessage('');
      setSuccessInfo({
        amountLabel: `${selectedCurrency} ${Number(amount).toFixed(2)}`,
        recipient: recipientInfo.name || recipient,
        reference,
      });
    } catch (_e) {
      setPinSheetVisible(false);
      setStatusError(true);
      setStatusMessage('Transfer failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestSubmit = async () => {
    if (!amount || !recipient || Number(amount) <= 0) return;
    if (!recipientInfo) {
      setStatusError(true);
      setStatusMessage('Recipient not found. Check the @tag, email or name and try again.');
      return;
    }
    setLoading(true);
    const res = onSubmitRequest
      ? await onSubmitRequest({
          fromName: recipientInfo.revtag || recipientInfo.name,
          amount: Number(amount),
          currency: selectedCurrency,
          note: reference,
        })
      : null;
    setLoading(false);
    if (res && res.success === false) {
      setStatusError(true);
      setStatusMessage(res.message || 'Payment request failed');
      return;
    }
    setStatusError(false);
    setStatusMessage(`Requested ${selectedCurrency} ${Number(amount).toFixed(2)} from ${recipient}`);
    setTimeout(handleModalClose, 1200);
  };

  const handleExchangeSubmit = async () => {
    if (!amount || Number(amount) <= 0 || selectedCurrency === targetCurrency) return;
    setLoading(true);
    if (onSubmitExchange) {
      const res = await onSubmitExchange({
        fromCurrency: selectedCurrency,
        toCurrency: targetCurrency,
        amount: Number(amount),
      });
      setLoading(false);
      if (res && res.success === false) {
        setStatusMessage(res.message);
      } else {
        const rate = getExchangeRate(selectedCurrency, targetCurrency);
        const converted = (Number(amount) * rate).toFixed(2);
        setStatusMessage(`Exchanged ${Number(amount).toFixed(2)} ${selectedCurrency} to ${converted} ${targetCurrency}`);
        setTimeout(handleModalClose, 1200);
      }
    } else {
      setLoading(false);
    }
  };

  const liveRate = getExchangeRate(selectedCurrency, targetCurrency);
  const convertedPreview = amount && !isNaN(Number(amount))
    ? (Number(amount) * liveRate).toFixed(2)
    : '0.00';

  const statusBanner = statusMessage ? (
    <View
      style={[
        styles.statusBox,
        { backgroundColor: statusError ? colors.dangerLight : colors.successLight },
      ]}
    >
      {statusError ? (
        <AlertCircle size={20} color={colors.danger} />
      ) : (
        <Check size={20} color={colors.success} />
      )}
      <Text
        style={[
          styles.statusText,
          { color: statusError ? colors.danger : colors.success },
        ]}
      >
        {statusMessage}
      </Text>
    </View>
  ) : null;

  return (
    <>
      <Modal visible={visible} transparent animationType="slide">
      <KeyboardAvoidingView
        style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 24 : 0}
      >
        <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
          <View style={styles.modalHeader}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {actionType === 'add'
                ? 'Add Money (Simulation)'
                : actionType === 'send'
                ? 'Send Money'
                : actionType === 'request'
                ? 'Request Payment'
                : actionType === 'exchange'
                ? 'Exchange Currency'
                : 'Quick Financial Actions'}
            </Text>
            <TouchableOpacity onPress={handleModalClose} style={styles.closeBtn} activeOpacity={0.7}>
              <X size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 10 }}>
            {/* The send form keeps its fields on screen so a rejected attempt never hides them. */}
            {statusMessage && actionType !== 'send' ? (
              statusBanner
            ) : actionType === 'add' ? (
              <View style={styles.body}>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Select Wallet</Text>
                <View style={styles.currencyPills}>
                  {wallets.map((w) => (
                    <TouchableOpacity
                      key={w.currency}
                      style={[
                        styles.pill,
                        {
                          backgroundColor:
                            selectedCurrency === w.currency ? colors.primary : colors.chip,
                        },
                      ]}
                      onPress={() => setSelectedCurrency(w.currency)}
                    >
                      <Text
                        style={[
                          styles.pillText,
                          { color: selectedCurrency === w.currency ? '#FFFFFF' : colors.text },
                        ]}
                      >
                        {w.currency}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 14 }]}>
                  Enter Amount ({selectedCurrency})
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

                <View style={styles.quickAmountRow}>
                  {[50, 100, 250, 500].map((quick) => (
                    <TouchableOpacity
                      key={quick}
                      style={[styles.quickBtn, { borderColor: colors.border }]}
                      onPress={() => setAmount(String(quick))}
                    >
                      <Text style={[styles.quickBtnText, { color: colors.text }]}>+{quick}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: colors.primary }]}
                  onPress={handleAddSubmit}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.actionBtnText}>Deposit to Simulated Wallet</Text>
                  )}
                </TouchableOpacity>
              </View>
            ) : actionType === 'send' ? (
              <View style={styles.body}>
                {statusBanner}
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Recipient Name / RevTag</Text>
                <TextInput
                  style={[
                    styles.input,
                    { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border },
                  ]}
                  placeholder="@username or Full Name"
                  placeholderTextColor={colors.textMuted}
                  value={recipient}
                  onChangeText={setRecipient}
                />

                {recentRecipients.length > 0 ? (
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
                          onPress={() => setRecipient(person.tag)}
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

                {recipientLoading ? (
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
                ) : null}

                {!recipientLoading && recipient.trim().length >= 2 && !recipientInfo ? (
                  <Text style={{ color: colors.danger, fontSize: 12, marginTop: 6 }}>
                    User not found — check the tag, email or name.
                  </Text>
                ) : null}

                {(() => {
                  const w = wallets.find((x) => x.currency === selectedCurrency);
                  return w ? (
                    <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 6 }}>
                      Available {selectedCurrency} balance: {w.symbol}{Number(w.balance).toFixed(2)}
                    </Text>
                  ) : null;
                })()}

                <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 12 }]}>
                  Source Wallet
                </Text>
                <View style={styles.currencyPills}>
                  {wallets.map((w) => (
                    <TouchableOpacity
                      key={w.currency}
                      style={[
                        styles.pill,
                        {
                          backgroundColor:
                            selectedCurrency === w.currency ? colors.primary : colors.chip,
                        },
                      ]}
                      onPress={() => setSelectedCurrency(w.currency)}
                    >
                      <Text
                        style={[
                          styles.pillText,
                          { color: selectedCurrency === w.currency ? '#FFFFFF' : colors.text },
                        ]}
                      >
                        {w.currency}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 12 }]}>
                  Amount ({selectedCurrency})
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border },
                  ]}
                  placeholder="0.00"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numeric"
                  value={amount}
                  onChangeText={setAmount}
                />

                <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 12 }]}>Reference</Text>
                <TextInput
                  style={[
                    styles.input,
                    { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border },
                  ]}
                  placeholder="Dinner, rent, coffee..."
                  placeholderTextColor={colors.textMuted}
                  value={reference}
                  onChangeText={setReference}
                />

                {requires2fa ? (
                  <View style={{ marginTop: 12 }}>
                    <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>2FA Code (Google Authenticator)</Text>
                    <TextInput
                      style={[
                        styles.input,
                        { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border },
                      ]}
                      placeholder="123456"
                      placeholderTextColor={colors.textMuted}
                      keyboardType="number-pad"
                      value={totpCode}
                      onChangeText={setTotpCode}
                      maxLength={6}
                    />
                  </View>
                ) : null}

                <View
                  style={[
                    styles.pinHintBox,
                    { backgroundColor: colors.cardSecondary, borderColor: colors.border },
                  ]}
                >
                  <Lock size={16} color={colors.textSecondary} />
                  <Text style={[styles.pinHintText, { color: colors.textSecondary }]}>
                    You&apos;ll confirm this transfer with your transaction PIN on the next step.
                  </Text>
                </View>

                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: colors.primary }]}
                  onPress={handleTransferContinue}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.actionBtnText}>Continue</Text>
                  )}
                </TouchableOpacity>
              </View>
            ) : actionType === 'request' ? (
              <View style={styles.body}>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Request From (Name or Tag)</Text>
                <TextInput
                  style={[
                    styles.input,
                    { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border },
                  ]}
                  placeholder="@contact or Name"
                  placeholderTextColor={colors.textMuted}
                  value={recipient}
                  onChangeText={setRecipient}
                />

                {recipientLoading ? (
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
                ) : null}

                {!recipientLoading && recipient.trim().length >= 2 && !recipientInfo ? (
                  <Text style={{ color: colors.danger, fontSize: 12, marginTop: 6 }}>
                    User not found — check the tag, email or name.
                  </Text>
                ) : null}

                {(() => {
                  const w = wallets.find((x) => x.currency === selectedCurrency);
                  return w ? (
                    <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 6 }}>
                      Available {selectedCurrency} balance: {w.symbol}{Number(w.balance).toFixed(2)}
                    </Text>
                  ) : null;
                })()}

                <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 12 }]}>
                  Wallet Currency
                </Text>
                <View style={styles.currencyPills}>
                  {wallets.map((w) => (
                    <TouchableOpacity
                      key={w.currency}
                      style={[
                        styles.pill,
                        {
                          backgroundColor:
                            selectedCurrency === w.currency ? colors.primary : colors.chip,
                        },
                      ]}
                      onPress={() => setSelectedCurrency(w.currency)}
                    >
                      <Text
                        style={[
                          styles.pillText,
                          { color: selectedCurrency === w.currency ? '#FFFFFF' : colors.text },
                        ]}
                      >
                        {w.currency}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 12 }]}>
                  Amount to Request
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border },
                  ]}
                  placeholder="0.00"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numeric"
                  value={amount}
                  onChangeText={setAmount}
                />

                <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 12 }]}>Note</Text>
                <TextInput
                  style={[
                    styles.input,
                    { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border },
                  ]}
                  placeholder="For trip, lunch split..."
                  placeholderTextColor={colors.textMuted}
                  value={reference}
                  onChangeText={setReference}
                />

                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: colors.primary }]}
                  onPress={handleRequestSubmit}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.actionBtnText}>Send Payment Request</Text>
                  )}
                </TouchableOpacity>
              </View>
            ) : actionType === 'exchange' ? (
              <View style={styles.body}>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Convert From</Text>
                <View style={styles.currencyPills}>
                  {wallets.map((w) => (
                    <TouchableOpacity
                      key={w.currency}
                      style={[
                        styles.pill,
                        {
                          backgroundColor:
                            selectedCurrency === w.currency ? colors.primary : colors.chip,
                        },
                      ]}
                      onPress={() => {
                        setSelectedCurrency(w.currency);
                        if (targetCurrency === w.currency) {
                          const fallback = wallets.find((other) => other.currency !== w.currency);
                          if (fallback) setTargetCurrency(fallback.currency);
                        }
                      }}
                    >
                      <Text
                        style={[
                          styles.pillText,
                          { color: selectedCurrency === w.currency ? '#FFFFFF' : colors.text },
                        ]}
                      >
                        {w.currency}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 12 }]}>Convert To</Text>
                <View style={styles.currencyPills}>
                  {wallets
                    .filter((w) => w.currency !== selectedCurrency)
                    .map((w) => (
                      <TouchableOpacity
                        key={w.currency}
                        style={[
                          styles.pill,
                          {
                            backgroundColor:
                              targetCurrency === w.currency ? colors.primary : colors.chip,
                          },
                        ]}
                        onPress={() => setTargetCurrency(w.currency)}
                      >
                        <Text
                          style={[
                            styles.pillText,
                            { color: targetCurrency === w.currency ? '#FFFFFF' : colors.text },
                          ]}
                        >
                          {w.currency}
                        </Text>
                      </TouchableOpacity>
                    ))}
                </View>

                <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 12 }]}>
                  Amount to Exchange ({selectedCurrency})
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border },
                  ]}
                  placeholder="0.00"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numeric"
                  value={amount}
                  onChangeText={setAmount}
                />

                {/* Conversion Preview Box */}
                <View style={[styles.exchangePreviewBox, { backgroundColor: colors.cardSecondary }]}>
                  <View style={styles.rateRow}>
                    <Repeat size={14} color={colors.primary} />
                    <Text style={[styles.rateText, { color: colors.textSecondary }]}>
                      1 {selectedCurrency} ≈ {liveRate.toFixed(4)} {targetCurrency}
                    </Text>
                  </View>
                  <View style={styles.rateRow}>
                    <ArrowRight size={14} color={colors.success} />
                    <Text style={[styles.convertedText, { color: colors.text }]}>
                      Receives: {convertedPreview} {targetCurrency}
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: colors.primary }]}
                  onPress={handleExchangeSubmit}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.actionBtnText}>Confirm Currency Exchange</Text>
                  )}
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.body}>
                <View style={[styles.featurePreviewBox, { backgroundColor: colors.cardSecondary }]}>
                  <ShieldCheck size={28} color={colors.primary} />
                  <Text style={[styles.featurePreviewTitle, { color: colors.text }]}>
                    Simulation Ready
                  </Text>
                  <Text style={[styles.featurePreviewDesc, { color: colors.textSecondary }]}>
                    This financial tool connects directly to the simulated double-entry ledger. All currency rates and balances update immediately.
                  </Text>
                </View>
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: colors.primary }]}
                  onPress={handleModalClose}
                >
                  <Text style={styles.actionBtnText}>Done</Text>
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
      </Modal>

      <PinPadModal
        visible={pinSheetVisible}
        subtitle={
          recipientInfo
            ? `Send ${selectedCurrency} ${Number(amount || 0).toFixed(2)} to ${recipientInfo.name}`
            : undefined
        }
        amountLabel={`${selectedCurrency} ${Number(amount || 0).toFixed(2)}`}
        pin={pin}
        onChangePin={setPin}
        onSubmit={handlePinSubmit}
        loading={loading}
        error={pinError}
        onCancel={() => {
          setPinSheetVisible(false);
          setPin('');
          setPinError('');
        }}
      />

      <TransferSuccessModal
        visible={Boolean(successInfo)}
        amountLabel={successInfo?.amountLabel}
        recipient={successInfo?.recipient}
        reference={successInfo?.reference}
        onDone={handleModalClose}
      />
    </>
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
  currencyPills: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
    flexWrap: 'wrap',
  },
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
  recentAvatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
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
  quickAmountRow: {
    flexDirection: 'row',
    gap: 8,
    marginVertical: 12,
  },
  quickBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  quickBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  exchangePreviewBox: {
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
  convertedText: {
    fontSize: 14,
    fontWeight: '700',
  },
  pinHintBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 12,
  },
  pinHintText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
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
  featurePreviewBox: {
    alignItems: 'center',
    padding: 24,
    borderRadius: 18,
    gap: 10,
    marginVertical: 10,
  },
  featurePreviewTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  featurePreviewDesc: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
});
