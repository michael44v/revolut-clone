import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  Platform,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { X, ShieldCheck, Check } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';

const CHALLENGES = [
  { key: 'center', label: 'Center your face in the oval', duration: 2600 },
  { key: 'blink', label: 'Blink slowly', duration: 3200 },
  { key: 'turn', label: 'Turn your head slightly to the right', duration: 3200 },
];

export default function LiveFaceCapture({ visible, onClose, onCapture }) {
  const { colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef(null);
  const timers = useRef([]);
  const [cameraReady, setCameraReady] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState('');

  const clearTimers = () => {
    timers.current.forEach((timer) => clearTimeout(timer));
    timers.current = [];
  };

  const reset = () => {
    clearTimers();
    setCameraReady(false);
    setStepIndex(0);
    setCapturing(false);
    setError('');
  };

  useEffect(() => () => clearTimers(), []);

  useEffect(() => {
    if (!visible || !cameraReady || capturing || stepIndex >= CHALLENGES.length) return undefined;

    const timer = setTimeout(() => {
      setStepIndex((index) => index + 1);
    }, CHALLENGES[stepIndex].duration);
    timers.current.push(timer);

    return () => clearTimeout(timer);
  }, [visible, cameraReady, stepIndex, capturing]);

  useEffect(() => {
    if (!visible || stepIndex < CHALLENGES.length || capturing) return undefined;

    const timer = setTimeout(() => capture(), 400);
    timers.current.push(timer);
    return () => clearTimeout(timer);
  }, [visible, stepIndex, capturing]);

  async function capture() {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    setError('');
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.6,
        base64: true,
        exif: false,
      });
      const dataUrl = photo?.base64
        ? `data:image/jpeg;base64,${photo.base64}`
        : photo?.uri;
      if (!dataUrl) {
        throw new Error('No photo data');
      }
      onCapture?.(dataUrl);
      reset();
      handleClose();
    } catch (_e) {
      setCapturing(false);
      setError('Could not capture your face. Please try again.');
      setTimeout(reset, 600);
    }
  }

  const handleClose = () => {
    clearTimers();
    onClose?.();
  };

  const challenge = CHALLENGES[stepIndex];
  const checking = !permission;
  const denied = permission && !permission.granted;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleClose} onShow={reset} transparent={false}>
      <View style={[styles.container, { backgroundColor: '#000000' }]}>
        {checking ? (
          <View style={styles.centerBox}>
            <ActivityIndicator color="#FFFFFF" />
            <Text style={styles.message}>Preparing camera…</Text>
          </View>
        ) : denied ? (
          <View style={styles.centerBox}>
            <ShieldCheck size={40} color="#FFFFFF" />
            <Text style={styles.title}>Camera access needed</Text>
            <Text style={styles.message}>
              Live face verification uses your front camera. Allow camera access to continue.
            </Text>
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
              onPress={requestPermission}
            >
              <Text style={styles.primaryBtnText}>Allow camera</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleClose} style={styles.secondaryBtn}>
              <Text style={styles.secondaryBtnText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <CameraView
              ref={cameraRef}
              style={StyleSheet.absoluteFill}
              facing="front"
              mirror
              onCameraReady={() => setCameraReady(true)}
              onMountError={() => setError('Camera could not start on this device.')}
            />

            <View style={styles.overlay} pointerEvents="box-none">
              <View style={styles.topBar}>
                <TouchableOpacity onPress={handleClose} style={styles.closeBtn} accessibilityLabel="Close">
                  <X size={22} color="#FFFFFF" />
                </TouchableOpacity>
                <Text style={styles.topTitle}>Live face verification</Text>
                <View style={styles.closeBtn} />
              </View>

              <View style={styles.ovalWrap} pointerEvents="none">
                <View style={styles.oval} />
              </View>

              <View style={styles.bottomPanel}>
                <View style={styles.stepDots}>
                  {CHALLENGES.map((item, index) => (
                    <View
                      key={item.key}
                      style={[
                        styles.dot,
                        { backgroundColor: index < stepIndex ? '#22C55E' : index === stepIndex ? '#FFFFFF' : 'rgba(255,255,255,0.3)' },
                      ]}
                    />
                  ))}
                </View>

                {error ? (
                  <Text style={[styles.message, { color: '#FCA5A5' }]}>{error}</Text>
                ) : capturing ? (
                  <View style={styles.captureRow}>
                    <ActivityIndicator color="#FFFFFF" />
                    <Text style={styles.message}>Verifying your live photo…</Text>
                  </View>
                ) : stepIndex < CHALLENGES.length && challenge ? (
                  <>
                    <Text style={styles.challenge}>{challenge.label}</Text>
                    <Text style={styles.hint}>
                      {cameraReady
                        ? `Step ${stepIndex + 1} of ${CHALLENGES.length} · keep your face inside the oval`
                        : 'Starting camera…'}
                    </Text>
                  </>
                ) : (
                  <View style={styles.captureRow}>
                    <ActivityIndicator color="#FFFFFF" />
                    <Text style={styles.message}>Capturing your live selfie…</Text>
                  </View>
                )}

                <TouchableOpacity
                  style={[styles.manualBtn, { borderColor: 'rgba(255,255,255,0.45)' }]}
                  onPress={capture}
                  disabled={capturing}
                >
                  <Text style={styles.manualBtnText}>{capturing ? 'Capturing…' : 'Capture now'}</Text>
                </TouchableOpacity>

                <View style={styles.secureRow}>
                  <Check size={13} color="#22C55E" />
                  <Text style={styles.secureText}>Recorded live — gallery uploads are not accepted here</Text>
                </View>
              </View>
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 },
  title: { color: '#FFFFFF', fontSize: 20, fontWeight: '700', textAlign: 'center' },
  message: { color: '#E5E7EB', fontSize: 14, textAlign: 'center', lineHeight: 20 },
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Platform.select({ ios: 58, android: 34, default: 24 }),
    paddingHorizontal: 16,
  },
  topTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  ovalWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  oval: {
    width: 250,
    height: 330,
    borderRadius: 160,
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.85)',
  },
  bottomPanel: {
    paddingHorizontal: 24,
    paddingBottom: Platform.select({ ios: 44, default: 28 }),
    paddingTop: 18,
    backgroundColor: 'rgba(0,0,0,0.6)',
    gap: 10,
    alignItems: 'center',
  },
  stepDots: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  dot: { width: 26, height: 4, borderRadius: 2 },
  challenge: { color: '#FFFFFF', fontSize: 19, fontWeight: '700', textAlign: 'center' },
  hint: { color: '#D1D5DB', fontSize: 13, textAlign: 'center' },
  captureRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  manualBtn: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 20,
    borderWidth: 1,
    marginTop: 2,
  },
  manualBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  secureRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  secureText: { color: '#9CA3AF', fontSize: 11 },
  primaryBtn: {
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 14,
    marginTop: 6,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  secondaryBtn: { paddingVertical: 10 },
  secondaryBtnText: { color: '#9CA3AF', fontSize: 14, fontWeight: '600' },
});
