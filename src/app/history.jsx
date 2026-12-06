import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../context/ThemeContext';
import { tradingService } from '../services/tradingService';
import { apiRequest } from '../services/api';

export default function HistoryScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const [trades, setTrades] = useState([]);
  const [statements, setStatements] = useState([]);
  const [asset, setAsset] = useState('');
  const [loading, setLoading] = useState(false);
  const [currency, setCurrency] = useState('USD');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [format, setFormat] = useState('pdf');

  async function loadTrades() {
    const res = await tradingService.getHistory({ asset: asset || undefined, limit: 50 });
    if (res.success) setTrades(res.data.trades || []);
    // statements
    const sRes = await apiRequest('/statements/list');
    if (sRes?.success && Array.isArray(sRes.data?.statements)) setStatements(sRes.data.statements);
    setLoading(false);
  }

  useEffect(() => {
    let isMounted = true;
    async function run() { if (isMounted) await loadTrades(); }
    run();
    return () => { isMounted = false; };
  }, []);

  async function genStatement() {
    const res = await apiRequest('/statements/generate', { method: 'POST', body: { currency, from, to, format } });
    if (res?.success) {
      Alert.alert('Statement ready', res.data?.fileUrl || res.message);
      loadTrades();
    } else {
      Alert.alert('Failed', res?.message);
    }
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} hitSlop={10} accessibilityLabel="Back">
          <ChevronLeft size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>History & Statements</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Trade History</Text>
          <View style={styles.filterRow}>
            <TextInput style={[styles.input, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border }]} placeholder="Asset (BTC)" value={asset} onChangeText={setAsset} placeholderTextColor={colors.textMuted} />
            <TouchableOpacity onPress={loadTrades} style={[styles.btn, { backgroundColor: colors.primary }]}>
              <Text style={styles.btnText}>Filter</Text>
            </TouchableOpacity>
          </View>
          {loading && <ActivityIndicator />}
          {trades.map((t, i) => (
            <View key={i} style={styles.tradeRow}>
              <Text style={{ color: colors.text, fontWeight: '600' }}>{t.symbol} · {t.side} · {t.event_type}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Qty {t.quantity} @ {t.price} · PnL {t.pnl_minor}</Text>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>{t.created_at}</Text>
            </View>
          ))}
          {trades.length === 0 && !loading && <Text style={{ color: colors.textSecondary }}>No trades yet.</Text>}
        </View>

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Bank Statement</Text>
          <View style={styles.filterRow}>
            <TextInput style={[styles.input, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border }]} placeholder="From YYYY-MM-DD" value={from} onChangeText={setFrom} placeholderTextColor={colors.textMuted} />
            <TextInput style={[styles.input, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border }]} placeholder="To YYYY-MM-DD" value={to} onChangeText={setTo} placeholderTextColor={colors.textMuted} />
          </View>
          <View style={styles.filterRow}>
            {['USD','GBP','EUR','CAD'].map((c) => (
              <TouchableOpacity key={c} onPress={() => setCurrency(c)} style={[styles.pill, { backgroundColor: currency === c ? colors.primary : colors.chip }]}>
                <Text style={{ color: currency === c ? '#fff' : colors.text, fontSize: 12, fontWeight: '600' }}>{c}</Text>
              </TouchableOpacity>
            ))}
            {['pdf','csv'].map((f) => (
              <TouchableOpacity key={f} onPress={() => setFormat(f)} style={[styles.pill, { backgroundColor: format === f ? colors.primary : colors.chip }]}>
                <Text style={{ color: format === f ? '#fff' : colors.text, fontSize: 12, fontWeight: '600' }}>{f.toUpperCase()}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity onPress={genStatement} style={[styles.btn, { backgroundColor: colors.primary, alignSelf: 'flex-start', marginTop: 8 }]}>
            <Text style={styles.btnText}>Generate Statement</Text>
          </TouchableOpacity>
          {statements.map((s, i) => (
            <View key={i} style={styles.tradeRow}>
              <Text style={{ color: colors.text, fontWeight: '600' }}>{s.currency} · {s.format.toUpperCase()} · {s.status}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{s.period_start} → {s.period_end}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 20, paddingVertical: 12 },
  backBtn: { marginLeft: -6, padding: 2 },
  title: { fontSize: 24, fontWeight: '700' },
  content: { paddingHorizontal: 20, paddingBottom: 32, gap: 12 },
  card: { padding: 16, borderRadius: 18, borderWidth: 1, gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  filterRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
  input: { flex: 1, minWidth: 120, height: 40, borderRadius: 10, borderWidth: 1, paddingHorizontal: 10, fontSize: 13 },
  btn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  pill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  tradeRow: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(0,0,0,0.05)' },
});
