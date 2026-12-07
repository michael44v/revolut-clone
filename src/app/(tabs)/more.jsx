import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { BarChart3, TrendingUp, Clock, Plane, MessageCircle, ChevronRight } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import TopBar from '../../components/TopBar';

const ITEMS = [
  { key: 'analytics', label: 'Analytics', description: 'Spending insights and portfolio breakdown', icon: BarChart3, path: '/analytics' },
  { key: 'trade', label: 'Trade', description: 'Markets, orders and open positions', icon: TrendingUp, path: '/trade' },
  { key: 'history', label: 'History & Statements', description: 'Trade history and bank statement exports', icon: Clock, path: '/history' },
  { key: 'travel', label: 'Travel & Lifestyle', description: 'Hotels, eSIMs, lounges, insurance and rewards', icon: Plane, path: '/travel' },
  { key: 'support', label: 'AI Support', description: 'Chat with our AI support agent or a human', icon: MessageCircle, path: '/support' },
];

export default function MoreScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  const visibleItems = ITEMS.filter(
    (item) =>
      !term || `${item.label} ${item.description}`.toLowerCase().includes(term)
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <TopBar
        title="More"
        showBack
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search features"
        actionIcon={BarChart3}
        actionLabel="Analytics"
        onActionPress={() => router.push('/analytics')}
      />

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>EXPLORE</Text>
        <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {visibleItems.map((item, index) => {
            const Icon = item.icon;
            return (
              <TouchableOpacity
                key={item.key}
                style={[styles.row, index < visibleItems.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border }]}
                onPress={() => router.push(item.path)}
                activeOpacity={0.7}
              >
                <View style={[styles.iconBox, { backgroundColor: colors.cardSecondary }]}>
                  <Icon size={18} color={colors.primary} />
                </View>
                <View style={styles.rowText}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>{item.label}</Text>
                  <Text style={[styles.rowDesc, { color: colors.textSecondary }]}>{item.description}</Text>
                </View>
                <ChevronRight size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 20, paddingVertical: 12 },
  title: { fontSize: 24, fontWeight: '700' },
  content: { paddingHorizontal: 20, paddingBottom: 32 },
  sectionHeading: { fontSize: 11, fontWeight: '600', letterSpacing: 0.6, marginBottom: 8, marginTop: 8 },
  group: { borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 14 },
  iconBox: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 14, fontWeight: '600' },
  rowDesc: { fontSize: 12 },
});
