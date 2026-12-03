import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Modal, Image, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Lock, Unlock, Plus, ShieldCheck, Eye, EyeOff, Globe, CreditCard } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { cardService } from '../../services/dashboardService';
import { financialStore } from '../../services/financialStore';
import { apiRequest } from '../../services/api';
import * as ImagePicker from 'expo-image-picker';

export default function CardsScreen() {
  const { colors } = useTheme();
  const { user, updateUser } = useAuth();
  const [cards, setCards] = useState([]);
  const [showNumbers, setShowNumbers] = useState(false);

  const [kycVisible, setKycVisible] = useState(false);
  const [kycTier, setKycTier] = useState('Standard');
  const [idDocument, setIdDocument] = useState(null);
  const [kycLoading, setKycLoading] = useState(false);

  const handleGetCard = () => {
    if (user?.kycStatus !== 'verified' || user?.tier === 'Standard') {
      setKycVisible(true);
      return;
    }
    Alert.alert('New Card', 'Instant disposable virtual card generated and activated.');
  };

  const pickIdDocument = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.7,
      base64: true,
    });
    if (!res.canceled && res.assets && res.assets.length > 0) {
      const asset = res.assets[0];
      setIdDocument(asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri);
    }
  };

  const submitKyc = async () => {
    if (!idDocument) {
      Alert.alert('ID Required', 'Please upload an ID document to continue.');
      return;
    }
    setKycLoading(true);
    try {
      const res = await apiRequest('/users/kyc', {
        method: 'POST',
        body: { tier: kycTier, idDocument },
      });
      if (res?.success && res?.data?.profile) {
        updateUser(res.data.profile);
        setKycVisible(false);
        Alert.alert('KYC Verified', 'You can now apply for a virtual card.');
      } else {
        Alert.alert('Error', res?.message || 'KYC verification failed');
      }
    } catch (_e) {
      Alert.alert('Error', 'KYC verification failed');
    } finally {
      setKycLoading(false);
    }
  };

  useEffect(() => {
  let isMounted = true;

  async function load() {
    try {
      const res = await cardService.getCards();

      if (!isMounted) return;

      if (res?.success) {
        const cardList = Array.isArray(res.data)
          ? res.data
          : Array.isArray(res.data?.cards)
            ? res.data.cards
            : [];

        setCards(cardList);
      } else {
        setCards([]);
        console.warn('Failed to load cards:', res?.message);
      }
    } catch (error) {
      console.error('Card loading error:', error);

      if (isMounted) {
        setCards([]);
      }
    }
  }

  load();

  const unsubscribe = financialStore.subscribe(() => {
    if (isMounted) load();
  });

  return () => {
    isMounted = false;
    unsubscribe?.();
  };
}, []);

