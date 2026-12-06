import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  useWindowDimensions,
  Animated,
  Easing,
} from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Sparkles } from 'lucide-react-native';
import { useAuth } from '../../context/AuthContext';

// Single image used for the animated card
const CARD_IMAGE = require('../assets/images/image.png');

// x / y are fractions of the screen (0-1). Most bubbles sit in the top half.
// dx / dy = how far (px) the bubble drifts; duration = one full drift (ms).
const BUBBLES = [
  { size: 260, x: 0.15, y: 0.08, dx: 28, dy: 36, duration: 16000, delay: 0 },
  { size: 340, x: 0.75, y: 0.22, dx: -32, dy: 40, duration: 19000, delay: 800 },
  { size: 180, x: 0.45, y: 0.04, dx: 22, dy: 30, duration: 15000, delay: 400 },
  { size: 280, x: 0.1,  y: 0.4,  dx: 26, dy: -34, duration: 18000, delay: 1200 },
];

function Bubble({ size, x, y, dx, dy, duration, delay, screenW, screenH }) {
  const t = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.sequence([
      Animated.delay(delay),
      Animated.loop(
        Animated.sequence([
          Animated.timing(t, {
            toValue: 1,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(t, {
            toValue: 0,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ])
      ),
    ]);
    anim.start();
    return () => anim.stop();
  }, [t, duration, delay]);

  const translateX = t.interpolate({ inputRange: [0, 1], outputRange: [0, dx] });
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [0, dy] });
  const scale = t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] });

  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: x * screenW - size / 2,
        top: y * screenH - size / 2,
        width: size,
        height: size,
        borderRadius: size / 2,
       backgroundColor: 'rgba(120, 111, 238, 0.05)',
borderWidth: 0,
        borderColor: 'rgba(170, 160, 255, 0.22)',
        transform: [{ translateX }, { translateY }, { scale }],
      }}
    />
  );
}

export default function WelcomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { loginAsDemo, isLoading } = useAuth();

  // ---- Animation values (normalized 0 → 1) ----
  const [bobY] = useState(() => new Animated.Value(0));
  const [progress] = useState(() => new Animated.Value(0));
  const [shadowPulse] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const bob = Animated.loop(
      Animated.sequence([
        Animated.timing(bobY, {
          toValue: 1,
          duration: 1400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(bobY, {
          toValue: 0,
          duration: 1400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    const breathe = Animated.loop(
      Animated.sequence([
        Animated.timing(progress, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(progress, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    const shadow = Animated.loop(
      Animated.sequence([
        Animated.timing(shadowPulse, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: false,
        }),
        Animated.timing(shadowPulse, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: false,
        }),
      ])
    );

    bob.start();
    breathe.start();
    shadow.start();
    return () => {
      bob.stop();
      breathe.stop();
      shadow.stop();
    };
  }, [bobY, progress, shadowPulse]);

  // ---- Interpolate numbers → valid transform strings ----
  const translateY = bobY.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -14],
  });
  const rotateZ = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['-2deg', '-7deg'],
  });
  const rotateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['4deg', '10deg'],
  });
  const scale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.025],
  });
  const shadowOpacity = shadowPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.18, 0.32],
  });

  const handleDemoLogin = async () => {
    const res = await loginAsDemo();
    if (res.success) {
      router.replace('/(tabs)');
    }
  };

  const cardWidth = Math.min(width * 0.82, 360);
  const cardTop = height * 0.24;

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      {/* Background gradient */}
      <LinearGradient
        colors={['#2A2560', '#14122B', '#0C0B1E']}
        style={StyleSheet.absoluteFill}
      />

      {/* Floating bubbles */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {BUBBLES.map((b, i) => (
          <Bubble key={i} {...b} screenW={width} screenH={height} />
        ))}
      </View>

      {/* Animated card — single image, floating / tilting in 3D */}
      <Animated.View
        style={[
          styles.cardWrap,
          {
            width: cardWidth,
            top: cardTop,
            transform: [
              { perspective: 800 },
              { translateY },
              { rotateZ },
              { rotateX },
              { scale },
            ],
          },
        ]}
      >
        
      </Animated.View>

      {/* Tagline under the card */}
      <View style={[styles.taglineWrap, { top: cardTop + cardWidth / 1.586 + 40 }]}>
        <Text style={styles.taglineTitle}>Revolut</Text>
        <Text style={styles.taglineSub}>
          Multi-currency accounts across the USA, UK and Canada.
        </Text>
      </View>

      {/* Bottom actions */}
      <View style={[styles.actions, { paddingBottom: Math.max(insets.bottom, 24) + 8 }]}>
        <TouchableOpacity
          style={styles.primaryButton}
          onPress={() => router.push('/(auth)/register')}
          activeOpacity={0.9}
        >
          <Text style={styles.primaryButtonText}>Create account</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={() => router.push('/(auth)/login')}
          activeOpacity={0.8}
        >
          <Text style={styles.secondaryButtonText}>Log in</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={handleDemoLogin} disabled={isLoading}>
          <Text style={styles.demoLink}>
            {isLoading ? 'Signing in…' : ''}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0C0B1E',
  },

  // Animated card
  cardWrap: {
    position: 'absolute',
    alignSelf: 'center',
    aspectRatio: 1.586,
  },
  cardShadow: {
    flex: 1,
    borderRadius: 22,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 18 },
    shadowRadius: 30,
    elevation: 12,
  },
  cardImage: {
    width: '100%',
    height: '100%',
    borderRadius: 22,
  },

  // Tagline
  taglineWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 32,
  },
  taglineTitle: {
    fontSize: 50,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  taglineSub: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.6)',
    textAlign: 'center',
    lineHeight: 19,
  },

  // Actions
  actions: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    gap: 12,
  },
  primaryButton: {
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0C0B1E',
  },
  secondaryButton: {
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  demoLink: {
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.55)',
    paddingVertical: 4,
  },
});