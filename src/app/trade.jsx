import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TrendingUp, TrendingDown } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../context/ThemeContext';
import { tradingService } from '../services/tradingService';
import { walletService } from '../services/walletService';
import PriceChart from '../components/PriceChart';
import TopBar from '../components/TopBar';

function formatPrice(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return '—';
  const digits = number >= 1 ? 2 : 4;
  return `$${number.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export default function TradeScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const [markets, setMarkets] = useState([]);
  const [positions, setPositions] = useState([]);
  const [selected, setSelected] = useState(null);
  const [side, setSide] = useState('buy');
  const [orderType, setOrderType] = useState('market');
  const [leverage, setLeverage] = useState('1');
  const [quantity, setQuantity] = useState('');
  const [stopLoss, setStopLoss] = useState('');
  const [takeProfit, setTakeProfit] = useState('');
  const [loading, setLoading] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [chart, setChart] = useState(null);
  const [editingUid, setEditingUid] = useState(null);
  const [editSl, setEditSl] = useState('');
  const [editTp, setEditTp] = useState('');
  const [savingEdit, setSavingEdit] = useState('');
  const [usdBalance, setUsdBalance] = useState(0);
  const [totalBalance, setTotalBalance] = useState(0);
  const [search, setSearch] = useState('');

  async function load() {
    const [m, p, w] = await Promise.all([
      tradingService.getMarkets(),
      tradingService.getPositions('open'),
      walletService.getWallets(),
    ]);
    if (m.success) {
      setMarkets(m.data.markets || []);
      if (!selected && (m.data.markets || []).length) setSelected(m.data.markets[0]);
    }
    if (p.success) setPositions(p.data.positions || []);
    if (w.success) {
      const wallets = w.data.wallets || [];
      const usd = wallets.find((wallet) => wallet.currency === 'USD');
      setUsdBalance(Number(usd?.balance || 0));
      // The API converts every wallet into USD; adding raw balances would treat
      // GBP/EUR/CAD as dollars and misstate the margin that is really available.
      const usdEquivalent = Number(w.data.totalUsdEquivalent);
      setTotalBalance(
        Number.isFinite(usdEquivalent) && usdEquivalent > 0
          ? usdEquivalent
          : wallets.reduce((sum, wallet) => sum + Number(wallet.balance || 0), 0)
      );
    }
    setLoading(false);
  }

  const orderPrice = Number(selected?.last_price || 0);
  const orderLeverage = Number(leverage) || 1;
  const requiredMargin = Number(quantity) > 0 && orderPrice > 0
    ? (Number(quantity) * orderPrice) / orderLeverage
    : 0;

  useEffect(() => {
    let isMounted = true;
    async function run() { if (isMounted) await load(); }
    run();
    return () => { isMounted = false; };
  }, []);

  useEffect(() => {
    if (!selected?.symbol) return undefined;
    const symbol = selected.symbol;
    let active = true;

    async function tick() {
      const res = await tradingService.getChart(symbol);
      if (!active) return;
      if (res?.success && res.data) {
        setChart(res.data);
        setMarkets((prev) =>
          prev.map((market) =>
            market.symbol === symbol ? { ...market, last_price: res.data.price } : market
          )
        );
        setSelected((prev) =>
          prev && prev.symbol === symbol ? { ...prev, last_price: res.data.price } : prev
        );
      }
    }

    tick();
    const interval = setInterval(tick, 5000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [selected?.symbol]);

  async function placeOrder() {
    if (!selected) return;
    const qty = Number(quantity);
    if (!qty || qty <= 0) {
      Alert.alert('Invalid quantity');
      return;
    }
    if (requiredMargin > totalBalance + 0.005) {
      Alert.alert(
        'Not enough margin',
        `This order needs about $${requiredMargin.toFixed(2)} margin but only $${totalBalance.toFixed(2)} is available. Lower the quantity or leverage.`
      );
      return;
    }
    setPlacing(true);
    const res = await tradingService.placeOrder({
      symbol: selected.symbol,
      side,
      orderType,
      leverage: Number(leverage) || 1,
      quantity: qty,
      stopLoss: stopLoss ? Number(stopLoss) : undefined,
      takeProfit: takeProfit ? Number(takeProfit) : undefined,
      price: selected.last_price ? Number(selected.last_price) : undefined,
    });
    setPlacing(false);
    if (res?.success) {
      Alert.alert('Order placed', res.message);
      setQuantity('');
      load();
    } else {
      Alert.alert('Order failed', res?.message || 'Unknown error');
    }
  }

  async function closePos(p) {
    const res = await tradingService.closePosition(p.position_uid, p.current_price);
    if (res?.success) {
      const pnl = res.data?.pnlUsd ?? Number(res.data?.pnlMinor || 0) / 100;
      Alert.alert('Closed', `PnL: $${Number(pnl).toFixed(2)}`);
      load();
    } else {
      Alert.alert('Close failed', res?.message);
    }
  }

  function startEditPosition(p) {
    setEditingUid(p.position_uid);
    setEditSl(p.stop_loss != null ? String(p.stop_loss) : '');
    setEditTp(p.take_profit != null ? String(p.take_profit) : '');
  }

  async function savePositionEdit(p) {
    const stopLoss = editSl.trim() === '' ? null : Number(editSl);
    const takeProfit = editTp.trim() === '' ? null : Number(editTp);
    if (stopLoss != null && (!Number.isFinite(stopLoss) || stopLoss <= 0)) {
      Alert.alert('Invalid stop loss', 'Enter a price greater than zero, or leave it empty.');
      return;
    }
    if (takeProfit != null && (!Number.isFinite(takeProfit) || takeProfit <= 0)) {
      Alert.alert('Invalid take profit', 'Enter a price greater than zero, or leave it empty.');
      return;
    }
    setSavingEdit(p.position_uid);
    const res = await tradingService.updatePosition(p.position_uid, stopLoss, takeProfit);
    setSavingEdit('');
    if (res?.success) {
      setEditingUid(null);
      load();
    } else {
      Alert.alert('Update failed', res?.message || 'Could not update stop loss / take profit.');
    }
  }

  const marketTerm = search.trim().toLowerCase();
  const visibleMarkets = marketTerm
    ? markets.filter((m) => `${m.symbol || ''} ${m.name || ''}`.toLowerCase().includes(marketTerm))
    : markets;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <TopBar
        title="Trade"
        showBack
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search markets"
        actionIcon={TrendingUp}
        actionLabel="Trade history"
        onActionPress={() => router.push('/history')}
      />
      <ScrollView contentContainerStyle={styles.content}>
        {/* Market selector */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.marketRow}>
          {visibleMarkets.map((m) => (
            <TouchableOpacity
              key={m.market_uid}
              onPress={() => setSelected(m)}
              style={[styles.marketChip, { backgroundColor: selected?.market_uid === m.market_uid ? colors.primary : colors.card, borderColor: colors.border }]}
            >
              <Text style={{ color: selected?.market_uid === m.market_uid ? '#fff' : colors.text, fontWeight: '600' }}>{m.symbol}</Text>
              <Text style={{ color: selected?.market_uid === m.market_uid ? '#fff' : colors.textSecondary, fontSize: 11 }}>{m.last_price || '—'}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {selected && (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>{selected.name} ({selected.symbol})</Text>
            <Text style={{ color: colors.textSecondary, marginBottom: 12 }}>Type: {selected.asset_type} · Max lev: {selected.leverage_cap}x</Text>

            {(() => {
              const activeChart = chart?.symbol === selected.symbol ? chart : null;
              const livePrice = activeChart?.price ?? selected.last_price;
              const change = Number(activeChart?.changePct ?? 0);
              const up = change >= 0;
              return (
                <View style={[styles.chartCard, { backgroundColor: colors.cardSecondary, borderColor: colors.border }]}>
                  <View style={styles.chartTop}>
                    <View style={{ gap: 2 }}>
                      <Text style={[styles.chartPrice, { color: colors.text }]}>{formatPrice(livePrice)}</Text>
                      <Text style={{ color: up ? colors.success : colors.danger, fontSize: 12, fontWeight: '700' }}>
                        {up ? '+' : ''}{change.toFixed(2)}% · past hour
                      </Text>
                    </View>
                    <View style={[styles.liveBadge, { backgroundColor: colors.successLight }]}>
                      <View style={[styles.liveDot, { backgroundColor: colors.success }]} />
                      <Text style={[styles.liveText, { color: colors.success }]}>LIVE</Text>
                    </View>
                  </View>

                  {activeChart ? (
                    <PriceChart
                      points={activeChart.points || []}
                      color={up ? colors.success : colors.danger}
                      gridColor={colors.border}
                      height={160}
                    />
                  ) : (
                    <View style={styles.chartLoading}>
                      <ActivityIndicator color={colors.primary} />
                      <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Loading live chart…</Text>
                    </View>
                  )}

                  <View style={styles.chartStats}>
                    <Text style={[styles.chartStat, { color: colors.textSecondary }]}>H {formatPrice(activeChart?.high ?? livePrice)}</Text>
                    <Text style={[styles.chartStat, { color: colors.textSecondary }]}>L {formatPrice(activeChart?.low ?? livePrice)}</Text>
                    <Text style={[styles.chartStat, { color: colors.textMuted }]}>
                      {activeChart?.updatedAt
                        ? `Updated ${new Date(activeChart.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
                        : 'Connecting…'}
                    </Text>
                  </View>
                </View>
              );
            })()}

            <View style={styles.row}>
              <TouchableOpacity onPress={() => setSide('buy')} style={[styles.sideBtn, { backgroundColor: side === 'buy' ? colors.success : colors.chip }]}>
                <Text style={{ color: side === 'buy' ? '#fff' : colors.text, fontWeight: '600' }}>Buy (Long)</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setSide('sell')} style={[styles.sideBtn, { backgroundColor: side === 'sell' ? colors.danger : colors.chip }]}>
                <Text style={{ color: side === 'sell' ? '#fff' : colors.text, fontWeight: '600' }}>Sell (Short)</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.row}>
              {['market', 'limit', 'stop'].map((t) => (
                <TouchableOpacity key={t} onPress={() => setOrderType(t)} style={[styles.typePill, { backgroundColor: orderType === t ? colors.primary : colors.chip }]}>
                  <Text style={{ color: orderType === t ? '#fff' : colors.text, fontWeight: '600', fontSize: 12 }}>{t}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[styles.label, { color: colors.textSecondary }]}>Leverage</Text>
            <TextInput style={[styles.input, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border }]} value={leverage} onChangeText={setLeverage} keyboardType="numeric" />

            <Text style={[styles.label, { color: colors.textSecondary }]}>Quantity</Text>
            <TextInput style={[styles.input, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border }]} value={quantity} onChangeText={setQuantity} keyboardType="numeric" placeholder="0.00" placeholderTextColor={colors.textMuted} />
            <Text style={[styles.hint, { color: colors.textSecondary }]}>
              USD margin: ${usdBalance.toFixed(2)} · all wallets ≈ ${totalBalance.toFixed(2)}
              {requiredMargin > 0 ? ` · this order needs $${requiredMargin.toFixed(2)}` : ''}
              {requiredMargin > usdBalance + 0.005 && requiredMargin <= totalBalance + 0.005
                ? ' · we will convert from your other wallets'
                : ''}
            </Text>

            <Text style={[styles.label, { color: colors.textSecondary }]}>Stop Loss (optional)</Text>
            <TextInput style={[styles.input, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border }]} value={stopLoss} onChangeText={setStopLoss} keyboardType="numeric" />

            <Text style={[styles.label, { color: colors.textSecondary }]}>Take Profit (optional)</Text>
            <TextInput style={[styles.input, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border }]} value={takeProfit} onChangeText={setTakeProfit} keyboardType="numeric" />

            <TouchableOpacity onPress={placeOrder} disabled={placing} style={[styles.submit, { backgroundColor: colors.primary }]}>
              {placing ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>{side === 'buy' ? 'Buy' : 'Sell'} {selected.symbol}</Text>}
            </TouchableOpacity>
          </View>
        )}

        <Text style={[styles.sectionTitle, { color: colors.text }]}>Open Positions</Text>
        {loading && <ActivityIndicator />}
        {positions.map((p) => (
          <View key={p.position_uid} style={[styles.posCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.posHeader}>
              <Text style={[styles.posSymbol, { color: colors.text }]}>{p.symbol} · {p.side.toUpperCase()} · {p.leverage}x</Text>
              <Text style={[styles.posPnl, { color: (p.unrealized_pnl_usd || 0) >= 0 ? colors.success : colors.danger }]}>
                {Number(p.unrealized_pnl_usd || 0).toFixed(4)} USD
              </Text>
            </View>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Size: {p.size} · Entry: {p.entry_price} · Liq: {p.liquidation_price}</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              Margin: {p.margin_currency === 'BTC' ? `${p.margin_minor} sat` : `$${(Number(p.margin_minor) / 100).toFixed(2)}`}
              {'  ·  '}SL: {p.stop_loss ?? '—'}  ·  TP: {p.take_profit ?? '—'}
            </Text>

            {editingUid === p.position_uid ? (
              <View style={{ gap: 6, marginTop: 4 }}>
                <Text style={[styles.label, { color: colors.textSecondary, marginTop: 0 }]}>Stop loss</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border, marginTop: 0 }]}
                  value={editSl}
                  onChangeText={setEditSl}
                  keyboardType="decimal-pad"
                  placeholder="No stop loss"
                  placeholderTextColor={colors.textMuted}
                />
                <Text style={[styles.label, { color: colors.textSecondary, marginTop: 4 }]}>Take profit</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border, marginTop: 0 }]}
                  value={editTp}
                  onChangeText={setEditTp}
                  keyboardType="decimal-pad"
                  placeholder="No take profit"
                  placeholderTextColor={colors.textMuted}
                />
                <View style={styles.row}>
                  <TouchableOpacity
                    onPress={() => savePositionEdit(p)}
                    disabled={savingEdit === p.position_uid}
                    style={[styles.smallBtn, { backgroundColor: colors.primary }]}
                  >
                    <Text style={styles.smallBtnText}>
                      {savingEdit === p.position_uid ? 'Saving…' : 'Save changes'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setEditingUid(null)}
                    style={[styles.smallBtn, { backgroundColor: colors.cardSecondary }]}
                  >
                    <Text style={[styles.smallBtnText, { color: colors.text }]}>Cancel</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={styles.row}>
                <TouchableOpacity onPress={() => startEditPosition(p)} style={[styles.smallBtn, { backgroundColor: colors.primary }]}>
                  <Text style={styles.smallBtnText}>Edit SL / TP</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => closePos(p)} style={[styles.smallBtn, { backgroundColor: colors.danger }]}>
                  <Text style={styles.smallBtnText}>Close</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        ))}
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
  marketRow: { flexDirection: 'row', marginBottom: 8 },
  marketChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, borderWidth: 1, marginRight: 8, alignItems: 'center' },
  card: { padding: 16, borderRadius: 18, borderWidth: 1, gap: 8 },
  chartCard: { borderRadius: 14, borderWidth: 1, padding: 12, marginBottom: 10 },
  chartTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 },
  chartPrice: { fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  liveBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10 },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
  liveText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  chartLoading: { height: 160, alignItems: 'center', justifyContent: 'center', gap: 8 },
  chartStats: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  chartStat: { fontSize: 10, fontWeight: '600' },
  cardTitle: { fontSize: 16, fontWeight: '700', marginBottom: 4 },
  row: { flexDirection: 'row', gap: 8, marginVertical: 4, flexWrap: 'wrap' },
  sideBtn: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: 'center' },
  typePill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  label: { fontSize: 12, fontWeight: '600', marginTop: 8 },
  hint: { fontSize: 11, marginTop: 4 },
  input: { height: 44, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 14, marginTop: 4 },
  submit: { height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  submitText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  sectionTitle: { fontSize: 17, fontWeight: '700', marginTop: 8 },
  posCard: { padding: 14, borderRadius: 16, borderWidth: 1, gap: 6 },
  posHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  posSymbol: { fontSize: 14, fontWeight: '700' },
  posPnl: { fontSize: 14, fontWeight: '700' },
  smallBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, marginTop: 6 },
  smallBtnText: { color: '#fff', fontWeight: '600', fontSize: 12 },
});