const toggleFreeze = async (cardId) => {
  const res = await cardService.toggleFreeze(cardId);

  if (res?.success) {
    setCards((prev) =>
      (Array.isArray(prev) ? prev : []).map((c) =>
        c.id === cardId
          ? { ...c, isFrozen: !c.isFrozen }
          : c
      )
    );
  }
};

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Virtual Cards</Text>
        <TouchableOpacity
          style={[styles.newCardBtn, { backgroundColor: colors.primaryLight }]}
          onPress={handleGetCard}
          activeOpacity={0.8}
        >
          <Plus size={16} color={colors.primary} />
          <Text style={[styles.newCardText, { color: colors.primary }]}>Get Card</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {(Array.isArray(cards) ? cards : []).map((c) => (
          <View key={c.id} style={styles.cardSection}>
            <LinearGradient
              colors={c.isFrozen ? ['#3F4452', '#1E212A'] : c.colorGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.cardGraphic}
            >
              <View style={styles.cardGraphicTop}>
                <View style={styles.typeBadge}>
                  <CreditCard size={12} color="#FFFFFF" />
                  <Text style={styles.cardType}>{c.type.toUpperCase()}</Text>
                </View>
                <Text style={styles.cardBrand}>{c.brand}</Text>
              </View>

              <Text style={styles.cardNumber}>
                {showNumbers ? (c.fullCardNumber || '4892  3819  2019  4892') : c.cardNumberMasked}
              </Text>

              <View style={styles.cardGraphicBottom}>
                <View>
                  <Text style={styles.cardHolderLabel}>CARDHOLDER</Text>
                  <Text style={styles.cardHolderName}>{c.cardholderName}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.cardHolderLabel}>EXPIRES / CVV</Text>
                  <Text style={styles.cardExpiry}>
                    {c.expiry} • {showNumbers ? (c.cvv || '842') : '•••'}
                  </Text>
                </View>
              </View>
            </LinearGradient>

            {/* Spend limit tracking */}
            <View style={[styles.spendTracker, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.spendTrackerTop}>
                <Text style={[styles.spendLabel, { color: colors.textSecondary }]}>Monthly Limit Used</Text>
                <Text style={[styles.spendVal, { color: colors.text }]}>
                  ${c.currentSpend?.toFixed(2) || '0.00'} / ${c.monthlyLimit?.toLocaleString() || '5,000'}
                </Text>
              </View>
              <View style={styles.spendBarTrack}>
                <View
                  style={[
                    styles.spendBarFill,
                    {
                      width: `${Math.min(
                        Math.round(((c.currentSpend || 0) / (c.monthlyLimit || 5000)) * 100),
                        100
                      )}%`,
                      backgroundColor: c.accentColor || colors.primary,
                    },
                  ]}
                />
              </View>
            </View>

            <View style={[styles.controlsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <TouchableOpacity
                style={styles.controlItem}
                onPress={() => toggleFreeze(c.id)}
                activeOpacity={0.7}
              >
                <View style={[styles.controlIcon, { backgroundColor: colors.cardSecondary }]}>
                  {c.isFrozen ? (
                    <Unlock size={18} color={colors.success} />
                  ) : (
                    <Lock size={18} color={colors.danger} />
                  )}
                </View>
                <Text style={[styles.controlLabel, { color: colors.text }]}>
                  {c.isFrozen ? 'Unfreeze' : 'Freeze'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.controlItem}
                onPress={() => setShowNumbers(!showNumbers)}
                activeOpacity={0.7}
              >
                <View style={[styles.controlIcon, { backgroundColor: colors.cardSecondary }]}>
                  {showNumbers ? (
                    <EyeOff size={18} color={colors.primary} />
                  ) : (
                    <Eye size={18} color={colors.primary} />
                  )}
                </View>
                <Text style={[styles.controlLabel, { color: colors.text }]}>
                  {showNumbers ? 'Hide Details' : 'Show Details'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.controlItem}
                onPress={() =>
                  Alert.alert(
                    'Online Spending Protection',
                    'Dynamic 3D-Secure simulation is active. Disposable card numbers rotate immediately after payment completion.'
                  )
                }
                activeOpacity={0.7}
              >
                <View style={[styles.controlIcon, { backgroundColor: colors.cardSecondary }]}>
                  <Globe size={18} color={colors.primary} />
                </View>
                <Text style={[styles.controlLabel, { color: colors.text }]}>Security</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

        <View style={[styles.safetyNotice, { backgroundColor: colors.cardSecondary }]}>
          <ShieldCheck size={20} color={colors.success} />
          <Text style={[styles.safetyText, { color: colors.textSecondary }]}>
            All card numbers and CVVs are fictional simulation data. Instant freeze immediately blocks all simulated merchant debits.
          </Text>
        </View>
      </ScrollView>

      {/* KYC Verification Modal */}
      <Modal visible={kycVisible} transparent animationType="slide">
        <View style={[styles.detailOverlay, { backgroundColor: colors.modalOverlay }]}>
          <View style={[styles.detailCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.detailTitle, { color: colors.text }]}>KYC Verification</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 13, marginBottom: 12, textAlign: 'center' }}>
              Upload a valid ID document to verify your identity before applying for a card.
            </Text>

            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              {['Basic', 'Standard', 'Premium'].map((tier) => (
                <TouchableOpacity
                  key={tier}
                  style={[styles.filterChip, { backgroundColor: kycTier === tier ? colors.primary : colors.chip, flex: 1 }]}
                  onPress={() => setKycTier(tier)}
                >
                  <Text style={{ color: kycTier === tier ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '600', textAlign: 'center' }}>
                    {tier}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity
              style={[styles.newCardBtn, { backgroundColor: colors.primaryLight, alignSelf: 'stretch', justifyContent: 'center', marginBottom: 12 }]}
              onPress={pickIdDocument}
              activeOpacity={0.8}
            >
              <Text style={[styles.newCardText, { color: colors.primary }]}>
                {idDocument ? 'ID Document Selected' : 'Upload ID Document'}
              </Text>
            </TouchableOpacity>

            {idDocument ? (
              <Image source={{ uri: idDocument }} style={{ width: '100%', height: 120, borderRadius: 12, marginBottom: 12 }} resizeMode="cover" />
            ) : null}

            <TouchableOpacity
              style={[styles.newCardBtn, { backgroundColor: colors.primary, alignSelf: 'stretch', justifyContent: 'center', marginBottom: 8 }]}
              onPress={submitKyc}
              disabled={kycLoading}
              activeOpacity={0.8}
            >
              {kycLoading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={[styles.newCardText, { color: '#FFFFFF' }]}>Submit KYC</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.newCardBtn, { backgroundColor: colors.cardSecondary, alignSelf: 'stretch', justifyContent: 'center' }]}
              onPress={() => setKycVisible(false)}
              activeOpacity={0.8}
            >
              <Text style={[styles.newCardText, { color: colors.text }]}>Cancel</Text>
            </TouchableOpacity>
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
  detailOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(0,0,0,0.5)',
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
    marginBottom: 8,
    textAlign: 'center',
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  newCardBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  newCardText: {
    fontSize: 13,
    fontWeight: '600',
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 32,
    gap: 20,
  },
  cardSection: {
    gap: 12,
  },
  cardGraphic: {
    height: 195,
    borderRadius: 22,
    padding: 22,
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 5,
  },
  cardGraphicTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  cardType: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  cardBrand: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    fontStyle: 'italic',
  },
  cardNumber: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '600',
    letterSpacing: 2,
  },
  cardGraphicBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  cardHolderLabel: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  cardHolderName: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  cardExpiry: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  spendTracker: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    gap: 8,
  },
  spendTrackerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  spendLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  spendVal: {
    fontSize: 12,
    fontWeight: '600',
  },
  spendBarTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#E5E7EB',
    overflow: 'hidden',
  },
  spendBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  controlsCard: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 14,
    borderRadius: 18,
    borderWidth: 1,
  },
  controlItem: {
    alignItems: 'center',
    gap: 6,
  },
  controlIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  safetyNotice: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    padding: 16,
    borderRadius: 16,
    marginTop: 4,
  },
  safetyText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
  },
});
