import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TrendingUp, TrendingDown, Activity, Wallet } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../context/ThemeContext';
import { tradingService } from '../services/tradingService';
import { investService } from '../services/investService';
import PriceChart from '../components/PriceChart';
import TopBar from '../components/TopBar';

const LEVERAGE_OPTIONS = [1, 2, 5, 10];
const ORDER_TYPES = [
  { id: 'market', label: 'Market' },
  { id: 'limit', label: 'Limit' },
  { id: 'stop', label: 'Stop' },
];

function priceLabel(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return '—';
  if (number >= 1000) {
    return number.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return number.toFixed(number >= 1 ? 2 : 4);
}

function money(value) {
  return (Number(value) || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function TradeScreen() {
  const { colors } = useTheme();
  const router = useRouter();

  const [markets, setMarkets] = useState([]);
  const [positions, setPositions] = useState([]);
  const [account, setAccount] = useState(null);
  const [selectedSymbol, setSelectedSymbol] = useState(null);
  const [side, setSide] = useState('buy');
  const [orderType, setOrderType] = useState('market');
  const [leverage, setLeverage] = useState(1);
  const [quantity, setQuantity] = useState('');
  const [stopLoss, setStopLoss] = useState('');
  const [takeProfit, setTakeProfit] = useState('');
  const [chart, setChart] = useState(null);
  const [loading, setLoading] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [editingUid, setEditingUid] = useState(null);
  const [editSl, setEditSl] = useState('');
  const [editTp, setEditTp] = useState('');
  const [savingEdit, setSavingEdit] = useState('');
  const [search, setSearch] = useState('');

  const selected = useMemo(
    () => markets.find((m) => m.symbol === selectedSymbol) || markets[0] || null,
    [markets, selectedSymbol]
  );

  const loadPositions = useCallback(async () => {
    const res = await tradingService.getPositions('open');
    if (res?.success) setPositions(res.data?.positions || []);
  }, []);

  const loadAccount = useCallback(async () => {
    const res = await investService.getAccount();
    if (res?.data?.account) setAccount(res.data.account);
  }, []);

  const loadMarkets = useCallback(async () => {
    const res = await tradingService.getMarkets();
    if (res?.success) {
      const list = res.data?.markets || [];
      setMarkets(list);
      setSelectedSymbol((prev) => prev || list[0]?.symbol || null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      if (!isMounted) return;
      await Promise.all([loadMarkets(), loadPositions(), loadAccount()]);
    })();

    const positionsTimer = setInterval(() => {
      if (isMounted) loadPositions();
    }, 4000);
    const accountTimer = setInterval(() => {
      if (isMounted) loadAccount();
    }, 6000);

    return () => {
      isMounted = false;
      clearInterval(positionsTimer);
      clearInterval(accountTimer);
    };
  }, [loadMarkets, loadPositions, loadAccount]);

  const chartSymbol = selected?.symbol;

  useEffect(() => {
    if (!chartSymbol) return undefined;
    let active = true;

    async function tick() {
      const res = await tradingService.getChart(chartSymbol);
      if (!active || !res?.success || !res.data) return;
      const data = res.data;
      setChart(data);
      setMarkets((prev) =>
        prev.map((market) =>
          market.symbol === chartSymbol ? { ...market, last_price: data.price } : market
        )
      );
    }

    tick();
    const interval = setInterval(tick, 5000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [chartSymbol]);

  const activeChart = chart?.symbol === chartSymbol ? chart : null;
  const livePrice = Number(activeChart?.price ?? selected?.last_price ?? 0);
  const changePct = Number(activeChart?.changePct ?? 0);
  const changeUp = changePct >= 0;

  const qty = Number(quantity) || 0;
  const marginRequired = qty > 0 && livePrice > 0 ? (qty * livePrice) / (leverage || 1) : 0;
  const notional = qty * livePrice;
  const investingBalance = Number(account?.balance) || 0;
  const shortOfFunds = marginRequired > investingBalance + 0.005;

  const openPnl = positions.reduce(
    (sum, p) => sum + (Number(p.unrealized_pnl_usd) || 0),
    0
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadMarkets(), loadPositions(), loadAccount()]);
    setRefreshing(false);
  };

  async function placeOrder() {
    if (!selected) return;
    if (!qty || qty <= 0) {
      Alert.alert('Enter a quantity', 'The order size must be greater than zero.');
      return;
    }
    if (shortOfFunds) {
      Alert.alert(
        'Not enough investing balance',
        `This order needs about $${money(marginRequired)} margin but only $${money(
          investingBalance
        )} is in your investing account. Move funds in from the Invest tab first.`
      );
      return;
    }

    setPlacing(true);
    const res = await tradingService.placeOrder({
      symbol: selected.symbol,
      side,
      orderType,
      leverage: leverage || 1,
      quantity: qty,
      stopLoss: stopLoss ? Number(stopLoss) : undefined,
      takeProfit: takeProfit ? Number(takeProfit) : undefined,
      price: livePrice || undefined,
    });
    setPlacing(false);

    if (res?.success) {
      setQuantity('');
      setStopLoss('');
      setTakeProfit('');
      await Promise.all([loadPositions(), loadAccount()]);
      Alert.alert('Order placed', `${side === 'buy' ? 'Long' : 'Short'} ${selected.symbol} filled.`);
    } else {
      Alert.alert('Order failed', res?.message || 'Unknown error');
    }
  }

  async function closePosition(position) {
    const res = await tradingService.closePosition(position.position_uid, position.current_price);
    if (res?.success) {
      const pnl = res.data?.pnlUsd ?? Number(res.data?.pnlMinor || 0) / 100;
      await Promise.all([loadPositions(), loadAccount()]);
      Alert.alert('Position closed', `Realised P&L: $${money(pnl)}`);
    } else {
      Alert.alert('Close failed', res?.message || 'Please try again.');
    }
  }

  function startEdit(position) {
    setEditingUid(position.position_uid);
    setEditSl(position.stop_loss != null ? String(position.stop_loss) : '');
    setEditTp(position.take_profit != null ? String(position.take_profit) : '');
  }

  async function saveEdit(position) {
    const sl = editSl.trim() === '' ? null : Number(editSl);
    const tp = editTp.trim() === '' ? null : Number(editTp);
    if (sl != null && (!Number.isFinite(sl) || sl <= 0)) {
      Alert.alert('Invalid stop loss', 'Enter a price greater than zero, or leave it empty.');
      return;
    }
    if (tp != null && (!Number.isFinite(tp) || tp <= 0)) {
      Alert.alert('Invalid take profit', 'Enter a price greater than zero, or leave it empty.');
      return;
    }

    setSavingEdit(position.position_uid);
    const res = await tradingService.updatePosition(position.position_uid, sl, tp);
    setSavingEdit('');
    if (res?.success) {
      setEditingUid(null);
      await loadPositions();
    } else {
      Alert.alert('Update failed', res?.message || 'Could not update the position.');
    }
  }

  const term = search.trim().toLowerCase();
  const visibleMarkets = term
    ? markets.filter((m) => `${m.symbol} ${m.name}`.toLowerCase().includes(term))
    : markets;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <TopBar
        title="Trade"
        showBack
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search markets"
        actionIcon={Activity}
        actionLabel="Trade history"
        onActionPress={() => router.push('/history')}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      >
        {/* Account strip */}
        <View style={[styles.strip, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.stripItem}>
            <Text style={[styles.stripLabel, { color: colors.textSecondary }]}>Investing cash</Text>
            <Text style={[styles.stripValue, { color: colors.text }]}>${money(investingBalance)}</Text>
          </View>
          <View style={styles.stripDivider} />
          <View style={styles.stripItem}>
            <Text style={[styles.stripLabel, { color: colors.textSecondary }]}>Equity</Text>
            <Text style={[styles.stripValue, { color: colors.text }]}>
              ${money(account?.equity)}
            </Text>
          </View>
          <View style={styles.stripDivider} />
          <View style={styles.stripItem}>
            <Text style={[styles.stripLabel, { color: colors.textSecondary }]}>Open P&L</Text>
            <Text
              style={[
                styles.stripValue,
                { color: openPnl >= 0 ? colors.success : colors.danger },
              ]}
            >
              {openPnl >= 0 ? '+' : '-'}${money(Math.abs(openPnl))}
            </Text>
          </View>
          <View style={styles.stripDivider} />
          <View style={styles.stripItem}>
            <Text style={[styles.stripLabel, { color: colors.textSecondary }]}>ROI</Text>
            <Text
              style={[
                styles.stripValue,
                {
                  color:
                    (Number(account?.roiPercent) || 0) >= 0 ? colors.success : colors.danger,
                },
              ]}
            >
              {(Number(account?.roiPercent) || 0) >= 0 ? '+' : ''}
              {(Number(account?.roiPercent) || 0).toFixed(2)}%
            </Text>
          </View>
        </View>

        {/* Market selector */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.marketRow}
        >
          {visibleMarkets.map((market) => {
            const active = selected?.symbol === market.symbol;
            return (
              <TouchableOpacity
                key={market.market_uid || market.symbol}
                onPress={() => setSelectedSymbol(market.symbol)}
                activeOpacity={0.85}
                style={[
                  styles.marketChip,
                  {
                    backgroundColor: active ? colors.primary : colors.card,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.marketSymbol,
                    { color: active ? '#FFFFFF' : colors.text },
                  ]}
                >
                  {market.symbol}
                </Text>
                <Text
                  style={[
                    styles.marketPrice,
                    { color: active ? 'rgba(255,255,255,0.85)' : colors.textSecondary },
                  ]}
                >
                  ${priceLabel(market.last_price)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Chart */}
        <View style={[styles.panel, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.panelHeader}>
            <View style={{ gap: 3, flex: 1 }}>
              <Text style={[styles.panelTitle, { color: colors.text }]}>
                {selected?.name || 'Market'} {selected?.symbol ? `· ${selected.symbol}` : ''}
              </Text>
              <View style={styles.priceRow}>
                <Text style={[styles.price, { color: colors.text }]}>${priceLabel(livePrice)}</Text>
                <View
                  style={[
                    styles.changePill,
                    { backgroundColor: changeUp ? colors.successLight : colors.dangerLight },
                  ]}
                >
                  {changeUp ? (
                    <TrendingUp size={12} color={colors.success} />
                  ) : (
                    <TrendingDown size={12} color={colors.danger} />
                  )}
                  <Text
                    style={[
                      styles.changeText,
                      { color: changeUp ? colors.success : colors.danger },
                    ]}
                  >
                    {changeUp ? '+' : ''}
                    {changePct.toFixed(2)}%
                  </Text>
                </View>
              </View>
            </View>
            <View style={[styles.liveBadge, { backgroundColor: colors.successLight }]}>
              <View style={[styles.liveDot, { backgroundColor: colors.success }]} />
              <Text style={[styles.liveText, { color: colors.success }]}>LIVE</Text>
            </View>
          </View>

          {activeChart ? (
            <PriceChart
              points={activeChart.points || []}
              color={changeUp ? colors.success : colors.danger}
              gridColor={colors.border}
              height={190}
            />
          ) : (
            <View style={styles.chartLoading}>
              <ActivityIndicator color={colors.primary} />
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                Loading live chart…
              </Text>
            </View>
          )}

          <View style={styles.chartStats}>
            <Text style={[styles.chartStat, { color: colors.textSecondary }]}>
              H ${priceLabel(activeChart?.high ?? livePrice)}
            </Text>
            <Text style={[styles.chartStat, { color: colors.textSecondary }]}>
              L ${priceLabel(activeChart?.low ?? livePrice)}
            </Text>
            <Text style={[styles.chartStat, { color: colors.textMuted }]}>
              Max {selected?.leverage_cap || 1}x · {selected?.asset_type || 'market'}
            </Text>
          </View>
        </View>

        {/* Order ticket */}
        <View style={[styles.panel, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.panelHeading, { color: colors.text }]}>Order ticket</Text>

          <View style={styles.row}>
            <TouchableOpacity
              onPress={() => setSide('buy')}
              activeOpacity={0.85}
              style={[
                styles.sideBtn,
                { backgroundColor: side === 'buy' ? colors.success : colors.cardSecondary },
              ]}
            >
              <Text
                style={[
                  styles.sideText,
                  { color: side === 'buy' ? '#FFFFFF' : colors.textSecondary },
                ]}
              >
                Buy / Long
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setSide('sell')}
              activeOpacity={0.85}
              style={[
                styles.sideBtn,
                { backgroundColor: side === 'sell' ? colors.danger : colors.cardSecondary },
              ]}
            >
              <Text
                style={[
                  styles.sideText,
                  { color: side === 'sell' ? '#FFFFFF' : colors.textSecondary },
                ]}
              >
                Sell / Short
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.row}>
            {ORDER_TYPES.map((type) => (
              <TouchableOpacity
                key={type.id}
                onPress={() => setOrderType(type.id)}
                activeOpacity={0.85}
                style={[
                  styles.typePill,
                  { backgroundColor: orderType === type.id ? colors.primary : colors.cardSecondary },
                ]}
              >
                <Text
                  style={[
                    styles.typeText,
                    { color: orderType === type.id ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  {type.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[styles.label, { color: colors.textSecondary }]}>Leverage</Text>
          <View style={styles.row}>
            {LEVERAGE_OPTIONS.map((option) => (
              <TouchableOpacity
                key={option}
                onPress={() => setLeverage(option)}
                activeOpacity={0.85}
                style={[
                  styles.leveragePill,
                  { backgroundColor: leverage === option ? colors.primary : colors.cardSecondary },
                ]}
              >
                <Text
                  style={[
                    styles.typeText,
                    { color: leverage === option ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  {option}x
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[styles.label, { color: colors.textSecondary }]}>Quantity</Text>
          <TextInput
            style={[
              styles.input,
              { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border },
            ]}
            value={quantity}
            onChangeText={setQuantity}
            keyboardType="decimal-pad"
            placeholder="0.00"
            placeholderTextColor={colors.textMuted}
          />

          <View style={styles.summary}>
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>Notional</Text>
              <Text style={[styles.summaryValue, { color: colors.text }]}>${money(notional)}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>Margin required</Text>
              <Text
                style={[
                  styles.summaryValue,
                  { color: shortOfFunds ? colors.danger : colors.text },
                ]}
              >
                ${money(marginRequired)}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
                Investing cash
              </Text>
              <Text style={[styles.summaryValue, { color: colors.text }]}>
                ${money(investingBalance)}
              </Text>
            </View>
          </View>

          {shortOfFunds ? (
            <TouchableOpacity
              style={[styles.fundBtn, { backgroundColor: colors.primaryLight }]}
              onPress={() => router.push('/(tabs)/invest')}
              activeOpacity={0.85}
            >
              <Wallet size={14} color={colors.primary} />
              <Text style={[styles.fundText, { color: colors.primary }]}>
                Move funds into your investing account
              </Text>
            </TouchableOpacity>
          ) : null}

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.label, { color: colors.textSecondary, marginTop: 0 }]}>
                Stop loss
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.cardSecondary,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
                value={stopLoss}
                onChangeText={setStopLoss}
                keyboardType="decimal-pad"
                placeholder="Optional"
                placeholderTextColor={colors.textMuted}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.label, { color: colors.textSecondary, marginTop: 0 }]}>
                Take profit
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.cardSecondary,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
                value={takeProfit}
                onChangeText={setTakeProfit}
                keyboardType="decimal-pad"
                placeholder="Optional"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          </View>

          <TouchableOpacity
            onPress={placeOrder}
            disabled={placing}
            activeOpacity={0.85}
            style={[
              styles.submit,
              { backgroundColor: side === 'buy' ? colors.success : colors.danger },
            ]}
          >
            {placing ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.submitText}>
                {side === 'buy' ? 'Buy' : 'Sell'} {selected?.symbol || ''} · {leverage}x
              </Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Open positions */}
        <View style={styles.positionsHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Open positions</Text>
          <Text
            style={[
              styles.positionsPnl,
              { color: openPnl >= 0 ? colors.success : colors.danger },
            ]}
          >
            {openPnl >= 0 ? '+' : '-'}${money(Math.abs(openPnl))}
          </Text>
        </View>

        {loading ? <ActivityIndicator color={colors.primary} /> : null}

        {!loading && positions.length === 0 ? (
          <View style={[styles.emptyPositions, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Activity size={20} color={colors.textSecondary} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No open positions</Text>
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              Place your first order above and your live P&L will appear here.
            </Text>
          </View>
        ) : null}

        {positions.map((position) => {
          const pnl = Number(position.unrealized_pnl_usd) || 0;
          const pnlPct = Number(position.pnl_pct) || 0;
          const win = pnl >= 0;
          return (
            <View
              key={position.position_uid}
              style={[styles.positionCard, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <View style={styles.positionTop}>
                <View style={{ gap: 3 }}>
                  <Text style={[styles.positionSymbol, { color: colors.text }]}>
                    {position.symbol}
                  </Text>
                  <Text style={[styles.positionMeta, { color: colors.textSecondary }]}>
                    {(position.side || '').toUpperCase()} · {position.leverage}x ·{' '}
                    {Number(position.size)} @ ${priceLabel(position.entry_price)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <Text style={[styles.positionPnl, { color: win ? colors.success : colors.danger }]}>
                    {win ? '+' : '-'}${money(Math.abs(pnl))}
                  </Text>
                  <Text style={[styles.positionMeta, { color: win ? colors.success : colors.danger }]}>
                    {win ? '+' : ''}
                    {pnlPct.toFixed(2)}%
                  </Text>
                </View>
              </View>

              <View style={styles.positionStats}>
                <View style={styles.positionStat}>
                  <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Mark</Text>
                  <Text style={[styles.statValue, { color: colors.text }]}>
                    ${priceLabel(position.current_price)}
                  </Text>
                </View>
                <View style={styles.positionStat}>
                  <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Margin</Text>
                  <Text style={[styles.statValue, { color: colors.text }]}>
                    ${money(position.margin_usd ?? Number(position.margin_minor) / 100)}
                  </Text>
                </View>
                <View style={styles.positionStat}>
                  <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Liq.</Text>
                  <Text style={[styles.statValue, { color: colors.text }]}>
                    ${priceLabel(position.liquidation_price)}
                  </Text>
                </View>
                <View style={styles.positionStat}>
                  <Text style={[styles.statLabel, { color: colors.textSecondary }]}>SL / TP</Text>
                  <Text style={[styles.statValue, { color: colors.text }]}>
                    {position.stop_loss ? priceLabel(position.stop_loss) : '—'} /{' '}
                    {position.take_profit ? priceLabel(position.take_profit) : '—'}
                  </Text>
                </View>
              </View>

              {editingUid === position.position_uid ? (
                <View style={{ gap: 8, marginTop: 4 }}>
                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.cardSecondary,
                        color: colors.text,
                        borderColor: colors.border,
                        marginTop: 0,
                      },
                    ]}
                    value={editSl}
                    onChangeText={setEditSl}
                    keyboardType="decimal-pad"
                    placeholder="Stop loss price"
                    placeholderTextColor={colors.textMuted}
                  />
                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.cardSecondary,
                        color: colors.text,
                        borderColor: colors.border,
                        marginTop: 0,
                      },
                    ]}
                    value={editTp}
                    onChangeText={setEditTp}
                    keyboardType="decimal-pad"
                    placeholder="Take profit price"
                    placeholderTextColor={colors.textMuted}
                  />
                  <View style={styles.row}>
                    <TouchableOpacity
                      onPress={() => saveEdit(position)}
                      disabled={savingEdit === position.position_uid}
                      activeOpacity={0.85}
                      style={[styles.smallBtn, { backgroundColor: colors.primary }]}
                    >
                      <Text style={styles.smallBtnText}>
                        {savingEdit === position.position_uid ? 'Saving…' : 'Save changes'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => setEditingUid(null)}
                      activeOpacity={0.85}
                      style={[styles.smallBtn, { backgroundColor: colors.cardSecondary }]}
                    >
                      <Text style={[styles.smallBtnText, { color: colors.text }]}>Cancel</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <View style={styles.row}>
                  <TouchableOpacity
                    onPress={() => startEdit(position)}
                    activeOpacity={0.85}
                    style={[styles.smallBtn, { backgroundColor: colors.cardSecondary }]}
                  >
                    <Text style={[styles.smallBtnText, { color: colors.text }]}>Edit SL / TP</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => closePosition(position)}
                    activeOpacity={0.85}
                    style={[styles.smallBtn, { backgroundColor: colors.danger }]}
                  >
                    <Text style={styles.smallBtnText}>Close position</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 36, gap: 14 },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 8,
  },
  stripItem: { flex: 1, alignItems: 'center', gap: 3 },
  stripDivider: { width: 1, alignSelf: 'stretch', backgroundColor: 'rgba(148,163,184,0.3)' },
  stripLabel: { fontSize: 9.5, fontWeight: '600', letterSpacing: 0.4, lineHeight: 14 },
  stripValue: { fontSize: 13, fontWeight: '700', lineHeight: 18 },
  marketRow: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  marketChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    gap: 2,
  },
  marketSymbol: { fontSize: 12.5, fontWeight: '700', lineHeight: 18 },
  marketPrice: { fontSize: 10.5, fontWeight: '600', lineHeight: 15 },
  panel: { borderRadius: 20, borderWidth: 1, padding: 16, gap: 10 },
  panelHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  panelTitle: { fontSize: 15, fontWeight: '700', lineHeight: 21 },
  panelHeading: { fontSize: 15.5, fontWeight: '700', lineHeight: 21 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  price: { fontSize: 26, fontWeight: '800', letterSpacing: -0.8, lineHeight: 32 },
  changePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  changeText: { fontSize: 11, fontWeight: '700', lineHeight: 15 },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
  liveText: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.6, lineHeight: 13 },
  chartLoading: { height: 190, alignItems: 'center', justifyContent: 'center', gap: 8 },
  chartStats: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  chartStat: { fontSize: 10.5, fontWeight: '600', lineHeight: 15 },
  row: { flexDirection: 'row', gap: 8, marginTop: 2, flexWrap: 'wrap' },
  sideBtn: { flex: 1, paddingVertical: 12, borderRadius: 13, alignItems: 'center' },
  sideText: { fontSize: 13, fontWeight: '700', lineHeight: 18 },
  typePill: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: 'center' },
  typeText: { fontSize: 12, fontWeight: '700', lineHeight: 16 },
  leveragePill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
  },
  label: { fontSize: 11.5, fontWeight: '600', marginTop: 8, lineHeight: 16 },
  input: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
    marginTop: 4,
  },
  summary: {
    marginTop: 6,
    gap: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(148,163,184,0.25)',
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between' },
  summaryLabel: { fontSize: 12, lineHeight: 17 },
  summaryValue: { fontSize: 12.5, fontWeight: '700', lineHeight: 17 },
  fundBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    marginTop: 4,
  },
  fundText: { fontSize: 12, fontWeight: '700', lineHeight: 16 },
  submit: {
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  submitText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', lineHeight: 20 },
  positionsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  sectionTitle: { fontSize: 16.5, fontWeight: '700', lineHeight: 22 },
  positionsPnl: { fontSize: 14, fontWeight: '700', lineHeight: 20 },
  positionCard: { borderRadius: 18, borderWidth: 1, padding: 14, gap: 10 },
  positionTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  positionSymbol: { fontSize: 15, fontWeight: '700', lineHeight: 21 },
  positionMeta: { fontSize: 11, lineHeight: 16 },
  positionPnl: { fontSize: 15, fontWeight: '800', lineHeight: 21 },
  positionStats: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  positionStat: { minWidth: '22%', gap: 2 },
  statLabel: { fontSize: 9.5, fontWeight: '600', letterSpacing: 0.3, lineHeight: 14 },
  statValue: { fontSize: 12, fontWeight: '600', lineHeight: 17 },
  smallBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 11,
    alignItems: 'center',
  },
  smallBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12, lineHeight: 16 },
  emptyPositions: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { fontSize: 14, fontWeight: '700', lineHeight: 20 },
  emptyText: { fontSize: 12, lineHeight: 18, textAlign: 'center' },
});
