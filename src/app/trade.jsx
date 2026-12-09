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
  Modal,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  ArrowLeftRight,
  CandlestickChart,
  History,
  ChevronDown,
  Minus,
  Plus,
  Check,
  Search,
  Wallet,
  Activity,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../context/ThemeContext';
import { tradingService } from '../services/tradingService';
import { investService } from '../services/investService';
import PriceChart from '../components/PriceChart';

const LEVERAGE_OPTIONS = [1, 2, 5, 10];
const ORDER_TYPES = [
  { id: 'market', label: 'Market' },
  { id: 'limit', label: 'Limit' },
  { id: 'stop', label: 'Stop' },
];
const PERCENTS = [0, 0.25, 0.5, 0.75, 1];
const BOOK_DEPTH = 7;
const QUOTE_SUFFIXES = ['USDT', 'USDC', 'BUSD', 'USD', 'EUR', 'GBP'];

// "BTCUSDT", "BTC/USD", "BTC-USD" -> "BTC"
function baseAsset(symbol) {
  const s = String(symbol || '').toUpperCase().split(/[/\-_:]/)[0];
  for (const q of QUOTE_SUFFIXES) {
    if (s.length > q.length && s.endsWith(q)) return s.slice(0, -q.length);
  }
  return s;
}

function logoSources(market) {
  const base = baseAsset(market?.symbol).toLowerCase();
  const own = market?.logo_url || market?.logo || market?.icon;
  return [
    own,
    `https://assets.coincap.io/assets/icons/${base}@2x.png`,
    `https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/${base}.png`,
  ].filter(Boolean);
}

// Tries each logo source in turn, falls back to a lettered circle
function CoinLogo({ market, size = 24, colors }) {
  const sources = useMemo(() => logoSources(market), [market]);
  const [idx, setIdx] = useState(0);
  const [symbol, setSymbol] = useState(market?.symbol);

  if (symbol !== market?.symbol) {
    setSymbol(market?.symbol);
    setIdx(0);
  }

  if (idx >= sources.length) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.primaryLight,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: colors.primary, fontSize: size * 0.42, fontWeight: '700' }}>
          {baseAsset(market?.symbol).slice(0, 1) || '?'}
        </Text>
      </View>
    );
  }

  return (
    <Image
      source={{ uri: sources[idx] }}
      style={{ width: size, height: size, borderRadius: size / 2 }}
      onError={() => setIdx((i) => i + 1)}
    />
  );
}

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

function tickSize(price) {
  if (price >= 1000) return 0.1;
  if (price >= 1) return 0.01;
  return 0.0001;
}

