import React, { useRef, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Platform,
  Alert,
  Linking,
  Share,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import * as MediaLibrary from 'expo-media-library';
import * as Clipboard from 'expo-clipboard';
import {
  X,
  Check,
  Share2,
  Download,
  MessageCircle,
  ArrowRight,
} from 'lucide-react-native';
import { buildReceiptMessage } from '../utils/receipt';

const BG = '#0B0B0C';
const CARD = '#191A1C';
const GREEN = '#2ECC8F';
const MUTED = 'rgba(255,255,255,0.58)';
const BLUE = '#7AA2FF';

function ActionPill({ icon: Icon, label, onPress, primary, disabled, loading }) {
  return (
    <TouchableOpacity
      style={[styles.pill, primary ? styles.pillPrimary : styles.pillSecondary, disabled && { opacity: 0.6 }]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
    >
      {loading ? (
        <ActivityIndicator size="small" color={primary ? '#0B0B0C' : '#FFFFFF'} />
      ) : (
        <Icon size={16} color={primary ? '#0B0B0C' : '#FFFFFF'} strokeWidth={2.4} />
      )}
      <Text style={[styles.pillText, { color: primary ? '#0B0B0C' : '#FFFFFF' }]} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function StepMarker({ state, isLast }) {
  if (state === 'failed') {
    return (
      <View style={[styles.checkCircle, { backgroundColor: '#FF5A5A' }]}>
        <X size={12} color="#2A0808" strokeWidth={3.4} />
      </View>
    );
  }
  if (state === 'done' && isLast) {
    return (
      <View style={[styles.checkCircle, { backgroundColor: GREEN }]}>
        <Check size={13} color="#052015" strokeWidth={3.4} />
      </View>
    );
  }
  return (
    <View
      style={[
        styles.dot,
        {
          backgroundColor:
            state === 'done' || state === 'current' ? GREEN : '#3A3B3E',
          width: state === 'current' ? 10 : 8,
          height: state === 'current' ? 10 : 8,
          borderRadius: 5,
          marginTop: 7,
        },
      ]}
    />
  );
}

export default function ReceiptModal({ visible, receipt, onClose }) {
  const shotRef = useRef(null);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');

  const captureImage = async () =>
    captureRef(shotRef, {
      format: 'png',
      quality: 1,
      result: Platform.OS === 'web' ? 'data-uri' : 'tmpfile',
    });

  const handleShare = async () => {
    if (!receipt || busy) return;
    setNotice('');
    setBusy('share');
    const message = buildReceiptMessage(receipt);
    try {
      if (Platform.OS === 'web') {
        const uri = await captureImage();
        if (typeof navigator !== 'undefined' && navigator.share) {
          await navigator.share({ title: receipt.receiptId, text: message });
        } else {
          // Fall back to downloading the image and copying the receipt text.
          const link = document.createElement('a');
          link.href = uri;
          link.download = `${receipt.receiptId}.png`;
          document.body.appendChild(link);
          link.click();
          link.remove();
          await Clipboard.setStringAsync(message);
          setNotice('Receipt saved and text copied. Paste it in WhatsApp.');
        }
        return;
      }
      const uri = await captureImage();
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'image/png',
          dialogTitle: `Share ${receipt.receiptId}`,
          UTI: 'public.png',
        });
      } else {
        await Share.share({ message });
      }
    } catch (e) {
      if (!/cancel/i.test(String(e?.message || ''))) {
        Alert.alert('Share failed', e?.message || 'Could not share the receipt.');
      }
    } finally {
      setBusy('');
    }
  };

  const handleWhatsApp = async () => {
    if (!receipt) return;
    const encoded = encodeURIComponent(buildReceiptMessage(receipt));
    const appUrl = `whatsapp://send?text=${encoded}`;
    const webUrl = `https://wa.me/?text=${encoded}`;
    try {
      if (Platform.OS !== 'web') {
        const canOpen = await Linking.canOpenURL(appUrl).catch(() => false);
        if (canOpen) {
          await Linking.openURL(appUrl);
          return;
        }
      }
      await Linking.openURL(webUrl);
    } catch (_e) {
      Alert.alert('WhatsApp', 'WhatsApp could not be opened. Install WhatsApp or use Share.');
    }
  };

  const handleDownload = async () => {
    if (!receipt || busy) return;
    setNotice('');
    setBusy('download');
    try {
      const uri = await captureImage();
      if (Platform.OS === 'web') {
        const link = document.createElement('a');
        link.href = uri;
        link.download = `${receipt.receiptId}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setNotice(`${receipt.receiptId}.png downloaded.`);
        return;
      }
      const permission = await MediaLibrary.requestPermissionsAsync(true);
      if (!permission.granted) {
        Alert.alert('Permission needed', 'Allow photo access to save the receipt image.');
        return;
      }
      await MediaLibrary.Asset.create(uri);
      Alert.alert('Receipt saved', `${receipt.receiptId} was saved to your photos.`);
    } catch (e) {
      Alert.alert('Download failed', e?.message || 'Could not save the receipt image.');
    } finally {
      setBusy('');
    }
  };

  if (!receipt) return null;

  return (
    <Modal visible={!!visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
          <View style={styles.topBar}>
            <Text style={styles.topTitle}>Receipt</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.7}>
              <X size={22} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scroll}
          >
            <View ref={shotRef} collapsable={false} style={styles.sheet}>
              <LinearGradient
                colors={['#14513C', '#0C2119', BG]}
                locations={[0, 0.5, 1]}
                style={styles.glow}
                pointerEvents="none"
              />

              {/* Header: avatar, name, amount, time */}
              <View style={styles.hero}>
                <View style={styles.avatarWrap}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{receipt.initials}</Text>
                  </View>
                  <View style={styles.avatarBadge}>
                    <ArrowRight size={13} color="#0B0B0C" strokeWidth={3.2} />
                  </View>
                </View>
                <Text style={styles.name} numberOfLines={1}>
                  {receipt.name}
                </Text>
                <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>
                  {receipt.amountText}
                </Text>
                <Text style={styles.time}>{receipt.timeLabel}</Text>
              </View>

              {/* Action pills */}
              <View style={styles.pills}>
                <ActionPill
                  icon={Share2}
                  label="Share"
                  primary
                  onPress={handleShare}
                  disabled={!!busy}
                  loading={busy === 'share'}
                />
                <ActionPill
                  icon={MessageCircle}
                  label="WhatsApp"
                  onPress={handleWhatsApp}
                  disabled={!!busy}
                />
                <ActionPill
                  icon={Download}
                  label="Download"
                  onPress={handleDownload}
                  disabled={!!busy}
                  loading={busy === 'download'}
                />
              </View>

              {notice ? <Text style={styles.notice}>{notice}</Text> : null}

              {/* Reference + shareable receipt ID */}
              <View style={styles.refCard}>
                <Text style={styles.refLabel}>Reference</Text>
                <Text style={styles.refValue} numberOfLines={2}>
                  {receipt.reference || receipt.receiptId}
                </Text>
                <View style={styles.refDivider} />
                <Text style={styles.refLabel}>Receipt ID</Text>
                <Text style={styles.refValue} selectable>
                  {receipt.receiptId}
                </Text>
              </View>

              {/* Status + timeline */}
              <View style={styles.statusCard}>
                <View style={styles.statusHeader}>
                  <Text style={styles.statusTitle} numberOfLines={1}>
                    {receipt.statusTitle}
                  </Text>
                  <TouchableOpacity style={styles.shareLink} onPress={handleShare} activeOpacity={0.7}>
                    <Share2 size={15} color={BLUE} strokeWidth={2.4} />
                    <Text style={styles.shareLinkText}>Share</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.timeline}>
                  {receipt.timeline.map((step, index) => {
                    const isLast = index === receipt.timeline.length - 1;
                    const dim = step.state === 'upcoming';
                    const lineColor =
                      step.state === 'upcoming' || step.state === 'failed'
                        ? '#333438'
                        : GREEN;
                    return (
                      <View key={`${step.title}-${index}`} style={styles.stepRow}>
                        <View style={styles.rail}>
                          <StepMarker state={step.state} isLast={isLast} />
                          {!isLast ? (
                            <View style={[styles.railLine, { backgroundColor: lineColor }]} />
                          ) : null}
                        </View>
                        <View style={styles.stepBody}>
                          <Text
                            style={[
                              styles.stepTitle,
                              { color: step.state === 'failed' ? '#FF7A7A' : '#FFFFFF', opacity: dim ? 0.55 : 1 },
                            ]}
                          >
                            {step.title}
                          </Text>
                          {step.time ? (
                            <Text style={styles.stepTime}>{step.time}</Text>
                          ) : step.state === 'current' ? (
                            <Text style={styles.stepTime}>In progress</Text>
                          ) : step.state === 'upcoming' ? (
                            <Text style={styles.stepTime}>Pending</Text>
                          ) : null}

                         
                        </View>
                        
                      </View>
                      
                    );
                  })}
                   
                </View>
              </View>

              <Text style={styles.footer}>Revolut · Verified receipt</Text>
            </View>
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  safe: { flex: 1 },
  topBar: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  topTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  scroll: { paddingBottom: 28, alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: BG,
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 26,
    overflow: 'hidden',
  },
  glow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 330,
  },
  hero: { alignItems: 'center', paddingTop: 8 },
  avatarWrap: { marginBottom: 14 },
  avatar: {
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: '#24C48C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#FFFFFF', fontSize: 30, fontWeight: '800', letterSpacing: 0.5 },
  avatarBadge: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '600',
    letterSpacing: 0.1,
    maxWidth: '90%',
  },
  amount: {
    color: '#FFFFFF',
    fontSize: 48,
    fontWeight: '800',
    letterSpacing: -1.6,
    marginTop: 6,
    maxWidth: '100%',
  },
  time: { color: MUTED, fontSize: 14, marginTop: 4, marginBottom: 22 },

  pills: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  pill: {
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    flexGrow: 1,
    flexBasis: 0,
  },
  pillPrimary: { backgroundColor: '#FFFFFF' },
  pillSecondary: { backgroundColor: '#2A2B2E' },
  pillText: { fontSize: 13.5, fontWeight: '700' },
  notice: { color: GREEN, fontSize: 12, marginBottom: 12, textAlign: 'center' },

  refCard: {
    backgroundColor: CARD,
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingVertical: 16,
    marginBottom: 14,
  },
  refLabel: { color: MUTED, fontSize: 13, fontWeight: '600' },
  refValue: { color: '#FFFFFF', fontSize: 17, fontWeight: '600', marginTop: 5, letterSpacing: 0.2 },
  refDivider: { height: StyleSheet.hairlineWidth, backgroundColor: '#2E3033', marginVertical: 12 },

  statusCard: {
    backgroundColor: CARD,
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingVertical: 18,
  },
  statusHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 18,
  },
  statusTitle: { color: 'rgba(255,255,255,0.62)', fontSize: 16, fontWeight: '700', flexShrink: 1 },
  shareLink: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  shareLinkText: { color: BLUE, fontSize: 16, fontWeight: '700' },

  timeline: { gap: 0 },
  stepRow: { flexDirection: 'row', gap: 12 },
  rail: { width: 22, alignItems: 'center' },
  dot: {},
  checkCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  railLine: { width: 3, flex: 1, borderRadius: 2, marginVertical: 6, minHeight: 26 },
  stepBody: { flex: 1, paddingBottom: 20 },
  stepTitle: { fontSize: 15.5, fontWeight: '700', lineHeight: 21 },
  stepTime: { color: MUTED, fontSize: 13.5, lineHeight: 19, marginTop: 3 },

  footer: {
    color: 'rgba(255,255,255,0.32)',
    fontSize: 11.5,
    textAlign: 'center',
    marginTop: 18,
    letterSpacing: 0.3,
  },
});
