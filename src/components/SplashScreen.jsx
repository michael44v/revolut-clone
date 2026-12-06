import React, { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';

/**
 * Branded launch screen: the wordmark on a dark background.
 *
 * It sits on top of the app until the session has been restored (`ready`),
 * then fades away to reveal whichever screen the router lands on.
 */
export default function SplashScreen({ ready = false, onFinish }) {
  const [overlayOpacity] = useState(() => new Animated.Value(1));
  const [wordOpacity] = useState(() => new Animated.Value(0));
  const [wordScale] = useState(() => new Animated.Value(0.94));

  // Fade the wordmark in on mount
  useEffect(() => {
    Animated.parallel([
      Animated.timing(wordOpacity, {
        toValue: 1,
        duration: 600,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(wordScale, {
        toValue: 1,
        duration: 700,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [wordOpacity, wordScale]);

  useEffect(() => {
    if (!ready) return undefined;

    let cancelled = false;
    // Hold the wordmark briefly so the launch does not flicker, then fade out.
    const timer = setTimeout(() => {
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: 320,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished && !cancelled) onFinish?.();
      });
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [ready, overlayOpacity, onFinish]);

  return (
    <Animated.View
      style={[styles.container, { opacity: overlayOpacity }]}
      pointerEvents="none"
    >
      <Animated.Text
        style={[
          styles.wordmark,
          { opacity: wordOpacity, transform: [{ scale: wordScale }] },
        ]}
      >
       Revolut
      </Animated.Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#0C0B1E', // dark background, matches the app theme
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
    elevation: 999,
  },
  wordmark: {
    color: '#FFFFFF',
    fontSize: 52,
    fontWeight: '800',
    letterSpacing: -1.5,
    textAlign: 'center',
  },
});