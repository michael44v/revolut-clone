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
import { useAuth } from '../../context/AuthContext';

// ---- Background image cycle: update these to your real assets ----
const IMAGES = [
  require('../assets/images/Revolut.png'),
  require('../assets/images/photo.jpg'),
  require('../assets/images/images.jpg'),
];

const FADE_MS = 1100;    // fade in / fade out duration
const DARK_GAP_MS = 600; // pause on the dark background between images
const HOLD_MS = 3400;    // how long each image stays fully visible

// Floating background bubbles (unchanged)
const BUBBLES = [
  { size: 260, x: 0.15, y: 0.08, dx: 28, dy: 36, duration: 16000, delay: 0 },
  { size: 340, x: 0.75, y: 0.22, dx: -32, dy: 40, duration: 19000, delay: 800 },
  { size: 180, x: 0.45, y: 0.04, dx: 22, dy: 30, duration: 15000, delay: 400 },
  { size: 280, x: 0.1, y: 0.4, dx: 26, dy: -34, duration: 18000, delay: 1200 },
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
        backgroundColor: 'rgba(0, 0, 0, 0.05)',
        borderWidth: 0,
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

  // One opacity + one zoom value per image
  const opacityAnims = useRef(IMAGES.map(() => new Animated.Value(0))).current;
  const scaleAnims = useRef(IMAGES.map(() => new Animated.Value(1))).current;
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const timers = [];

    opacityAnims.forEach((a) => a.setValue(0));
    scaleAnims.forEach((a) => a.setValue(1));

    // Initial image fades in over the dark background
    Animated.timing(opacityAnims[0], {
      toValue: 1,
      duration: FADE_MS,
      useNativeDriver: true,
    }).start();

    let index = 0;
    const advance = () => {
      if (cancelled) return;
      const next = (index + 1) % IMAGES.length;
      setActiveIndex(next);

      // Slow zoom while the next image is on screen
      scaleAnims[next].setValue(1);
      const zoom = Animated.timing(scaleAnims[next], {
        toValue: 1.07,
        duration: FADE_MS + HOLD_MS + FADE_MS,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      });

      Animated.parallel([
        // Current image fades out → dark background
        Animated.timing(opacityAnims[index], {
          toValue: 0,
          duration: FADE_MS,
          useNativeDriver: true,
        }),
        // Dark gap, then next image fades in, then zoom runs
        Animated.sequence([
          Animated.delay(FADE_MS + DARK_GAP_MS),
          Animated.timing(opacityAnims[next], {
            toValue: 1,
            duration: FADE_MS,
            useNativeDriver: true,
          }),
          zoom,
        ]),
      ]).start(() => {
        if (cancelled) return;
        index = next;
        timers.push(setTimeout(advance, HOLD_MS));
      });
    };

    timers.push(setTimeout(advance, HOLD_MS));
    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [opacityAnims, scaleAnims]);

  const handleDemoLogin = async () => {
    const res = await loginAsDemo();
    if (res.success) {
      router.replace('/(tabs)');
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

     {/* ---- Cycling background images ---- */}
<View style={StyleSheet.absoluteFill}>
  {IMAGES.map((src, i) => (
    <Animated.View
      key={i}
      style={[StyleSheet.absoluteFill, { opacity: opacityAnims[i] }]}
    >
      <Animated.Image
        source={src}
        style={{
          width: width,
          height: height,          // explicit full-screen size
          transform: [{ scale: scaleAnims[i] }],
        }}
        resizeMode="cover"
        resizeMethod="resize"
      />
    </Animated.View>
  ))}
</View>

      {/* Gradient overlay so text/buttons stay readable over any image */}
      <LinearGradient
        colors={[
          'rgba(12, 11, 30, 0.92)',
          'rgba(12, 11, 30, 0.35)',
          'rgba(12, 11, 30, 0.2)',
          'rgba(12, 11, 30, 0.95)',
        ]}
        locations={[0, 0.28, 0.62, 1]}
        style={StyleSheet.absoluteFill}
      />

      {/* Floating bubbles */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {BUBBLES.map((b, i) => (
          <Bubble key={i} {...b} screenW={width} screenH={height} />
        ))}
      </View>

      {/* ---- Top: brand ---- */}
      <View style={[styles.header, { paddingTop: insets.top + 86 }]}>
        <Text style={styles.title}>Revolut</Text>
       
      </View>

     
      {/* ---- Bottom actions ---- */}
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

  // Top brand
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 32,
  },
  title: {
    fontSize: 50,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.6)',
    textAlign: 'center',
    lineHeight: 19,
  },

  // Image cycle dots
  dots: {
    position: 'absolute',
    bottom: 232,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
  },
  dotActive: {
    backgroundColor: '#FFFFFF',
    width: 20,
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