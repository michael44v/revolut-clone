import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ChevronLeft,
  ChevronRight,
  Check,
  Camera,
  FileText,
  Clock,
  ShieldAlert,
  ScanFace,
} from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../services/api';
import { VerifiedBadge } from '../components/KycBadge';
import LiveFaceCapture from '../components/LiveFaceCapture';

const DOCUMENT_TYPES = [
  { id: 'passport', label: 'Passport', description: 'Photo page with your details' },
  { id: 'national_id', label: 'National ID', description: 'Front and back of your ID card' },
  { id: 'drivers_license', label: "Driver's License", description: 'Front and back of your license' },
];

const TIERS = ['Basic', 'Standard', 'Premium'];

const STEPS = ['Document type', 'Front & back', 'Selfie'];

export default function KycScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user, updateUser, refreshUser } = useAuth();

  // An admin may have approved the documents since this session cached them.
  useEffect(() => {
    refreshUser?.();
  }, [refreshUser]);

  const [step, setStep] = useState(0);
  const [documentType, setDocumentType] = useState(null);
  const [tier, setTier] = useState(TIERS.includes(user?.tier) ? user.tier : 'Standard');
  const [front, setFront] = useState(null);
  const [back, setBack] = useState(null);
  const [selfie, setSelfie] = useState(null);
  const [selfieLive, setSelfieLive] = useState(false);
  const [liveVisible, setLiveVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);

  const status = result?.status || user?.kycStatus || 'unverified';
  const isVerified = status === 'verified';
  const isPending = status === 'pending';

  const pickImage = async (source, setter, aspect) => {
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          Alert.alert('Permission needed', 'Allow camera access to take this photo.');
          return;
        }
      } else {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          Alert.alert('Permission needed', 'Allow photo gallery access to upload this photo.');
          return;
        }
      }

      const options = {
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect,
        quality: 0.7,
        base64: true,
      };

      const res =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync(options);

      if (!res.canceled && res.assets && res.assets.length > 0) {
        const asset = res.assets[0];
        setter(asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri);
      }
    } catch (_e) {
      Alert.alert('Error', 'Could not open the camera or gallery.');
    }
  };

  const chooseImage = (setter, aspect) => {
    Alert.alert('Add photo', 'Take a photo or choose one from your gallery.', [
      { text: 'Camera', onPress: () => pickImage('camera', setter, aspect) },
      { text: 'Gallery', onPress: () => pickImage('library', setter, aspect) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const submitKyc = async () => {
    if (!documentType) {
      Alert.alert('Document type', 'Select the document you want to verify with.');
      setStep(0);
      return;
    }
    if (!front || !back) {
      Alert.alert('Documents required', 'Attach both the front and the back of your document.');
      setStep(1);
      return;
    }
    if (!selfie) {
      Alert.alert('Selfie required', 'Add a selfie so we can match it to your document.');
      setStep(2);
      return;
    }

    setSubmitting(true);
    const res = await apiRequest('/users/kyc', {
      method: 'POST',
      body: {
        tier,
        documentType,
        documentFront: front,
        documentBack: back,
        selfie,
      },
    });
    setSubmitting(false);

    if (res?.success && res?.data?.profile) {
      updateUser({
        kycStatus: res.data.profile.kycStatus,
        tier: res.data.profile.tier,
      });
      setResult({ status: res.data.profile.kycStatus, message: res.message });
    } else {
      Alert.alert('Verification failed', res?.message || 'Could not submit your KYC documents.');
    }
  };

  const renderStatusCard = () => {
    const color = isVerified ? colors.success : isPending ? colors.warning : colors.danger;
    const background = isVerified
      ? colors.successLight
      : isPending
      ? colors.warningLight
      : colors.dangerLight;
    const Icon = isVerified ? Check : isPending ? Clock : ShieldAlert;
    const title = isVerified
      ? 'Identity verified'
      : isPending
      ? 'Verification in progress'
      : 'Verification required';
    const description = isVerified
      ? `Your identity is verified on the ${user?.tier || tier} plan.`
      : isPending
      ? 'Your documents were submitted. An admin will review them shortly.'
      : 'Submit your ID document and a selfie to unlock transfers, requests and virtual cards.';

    return (
      <View style={[styles.statusCard, { backgroundColor: background, borderColor: color }]}>
        <View style={[styles.statusIcon, { backgroundColor: color }]}>
          <Icon size={20} color="#FFFFFF" strokeWidth={3} />
        </View>
        <View style={styles.statusTextWrap}>
          <View style={styles.statusTitleRow}>
            <Text style={[styles.statusTitle, { color }]}>{title}</Text>
            {isVerified ? <VerifiedBadge /> : null}
          </View>
          <Text style={[styles.statusDescription, { color: colors.textSecondary }]}>{description}</Text>
        </View>
      </View>
    );
  };

  const renderStepIndicator = () => (
    <View style={styles.stepRow}>
      {STEPS.map((label, index) => {
        const active = index === step;
        const done = index < step;
        return (
          <View key={label} style={styles.stepItem}>
            <View
              style={[
                styles.stepDot,
                {
                  backgroundColor: active || done ? colors.primary : colors.chip,
                },
              ]}
            >
              {done ? (
                <Check size={12} color="#FFFFFF" strokeWidth={3} />
              ) : (
                <Text
                  style={[
                    styles.stepNumber,
                    { color: active ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  {index + 1}
                </Text>
              )}
            </View>
            <Text style={[styles.stepLabel, { color: active ? colors.text : colors.textSecondary }]}>
              {label}
            </Text>
          </View>
        );
      })}
    </View>
  );

  const uploadCard = ({ label, hint, value, onPress, aspectLabel }) => (
    <TouchableOpacity
      style={[styles.uploadCard, { backgroundColor: colors.card, borderColor: colors.border }]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      {value ? (
        <Image source={{ uri: value }} style={styles.uploadPreview} resizeMode="cover" />
      ) : (
        <View style={[styles.uploadIcon, { backgroundColor: colors.primaryLight }]}>
          <Camera size={22} color={colors.primary} />
        </View>
      )}
      <View style={styles.uploadInfo}>
        <Text style={[styles.uploadLabel, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.uploadHint, { color: colors.textSecondary }]}>
          {value ? 'Photo added — tap to replace' : hint}
        </Text>
        {aspectLabel ? (
          <Text style={[styles.uploadMeta, { color: colors.textMuted }]}>{aspectLabel}</Text>
        ) : null}
      </View>
      <ChevronRight size={18} color={colors.textSecondary} />
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
          <ChevronLeft size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Identity verification</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {renderStatusCard()}

        {isVerified && !result ? null : result ? (
          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: colors.primary, marginTop: 24 }]}
            onPress={() => router.back()}
          >
            <Text style={styles.primaryBtnText}>Done</Text>
          </TouchableOpacity>
        ) : (
          <>
            {isPending ? null : renderStepIndicator()}

            {isPending ? null : step === 0 ? (
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>Select document type</Text>
                {DOCUMENT_TYPES.map((doc) => {
                  const selected = documentType === doc.id;
                  return (
                    <TouchableOpacity
                      key={doc.id}
                      style={[
                        styles.optionCard,
                        {
                          backgroundColor: colors.card,
                          borderColor: selected ? colors.primary : colors.border,
                        },
                      ]}
                      onPress={() => setDocumentType(doc.id)}
                      activeOpacity={0.8}
                    >
                      <View
                        style={[
                          styles.optionIcon,
                          { backgroundColor: selected ? colors.primaryLight : colors.chip },
                        ]}
                      >
                        <FileText size={20} color={selected ? colors.primary : colors.textSecondary} />
                      </View>
                      <View style={styles.optionInfo}>
                        <Text style={[styles.optionTitle, { color: colors.text }]}>{doc.label}</Text>
                        <Text style={[styles.optionDescription, { color: colors.textSecondary }]}>
                          {doc.description}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.radio,
                          {
                            borderColor: selected ? colors.primary : colors.border,
                            backgroundColor: selected ? colors.primary : 'transparent',
                          },
                        ]}
                      >
                        {selected ? <Check size={12} color="#FFFFFF" strokeWidth={3} /> : null}
                      </View>
                    </TouchableOpacity>
                  );
                })}

                <Text style={[styles.sectionTitle, { color: colors.text, marginTop: 18 }]}>
                  Verification tier
                </Text>
                <View style={styles.tierRow}>
                  {TIERS.map((item) => (
                    <TouchableOpacity
                      key={item}
                      style={[
                        styles.tierPill,
                        {
                          backgroundColor: tier === item ? colors.primary : colors.chip,
                        },
                      ]}
                      onPress={() => setTier(item)}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.tierText,
                          { color: tier === item ? '#FFFFFF' : colors.text },
                        ]}
                      >
                        {item}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <TouchableOpacity
                  style={[
                    styles.primaryBtn,
                    {
                      backgroundColor: documentType ? colors.primary : colors.border,
                      marginTop: 24,
                    },
                  ]}
                  disabled={!documentType}
                  onPress={() => setStep(1)}
                >
                  <Text style={styles.primaryBtnText}>Continue</Text>
                </TouchableOpacity>
              </View>
            ) : step === 1 ? (
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>Attach your document</Text>
                <Text style={[styles.sectionHint, { color: colors.textSecondary }]}>
                  Photos must be clear, in colour and show all four corners.
                </Text>

                {uploadCard({
                  label: 'Front of document',
                  hint: 'Tap to take a photo or choose a file',
                  value: front,
                  onPress: () => chooseImage(setFront, [3, 2]),
                })}
                {uploadCard({
                  label: 'Back of document',
                  hint: 'Tap to take a photo or choose a file',
                  value: back,
                  onPress: () => chooseImage(setBack, [3, 2]),
                })}

                <View style={styles.footerRow}>
                  <TouchableOpacity
                    style={[styles.secondaryBtn, { backgroundColor: colors.cardSecondary }]}
                    onPress={() => setStep(0)}
                  >
                    <Text style={[styles.secondaryBtnText, { color: colors.text }]}>Back</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.primaryBtn,
                      {
                        backgroundColor: front && back ? colors.primary : colors.border,
                        flex: 1,
                      },
                    ]}
                    disabled={!front || !back}
                    onPress={() => setStep(2)}
                  >
                    <Text style={styles.primaryBtnText}>Continue</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>Take a selfie</Text>
                <Text style={[styles.sectionHint, { color: colors.textSecondary }]}>
                  Face the camera in good lighting. We compare it with your document photo.
                </Text>

                <TouchableOpacity
                  style={[styles.selfieCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                  onPress={() => setLiveVisible(true)}
                  activeOpacity={0.8}
                >
                  {selfie ? (
                    <Image source={{ uri: selfie }} style={styles.selfiePreview} resizeMode="cover" />
                  ) : (
                    <View style={[styles.selfiePlaceholder, { backgroundColor: colors.primaryLight }]}>
                      <ScanFace size={40} color={colors.primary} />
                    </View>
                  )}
                  <Text style={[styles.uploadLabel, { color: colors.text, marginTop: 12 }]}>
                    {selfie ? 'Live selfie captured' : 'Start live face verification'}
                  </Text>
                  <Text style={[styles.uploadHint, { color: colors.textSecondary }]}>
                    {selfie
                      ? 'Tap to verify again with the live camera'
                      : 'Uses your front camera — follow the on-screen prompts'}
                  </Text>
                  {selfieLive ? (
                    <View style={[styles.liveBadge, { backgroundColor: colors.successLight }]}>
                      <Check size={12} color={colors.success} strokeWidth={3} />
                      <Text style={[styles.liveBadgeText, { color: colors.success }]}>Verified live</Text>
                    </View>
                  ) : null}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.uploadInsteadBtn}
                  onPress={() => pickImage('library', (value) => { setSelfieLive(false); setSelfie(value); }, [1, 1])}
                >
                  <Text style={[styles.uploadInsteadText, { color: colors.textSecondary }]}>
                    Upload a selfie from the gallery instead
                  </Text>
                </TouchableOpacity>

                <View style={styles.footerRow}>
                  <TouchableOpacity
                    style={[styles.secondaryBtn, { backgroundColor: colors.cardSecondary }]}
                    onPress={() => setStep(1)}
                  >
                    <Text style={[styles.secondaryBtnText, { color: colors.text }]}>Back</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.primaryBtn,
                      {
                        backgroundColor: selfie ? colors.primary : colors.border,
                        flex: 1,
                      },
                    ]}
                    disabled={!selfie || submitting}
                    onPress={submitKyc}
                  >
                    {submitting ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.primaryBtnText}>Submit for verification</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </>
        )}

        <Text style={[styles.privacyNote, { color: colors.textMuted }]}>
          Your documents are encrypted in transit and only used to verify your identity.
        </Text>
      </ScrollView>

      <LiveFaceCapture
        visible={liveVisible}
        onClose={() => setLiveVisible(false)}
        onCapture={(dataUrl) => {
          setSelfie(dataUrl);
          setSelfieLive(true);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  backBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 17, fontWeight: '700' },
  content: { paddingHorizontal: 20, paddingBottom: 40, gap: 16 },
  statusCard: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
  },
  statusIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusTextWrap: { flex: 1, gap: 3 },
  statusTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusTitle: { fontSize: 15, fontWeight: '700' },
  statusDescription: { fontSize: 12, lineHeight: 17 },
  stepRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  stepItem: { alignItems: 'center', gap: 6, flex: 1 },
  stepDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumber: { fontSize: 12, fontWeight: '700' },
  stepLabel: { fontSize: 10, fontWeight: '600' },
  section: { gap: 10 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  sectionHint: { fontSize: 12, lineHeight: 17, marginBottom: 2 },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  optionIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionInfo: { flex: 1, gap: 2 },
  optionTitle: { fontSize: 14, fontWeight: '600' },
  optionDescription: { fontSize: 11 },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tierRow: { flexDirection: 'row', gap: 8 },
  tierPill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 14,
    alignItems: 'center',
  },
  tierText: { fontSize: 13, fontWeight: '600' },
  uploadCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  uploadIcon: {
    width: 52,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadPreview: { width: 52, height: 52, borderRadius: 14 },
  uploadInfo: { flex: 1, gap: 2 },
  uploadLabel: { fontSize: 14, fontWeight: '600' },
  uploadHint: { fontSize: 11 },
  uploadMeta: { fontSize: 10 },
  selfieCard: {
    alignItems: 'center',
    padding: 20,
    borderRadius: 18,
    borderWidth: 1,
  },
  selfiePlaceholder: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selfiePreview: { width: 120, height: 120, borderRadius: 60 },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginTop: 8,
  },
  liveBadgeText: { fontSize: 11, fontWeight: '700' },
  uploadInsteadBtn: { alignItems: 'center', paddingVertical: 4 },
  uploadInsteadText: { fontSize: 12, fontWeight: '600', textDecorationLine: 'underline' },
  footerRow: { flexDirection: 'row', gap: 10, marginTop: 18 },
  primaryBtn: {
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  secondaryBtn: {
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  secondaryBtnText: { fontSize: 15, fontWeight: '600' },
  privacyNote: { fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: 10 },
});
