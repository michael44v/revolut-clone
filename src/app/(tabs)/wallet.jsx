import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import CardsScreen from './cards';
import PaymentsScreen from './payments';
import TravelScreen from '../travel';

const SEGMENTS = [
  { key: 'cards', label: 'Cards' },
  { key: 'payments', label: 'Payments' },
  { key: 'travel', label: 'Travel' },
];

export default function WalletScreen() {
  const { colors } = useTheme();
  const [segment, setSegment] = useState('cards');

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Wallet</Text>
      </View>

      <View style={[styles.segmentRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {SEGMENTS.map((item) => (
          <TouchableOpacity
            key={item.key}
            style={[styles.segment, segment === item.key && { backgroundColor: colors.primaryLight }]}
            onPress={() => setSegment(item.key)}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.segmentText,
                { color: segment === item.key ? colors.primary : colors.textSecondary },
              ]}
            >
              {item.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.content}>
        {segment === 'cards' && <CardsScreen embedded />}
        {segment === 'payments' && <PaymentsScreen embedded />}
        {segment === 'travel' && <TravelScreen embedded />}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 },
  title: { fontSize: 24, fontWeight: '700', letterSpacing: -0.4 },
  segmentRow: {
    flexDirection: 'row',
    marginHorizontal: 20,
    marginBottom: 12,
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 10,
  },
  segmentText: { fontSize: 13, fontWeight: '600' },
  content: { flex: 1 },
});