// Simulated depth ladder around the live price.
// Swap for a real order-book endpoint when the backend has one.
function buildBook(price) {
  if (!price) return { asks: [], bids: [], maxAmt: 1 };
  const tick = tickSize(price);
  const seed = Math.floor(price / tick);
  const rand = (i) => {
    const x = Math.sin(seed + i * 97.13) * 10000;
    return x - Math.floor(x);
  };
  const asks = [];
  const bids = [];
  for (let i = 0; i < BOOK_DEPTH; i += 1) {
    asks.push({ price: price + tick * (i + 1 + Math.floor(rand(i) * 3)), amount: rand(i + 50) * 4 });
    bids.push({ price: price - tick * (i + 1 + Math.floor(rand(i + 20) * 3)), amount: rand(i + 80) * 4 });
  }
  asks.sort((a, b) => b.price - a.price);
  bids.sort((a, b) => b.price - a.price);
  const maxAmt = Math.max(...asks.map((a) => a.amount), ...bids.map((b) => b.amount), 1);
  return { asks, bids, maxAmt };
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
  const [priceInput, setPriceInput] = useState(null);
  const [stopLoss, setStopLoss] = useState('');
  const [takeProfit, setTakeProfit] = useState('');
  const [tpslOn, setTpslOn] = useState(false);
  const [pct, setPct] = useState(0);
  const [chart, setChart] = useState(null);
  const [showChart, setShowChart] = useState(false);
  const [loading, setLoading] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [editingUid, setEditingUid] = useState(null);
  const [editSl, setEditSl] = useState('');
  const [editTp, setEditTp] = useState('');
  const [savingEdit, setSavingEdit] = useState('');
  const [search, setSearch] = useState('');
  const [marketPicker, setMarketPicker] = useState(false);
  const [picker, setPicker] = useState(null); // 'type' | 'leverage'

  const selected = useMemo(
    () => markets.find((m) => m.symbol === selectedSymbol) || markets[0] || null,
    [markets, selectedSymbol]
  );

  const marketBySymbol = useMemo(() => {
    const map = {};
    markets.forEach((m) => {
      map[m.symbol] = m;
    });
    return map;
  }, [markets]);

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
        prev.map((market) => (market.symbol === chartSymbol ? { ...market, last_price: data.price } : market))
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
  const displayedPrice =
    priceInput ??
    (orderType !== 'market' && livePrice > 0 ? livePrice.toFixed(livePrice >= 1 ? 2 : 4) : '');
  const changePct = Number(activeChart?.changePct ?? 0);
  const changeUp = changePct >= 0;

  const book = useMemo(() => buildBook(livePrice), [livePrice]);
  const tick = tickSize(livePrice || 1);

  const execPrice = orderType === 'market' ? livePrice : Number(priceInput) || livePrice;
  const qty = Number(quantity) || 0;
  const marginRequired = qty > 0 && execPrice > 0 ? (qty * execPrice) / (leverage || 1) : 0;
  const investingBalance = Number(account?.balance) || 0;
  const maxQty = execPrice > 0 ? (investingBalance * (leverage || 1)) / execPrice : 0;
  const shortOfFunds = marginRequired > investingBalance + 0.005;
  const roi = Number(account?.roiPercent) || 0;

  const openPnl = positions.reduce((sum, p) => sum + (Number(p.unrealized_pnl_usd) || 0), 0);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadMarkets(), loadPositions(), loadAccount()]);
    setRefreshing(false);
  };

  const stepPrice = (dir) => {
    const current = Number(displayedPrice) || livePrice;
    const next = Math.max(current + dir * tick, tick);
    setPriceInput(next.toFixed(tick < 0.01 ? 4 : tick < 0.1 ? 2 : 1));
  };

  const stepQty = (dir) => {
    const step = livePrice >= 1000 ? 0.001 : livePrice >= 1 ? 0.1 : 10;
    const next = Math.max((Number(quantity) || 0) + dir * step, 0);
    setQuantity(next ? String(Number(next.toFixed(4))) : '');
    setPct(0);
  };

  const applyPct = (p) => {
    setPct(p);
    setQuantity(p > 0 && maxQty > 0 ? String(Number((maxQty * p).toFixed(4))) : '');
  };

  async function placeOrder() {
    if (!selected) return;
    if (!qty || qty <= 0) {
      Alert.alert('Enter an amount', 'The order size must be greater than zero.');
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
      stopLoss: tpslOn && stopLoss ? Number(stopLoss) : undefined,
      takeProfit: tpslOn && takeProfit ? Number(takeProfit) : undefined,
      price: execPrice || undefined,
    });
    setPlacing(false);

    if (res?.success) {
      setQuantity('');
      setStopLoss('');
      setTakeProfit('');
      setPct(0);
      await Promise.all([loadPositions(), loadAccount()]);
      Alert.alert(
        orderType === 'market' ? 'Order filled' : 'Order placed',
        orderType === 'market'
          ? `${side === 'buy' ? 'Long' : 'Short'} ${selected.symbol} filled.`
          : `${orderType === 'limit' ? 'Limit' : 'Stop'} order at $${priceLabel(execPrice)} placed. It will appear in Positions once filled.`
      );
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

  const buyColor = colors.success;
  const sellColor = colors.danger;
  const sideColor = side === 'buy' ? buyColor : sellColor;
  const field = { backgroundColor: colors.cardSecondary };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={10}>
          <ArrowLeft size={22} color={colors.text} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.symbolBtn} onPress={() => setMarketPicker(true)} activeOpacity={0.7}>
          {selected ? <CoinLogo market={selected} size={30} colors={colors} /> : null}
          <View style={{ flex: 1 }}>
            <View style={styles.symbolRow}>
              <Text style={[styles.symbol, { color: colors.text }]}>{selected?.symbol || '—'}</Text>
              <Text style={[styles.headerChange, { color: changeUp ? buyColor : sellColor }]}>
                {changeUp ? '+' : ''}
                {changePct.toFixed(2)}%
              </Text>
              <ChevronDown size={16} color={colors.textSecondary} />
            </View>
            <Text style={[styles.symbolSub, { color: colors.textSecondary }]}>
              {selected?.asset_type ? `${selected.asset_type} · ` : ''}Max {selected?.leverage_cap || 1}x
            </Text>
          </View>
        </TouchableOpacity>
        <View style={styles.headerIcons}>
          <TouchableOpacity onPress={() => setShowChart((v) => !v)} hitSlop={8}>
            <CandlestickChart size={21} color={showChart ? colors.primary : colors.textSecondary} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push('/history')} hitSlop={8}>
            <History size={21} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {/* Leverage + account */}
        <View style={[styles.controlBar, { borderBottomColor: colors.border }]}>
          <TouchableOpacity style={[styles.selectBox, field]} onPress={() => setPicker('leverage')} activeOpacity={0.8}>
            <Text style={[styles.selectText, { color: colors.text }]}>{leverage}x</Text>
            <ChevronDown size={14} color={colors.textSecondary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }} />
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={[styles.tinyLabel, { color: colors.textSecondary }]}>Equity / ROI</Text>
            <Text style={[styles.tinyValue, { color: colors.text }]}>
              ${money(account?.equity)} /{' '}
              <Text style={{ color: roi >= 0 ? buyColor : sellColor }}>
                {roi >= 0 ? '+' : ''}
                {roi.toFixed(2)}%
              </Text>
            </Text>
          </View>
        </View>

        {showChart ? (
          <View style={[styles.chartBox, { borderBottomColor: colors.border }]}>
            {activeChart ? (
              <PriceChart
                points={activeChart.points || []}
                color={changeUp ? buyColor : sellColor}
                gridColor={colors.border}
                height={180}
              />
            ) : (
              <View style={styles.chartLoading}>
                <ActivityIndicator color={colors.primary} />
              </View>
            )}
            <View style={styles.chartStats}>
              <Text style={[styles.chartStat, { color: colors.textSecondary }]}>
                24h High ${priceLabel(activeChart?.high ?? livePrice)}
              </Text>
              <Text style={[styles.chartStat, { color: colors.textSecondary }]}>
                24h Low ${priceLabel(activeChart?.low ?? livePrice)}
              </Text>
            </View>
          </View>
        ) : null}

        {/* Order form + order book */}
        <View style={styles.tradeArea}>
          {/* LEFT: order form */}
          <View style={styles.formCol}>
            <View style={[styles.sideToggle, field]}>
              <TouchableOpacity
                style={[styles.sideHalf, side === 'buy' && { backgroundColor: buyColor }]}
                onPress={() => setSide('buy')}
                activeOpacity={0.85}
              >
                <Text style={[styles.sideText, { color: side === 'buy' ? '#FFFFFF' : colors.textSecondary }]}>Buy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.sideHalf, side === 'sell' && { backgroundColor: sellColor }]}
                onPress={() => setSide('sell')}
                activeOpacity={0.85}
              >
                <Text style={[styles.sideText, { color: side === 'sell' ? '#FFFFFF' : colors.textSecondary }]}>Sell</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.avblRow}>
              <Text style={[styles.tinyLabel, { color: colors.textSecondary }]}>Avbl</Text>
              <TouchableOpacity style={styles.avblRight} onPress={() => router.push('/(tabs)/invest')} hitSlop={6}>
                <Text style={[styles.tinyValue, { color: colors.text }]}>{money(investingBalance)} USD</Text>
                <ArrowLeftRight size={13} color={colors.primary} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={[styles.selectRow, field]} onPress={() => setPicker('type')} activeOpacity={0.8}>
              <Text style={[styles.selectText, { color: colors.text, flex: 1, textAlign: 'center' }]}>
                {ORDER_TYPES.find((t) => t.id === orderType)?.label}
              </Text>
              <ChevronDown size={14} color={colors.textSecondary} />
            </TouchableOpacity>

            {/* Price */}
            {orderType === 'market' ? (
              <View style={[styles.stepper, field]}>
                <Text style={[styles.marketPriceText, { color: colors.textSecondary }]}>Market price</Text>
              </View>
            ) : (
              <View style={[styles.stepper, field]}>
                <TouchableOpacity onPress={() => stepPrice(-1)} hitSlop={8}>
                  <Minus size={18} color={colors.textSecondary} />
                </TouchableOpacity>
                <TextInput
                  style={[styles.stepInput, { color: colors.text }]}
                  value={displayedPrice}
                  onChangeText={setPriceInput}
                  keyboardType="decimal-pad"
                  placeholder={orderType === 'stop' ? 'Stop price' : 'Price (USD)'}
                  placeholderTextColor={colors.textMuted}
                />
                <TouchableOpacity onPress={() => stepPrice(1)} hitSlop={8}>
                  <Plus size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>
            )}

            {/* Amount */}
            <View style={[styles.stepper, field]}>
              <TouchableOpacity onPress={() => stepQty(-1)} hitSlop={8}>
                <Minus size={18} color={colors.textSecondary} />
              </TouchableOpacity>
              <TextInput
                style={[styles.stepInput, { color: colors.text }]}
                value={quantity}
                onChangeText={(v) => {
                  setQuantity(v);
                  setPct(0);
                }}
                keyboardType="decimal-pad"
                placeholder={`Amount (${selected ? baseAsset(selected.symbol) : 'units'})`}
                placeholderTextColor={colors.textMuted}
              />
              <TouchableOpacity onPress={() => stepQty(1)} hitSlop={8}>
                <Plus size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Percentage slider */}
            <View style={styles.slider}>
              <View style={[styles.sliderTrack, { backgroundColor: colors.border }]} />
              <View style={[styles.sliderFill, { backgroundColor: sideColor, width: `${pct * 100}%` }]} />
              {PERCENTS.map((p) => (
                <TouchableOpacity
                  key={p}
                  onPress={() => applyPct(p)}
                  hitSlop={10}
                  style={[
                    styles.sliderDot,
                    {
                      left: `${p * 100}%`,
                      backgroundColor: pct >= p && pct > 0 ? sideColor : colors.background,
                      borderColor: pct >= p && pct > 0 ? sideColor : colors.textMuted,
                    },
                  ]}
                />
              ))}
            </View>
            <View style={styles.pctLabels}>
              {PERCENTS.map((p) => (
                <Text key={p} style={[styles.pctText, { color: colors.textMuted }]}>
                  {p * 100}%
                </Text>
              ))}
            </View>

            {/* TP/SL */}
            <TouchableOpacity style={styles.checkRow} onPress={() => setTpslOn((v) => !v)} activeOpacity={0.7}>
              <View
                style={[
                  styles.checkbox,
                  { borderColor: tpslOn ? colors.primary : colors.textMuted, backgroundColor: tpslOn ? colors.primary : 'transparent' },
                ]}
              >
                {tpslOn ? <Check size={11} color="#FFFFFF" /> : null}
              </View>
              <Text style={[styles.checkText, { color: colors.textSecondary }]}>TP/SL</Text>
            </TouchableOpacity>
            {tpslOn ? (
              <View style={{ gap: 6 }}>
                <TextInput
                  style={[styles.smallInput, field, { color: colors.text }]}
                  value={takeProfit}
                  onChangeText={setTakeProfit}
                  keyboardType="decimal-pad"
                  placeholder="Take profit"
                  placeholderTextColor={colors.textMuted}
                />
                <TextInput
                  style={[styles.smallInput, field, { color: colors.text }]}
                  value={stopLoss}
                  onChangeText={setStopLoss}
                  keyboardType="decimal-pad"
                  placeholder="Stop loss"
                  placeholderTextColor={colors.textMuted}
                />
              </View>
            ) : null}

            <View style={styles.costRows}>
              <View style={styles.costRow}>
                <Text style={[styles.tinyLabel, { color: colors.textSecondary }]}>Max</Text>
                <Text style={[styles.tinyValue, { color: colors.text }]}>{maxQty.toFixed(4)}</Text>
              </View>
              <View style={styles.costRow}>
                <Text style={[styles.tinyLabel, { color: colors.textSecondary }]}>Cost</Text>
                <Text style={[styles.tinyValue, { color: shortOfFunds ? sellColor : colors.text }]}>
                  ${money(marginRequired)}
                </Text>
              </View>
            </View>

            {shortOfFunds ? (
              <TouchableOpacity
                style={[styles.fundBtn, { backgroundColor: colors.primaryLight }]}
                onPress={() => router.push('/(tabs)/invest')}
                activeOpacity={0.85}
              >
                <Wallet size={13} color={colors.primary} />
                <Text style={[styles.fundText, { color: colors.primary }]}>Transfer funds</Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              onPress={placeOrder}
              disabled={placing}
              activeOpacity={0.85}
              style={[styles.submit, { backgroundColor: sideColor }]}
            >
              {placing ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.submitText}>{side === 'buy' ? 'Buy/Long' : 'Sell/Short'}</Text>
              )}
            </TouchableOpacity>
          </View>

          {/* RIGHT: order book */}
          <View style={styles.bookCol}>
            <View style={styles.bookHead}>
              <Text style={[styles.bookHeadText, { color: colors.textSecondary }]}>Price{'\n'}(USD)</Text>
              <Text style={[styles.bookHeadText, { color: colors.textSecondary, textAlign: 'right' }]}>
                Amount{'\n'}({selected ? baseAsset(selected.symbol) : '—'})
              </Text>
            </View>

            {book.asks.map((row, i) => (
              <TouchableOpacity
                key={`a${i}`}
                style={styles.bookRow}
                onPress={() => orderType !== 'market' && setPriceInput(row.price.toFixed(tick < 0.01 ? 4 : 2))}
                activeOpacity={0.6}
              >
                <View style={[styles.depthBar, { backgroundColor: sellColor, width: `${(row.amount / book.maxAmt) * 100}%` }]} />
                <Text style={[styles.bookPrice, { color: sellColor }]}>{priceLabel(row.price)}</Text>
                <Text style={[styles.bookAmt, { color: colors.text }]}>{row.amount.toFixed(4)}</Text>
              </TouchableOpacity>
            ))}

            <View style={styles.midPrice}>
              <Text style={[styles.midPriceText, { color: changeUp ? buyColor : sellColor }]}>{priceLabel(livePrice)}</Text>
              <Text style={[styles.midSub, { color: colors.textSecondary }]}>≈ ${priceLabel(livePrice)}</Text>
            </View>

            {book.bids.map((row, i) => (
              <TouchableOpacity
                key={`b${i}`}
                style={styles.bookRow}
                onPress={() => orderType !== 'market' && setPriceInput(row.price.toFixed(tick < 0.01 ? 4 : 2))}
                activeOpacity={0.6}
              >
                <View style={[styles.depthBar, { backgroundColor: buyColor, width: `${(row.amount / book.maxAmt) * 100}%` }]} />
                <Text style={[styles.bookPrice, { color: buyColor }]}>{priceLabel(row.price)}</Text>
                <Text style={[styles.bookAmt, { color: colors.text }]}>{row.amount.toFixed(4)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Positions */}
        <View style={[styles.tabsBar, { borderBottomColor: colors.border }]}>
          <View>
            <Text style={[styles.tabActive, { color: colors.text }]}>Positions ({positions.length})</Text>
            <View style={[styles.tabUnderline, { backgroundColor: colors.primary }]} />
          </View>
          <Text style={[styles.tabPnl, { color: openPnl >= 0 ? buyColor : sellColor }]}>
            {openPnl >= 0 ? '+' : '-'}${money(Math.abs(openPnl))}
          </Text>
        </View>

        <View style={styles.positionsWrap}>
          {loading ? <ActivityIndicator color={colors.primary} style={{ marginTop: 16 }} /> : null}

          {!loading && positions.length === 0 ? (
            <View style={styles.emptyPositions}>
              <Activity size={22} color={colors.textMuted} />
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No open positions</Text>
            </View>
          ) : null}

          {positions.map((position) => {
            const pnl = Number(position.unrealized_pnl_usd) || 0;
            const pnlPct = Number(position.pnl_pct) || 0;
            const win = pnl >= 0;
            const sideStr = (position.side || '').toLowerCase();
            const isLong = sideStr === 'buy' || sideStr === 'long';
            const posMarket = marketBySymbol[position.symbol] || { symbol: position.symbol };
            return (
              <View key={position.position_uid} style={[styles.positionCard, { borderBottomColor: colors.border }]}>
                <View style={styles.positionTop}>
                  <CoinLogo market={posMarket} size={22} colors={colors} />
                  <Text style={[styles.positionSymbol, { color: colors.text }]}>{position.symbol}</Text>
                  <View style={[styles.sideTag, { backgroundColor: isLong ? buyColor : sellColor }]}>
                    <Text style={styles.sideTagText}>{isLong ? 'Long' : 'Short'}</Text>
                  </View>
                  <Text style={[styles.levTag, { color: colors.textSecondary, borderColor: colors.border }]}>
                    {position.leverage}x
                  </Text>
                </View>

                <View style={styles.pnlRow}>
                  <View>
                    <Text style={[styles.tinyLabel, { color: colors.textSecondary }]}>Unrealized PNL (USD)</Text>
                    <Text style={[styles.positionPnl, { color: win ? buyColor : sellColor }]}>
                      {win ? '+' : '-'}
                      {money(Math.abs(pnl))}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[styles.tinyLabel, { color: colors.textSecondary }]}>ROE</Text>
                    <Text style={[styles.positionPnl, { color: win ? buyColor : sellColor }]}>
                      {win ? '+' : ''}
                      {pnlPct.toFixed(2)}%
                    </Text>
                  </View>
                </View>

                <View style={styles.statGrid}>
                  {[
                    ['Size', String(Number(position.size))],
                    ['Margin', `$${money(position.margin_usd ?? Number(position.margin_minor) / 100)}`],
                    ['Entry Price', priceLabel(position.entry_price)],
                    ['Mark Price', priceLabel(position.current_price)],
                    ['Liq. Price', priceLabel(position.liquidation_price)],
                    [
                      'TP / SL',
                      `${position.take_profit ? priceLabel(position.take_profit) : '—'} / ${
                        position.stop_loss ? priceLabel(position.stop_loss) : '—'
                      }`,
                    ],
                  ].map(([label, value], idx) => (
                    <View
                      key={label}
                      style={[styles.statCell, { alignItems: idx % 3 === 2 ? 'flex-end' : idx % 3 === 1 ? 'center' : 'flex-start' }]}
                    >
                      <Text style={[styles.tinyLabel, { color: colors.textSecondary }]}>{label}</Text>
                      <Text style={[styles.tinyValue, { color: colors.text }]}>{value}</Text>
                    </View>
                  ))}
                </View>

                {editingUid === position.position_uid ? (
                  <View style={{ gap: 8 }}>
                    <View style={styles.btnRow}>
                      <TextInput
                        style={[styles.smallInput, field, { color: colors.text, flex: 1 }]}
                        value={editTp}
                        onChangeText={setEditTp}
                        keyboardType="decimal-pad"
                        placeholder="Take profit"
                        placeholderTextColor={colors.textMuted}
                      />
                      <TextInput
                        style={[styles.smallInput, field, { color: colors.text, flex: 1 }]}
                        value={editSl}
                        onChangeText={setEditSl}
                        keyboardType="decimal-pad"
                        placeholder="Stop loss"
                        placeholderTextColor={colors.textMuted}
                      />
                    </View>
                    <View style={styles.btnRow}>
                      <TouchableOpacity onPress={() => setEditingUid(null)} style={[styles.posBtn, field]} activeOpacity={0.85}>
                        <Text style={[styles.posBtnText, { color: colors.text }]}>Cancel</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => saveEdit(position)}
                        disabled={savingEdit === position.position_uid}
                        style={[styles.posBtn, { backgroundColor: colors.primary }]}
                        activeOpacity={0.85}
                      >
                        <Text style={[styles.posBtnText, { color: '#FFFFFF' }]}>
                          {savingEdit === position.position_uid ? 'Saving…' : 'Confirm'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <View style={styles.btnRow}>
                    <TouchableOpacity onPress={() => startEdit(position)} style={[styles.posBtn, field]} activeOpacity={0.85}>
                      <Text style={[styles.posBtnText, { color: colors.text }]}>TP/SL</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => closePosition(position)} style={[styles.posBtn, field]} activeOpacity={0.85}>
                      <Text style={[styles.posBtnText, { color: colors.text }]}>Close Position</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      </ScrollView>

      {/* Order type / leverage picker */}
      <Modal visible={!!picker} transparent animationType="fade" onRequestClose={() => setPicker(null)}>
        <TouchableOpacity style={[styles.overlay, { backgroundColor: colors.modalOverlay }]} activeOpacity={1} onPress={() => setPicker(null)}>
          <View style={[styles.sheet, { backgroundColor: colors.card }]}>
            <Text style={[styles.sheetTitle, { color: colors.text }]}>
              {picker === 'leverage' ? 'Adjust leverage' : 'Order type'}
            </Text>
            {(picker === 'leverage'
              ? LEVERAGE_OPTIONS.filter((o) => o <= (selected?.leverage_cap || 10)).map((o) => ({ id: o, label: `${o}x` }))
              : ORDER_TYPES
            ).map((opt) => {
              const active = picker === 'leverage' ? leverage === opt.id : orderType === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  style={[styles.sheetOption, { borderBottomColor: colors.border }]}
                  onPress={() => {
                    if (picker === 'leverage') setLeverage(opt.id);
                    else setOrderType(opt.id);
                    setPicker(null);
                  }}
                >
                  <Text style={[styles.sheetOptionText, { color: active ? colors.primary : colors.text }]}>{opt.label}</Text>
                  {active ? <Check size={16} color={colors.primary} /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Market picker */}
      <Modal visible={marketPicker} transparent animationType="slide" onRequestClose={() => setMarketPicker(false)}>
        <View style={[styles.overlay, { backgroundColor: colors.modalOverlay }]}>
          <View style={[styles.sheet, styles.marketSheet, { backgroundColor: colors.card }]}>
            <View style={[styles.searchBox, field]}>
              <Search size={16} color={colors.textMuted} />
              <TextInput
                style={[styles.searchInput, { color: colors.text }]}
                value={search}
                onChangeText={setSearch}
                placeholder="Search markets"
                placeholderTextColor={colors.textMuted}
              />
            </View>
            <ScrollView keyboardShouldPersistTaps="handled">
              {visibleMarkets.map((market) => {
                const active = selected?.symbol === market.symbol;
                return (
                  <TouchableOpacity
                    key={market.market_uid || market.symbol}
                    style={[styles.marketItem, { borderBottomColor: colors.border }]}
                    onPress={() => {
                      setSelectedSymbol(market.symbol);
                      setPriceInput(null);
                      setQuantity('');
                      setPct(0);
                      setMarketPicker(false);
                      setSearch('');
                    }}
                  >
                    <View style={styles.marketLeft}>
                      <CoinLogo market={market} size={32} colors={colors} />
                      <View>
                        <Text style={[styles.marketSymbol, { color: active ? colors.primary : colors.text }]}>
                          {market.symbol}
                        </Text>
                        <Text style={[styles.tinyLabel, { color: colors.textSecondary }]}>{market.name}</Text>
                      </View>
                    </View>
                    <Text style={[styles.marketPrice, { color: colors.text }]}>{priceLabel(market.last_price)}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <TouchableOpacity style={[styles.posBtn, field, { flex: 0, marginTop: 12 }]} onPress={() => setMarketPicker(false)}>
              <Text style={[styles.posBtnText, { color: colors.text }]}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingBottom: 40 },

  // Header
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, gap: 12 },
  symbolBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  symbolRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  symbol: { fontSize: 20, fontWeight: '800' },
  headerChange: { fontSize: 13, fontWeight: '600' },
  symbolSub: { fontSize: 11, marginTop: 1, textTransform: 'capitalize' },
  headerIcons: { flexDirection: 'row', gap: 18 },

  controlBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  selectBox: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 32, borderRadius: 6 },
  selectText: { fontSize: 14, fontWeight: '600' },
  tinyLabel: { fontSize: 11 },
  tinyValue: { fontSize: 12, fontWeight: '600' },

  chartBox: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  chartLoading: { height: 180, alignItems: 'center', justifyContent: 'center' },
  chartStats: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  chartStat: { fontSize: 11 },

  // Trade area
  tradeArea: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 12, gap: 14 },
  formCol: { flex: 1.15, gap: 10 },
  bookCol: { flex: 1 },

  sideToggle: { flexDirection: 'row', height: 36, borderRadius: 6, overflow: 'hidden' },
  sideHalf: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  sideText: { fontSize: 15, fontWeight: '700' },

  avblRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  avblRight: { flexDirection: 'row', alignItems: 'center', gap: 5 },

  selectRow: { flexDirection: 'row', alignItems: 'center', height: 38, borderRadius: 6, paddingHorizontal: 12 },
  stepper: { flexDirection: 'row', alignItems: 'center', height: 44, borderRadius: 6, paddingHorizontal: 12 },
  stepInput: { flex: 1, textAlign: 'center', fontSize: 15, fontWeight: '600', paddingVertical: 0 },
  marketPriceText: { flex: 1, textAlign: 'center', fontSize: 14 },

  slider: { height: 20, justifyContent: 'center', marginHorizontal: 6, marginTop: 2 },
  sliderTrack: { position: 'absolute', left: 0, right: 0, height: 2 },
  sliderFill: { position: 'absolute', left: 0, height: 2 },
  sliderDot: {
    position: 'absolute',
    width: 11,
    height: 11,
    marginLeft: -5.5,
    borderRadius: 2,
    borderWidth: 1.5,
    transform: [{ rotate: '45deg' }],
  },
  pctLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -4 },
  pctText: { fontSize: 9.5 },

  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  checkbox: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  checkText: { fontSize: 13 },
  smallInput: { height: 38, borderRadius: 6, paddingHorizontal: 10, fontSize: 13 },

  costRows: { gap: 4 },
  costRow: { flexDirection: 'row', justifyContent: 'space-between' },

  fundBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 32, borderRadius: 6 },
  fundText: { fontSize: 12, fontWeight: '700' },

  submit: { height: 44, borderRadius: 6, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  submitText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },

  // Order book
  bookHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  bookHeadText: { fontSize: 11, lineHeight: 15 },
  bookRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', height: 22 },
  depthBar: { position: 'absolute', right: 0, top: 1, bottom: 1, opacity: 0.15 },
  bookPrice: { fontSize: 12, fontWeight: '500', fontVariant: ['tabular-nums'] },
  bookAmt: { fontSize: 12, fontVariant: ['tabular-nums'] },
  midPrice: { alignItems: 'center', paddingVertical: 8 },
  midPriceText: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  midSub: { fontSize: 11, marginTop: 1 },

  // Positions
  tabsBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingHorizontal: 16,
    marginTop: 24,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabActive: { fontSize: 15, fontWeight: '600', paddingBottom: 10 },
  tabUnderline: { height: 3, width: 28, borderRadius: 2, alignSelf: 'center' },
  tabPnl: { fontSize: 13, fontWeight: '700', paddingBottom: 12 },
  positionsWrap: { paddingHorizontal: 16 },
  emptyPositions: { alignItems: 'center', paddingVertical: 36, gap: 8 },
  emptyText: { fontSize: 13 },

  positionCard: { paddingVertical: 16, gap: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  positionTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sideTag: { paddingHorizontal: 6, height: 18, borderRadius: 3, alignItems: 'center', justifyContent: 'center' },
  sideTagText: { color: '#FFFFFF', fontSize: 10.5, fontWeight: '800' },
  positionSymbol: { fontSize: 15, fontWeight: '700' },
  levTag: { fontSize: 11, borderWidth: 1, borderRadius: 3, paddingHorizontal: 5, paddingVertical: 1 },
  pnlRow: { flexDirection: 'row', justifyContent: 'space-between' },
  positionPnl: { fontSize: 17, fontWeight: '700', marginTop: 2 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 },
  statCell: { width: '33.33%', gap: 2 },
  btnRow: { flexDirection: 'row', gap: 10 },
  posBtn: { flex: 1, height: 34, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  posBtnText: { fontSize: 13, fontWeight: '600' },

  // Sheets
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 20, paddingBottom: 32 },
  marketSheet: { maxHeight: '75%' },
  sheetTitle: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  sheetOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetOptionText: { fontSize: 15, fontWeight: '600' },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, borderRadius: 8, paddingHorizontal: 12, marginBottom: 8 },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 0 },
  marketItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  marketLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  marketSymbol: { fontSize: 15, fontWeight: '700' },
  marketPrice: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
