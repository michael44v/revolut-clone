import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, Modal, TextInput, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowUpRight, ArrowDownLeft, Wallet, Plus } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import { analyticsService, savingsService } from '../services/dashboardService';
import { walletService } from '../services/walletService';
import { financialStore } from '../services/financialStore';
import TopBar from '../components/TopBar';

export default function AnalyticsScreen() {
  const { colors } = useTheme();
  const [data, setData] = useState(null);
  const [pockets, setPockets] = useState([]);
  const [wallets, setWallets] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [planName, setPlanName] = useState('');
  const [planTarget, setPlanTarget] = useState('');
  const [planType, setPlanType] = useState('flexible');
  const [planCurrency, setPlanCurrency] = useState('USD');
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let isMounted = true;
    async function load() {
      const [aRes, sRes, wRes] = await Promise.all([
        analyticsService.getMonthlySummary(),
        savingsService.getPockets(),
        walletService.getWallets(),
      ]);
      if (isMounted) {
        if (aRes.success) setData(aRes.data);
        if (sRes.success) setPockets(sRes.data);
        if (wRes.success) setWallets(wRes.data.wallets);
      }
    }
    load();

    const unsubscribe = financialStore.subscribe(() => {
      if (isMounted) {
        load();
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const analyticsTerm = search.trim().toLowerCase();
  const visiblePockets = pockets.filter(
    (p) => !analyticsTerm || `${p.name || ''}`.toLowerCase().includes(analyticsTerm)
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <TopBar
        title="Analytics & insights"
        showBack
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search savings plans"
        actionIcon={Plus}
        actionLabel="New savings plan"
        onActionPress={() => setShowCreate(true)}
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Cashflow overview */}
        <View style={styles.cashflowRow}>
          <View style={[styles.cashflowCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.cfTop}>
              <Text style={[styles.cfLabel, { color: colors.textSecondary }]}>Total Inflow</Text>
              <ArrowDownLeft size={16} color={colors.success} />
            </View>
            <Text style={[styles.cfVal, { color: colors.success }]}>
              +${data?.totalIncome?.toLocaleString(undefined, { minimumFractionDigits: 2 }) || '0.00'}
            </Text>
          </View>

          <View style={[styles.cashflowCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.cfTop}>
              <Text style={[styles.cfLabel, { color: colors.textSecondary }]}>Total Outflow</Text>
              <ArrowUpRight size={16} color={colors.danger} />
            </View>
            <Text style={[styles.cfVal, { color: colors.text }]}>
              -${data?.totalSpent?.toLocaleString(undefined, { minimumFractionDigits: 2 }) || '0.00'}
            </Text>
          </View>
        </View>

        {/* Weekly chart representation */}
        <View style={[styles.chartCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.chartHeader}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Daily Activity (This Week)</Text>
            <Text style={[styles.chartBadge, { color: colors.primary }]}>Live Simulated</Text>
          </View>
          <View style={styles.barGraph}>
            {data?.weeklyTrends?.map((d) => {
              const heightPercent = Math.min((d.amount / 350) * 100, 100);
              return (
                <View key={d.day} style={styles.barCol}>
                  <View style={[styles.barTrack, { backgroundColor: colors.cardSecondary }]}>
                    <View
                      style={[
                        styles.barFill,
                        { height: `${heightPercent}%`, backgroundColor: colors.primary },
                      ]}
                    />
                  </View>
                  <Text style={[styles.barDay, { color: colors.textSecondary }]}>{d.day}</Text>
                </View>
              );
            })}
          </View>
        </View>

        {/* Currency Wallet Breakdown */}
        <View style={[styles.breakdownCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.breakdownHeader}>
            <Wallet size={16} color={colors.primary} />
            <Text style={[styles.cardTitle, { color: colors.text }]}>Portfolio Breakdown</Text>
          </View>

          <View style={styles.walletList}>
            {wallets.map((w) => (
              <View key={w.id} style={styles.walletRow}>
                <View style={styles.walletNameGroup}>
                  <Text style={styles.flagIcon}>{w.flag}</Text>
                  <View>
                    <Text style={[styles.walletTitle, { color: colors.text }]}>{w.name}</Text>
                    <Text style={[styles.walletSub, { color: colors.textSecondary }]}>{w.currency}</Text>
                  </View>
                </View>
                <Text style={[styles.walletBalText, { color: colors.text }]}>
                  {w.symbol}
                  {w.balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* Savings targets */}
        <View style={styles.savingsSection}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={[styles.sectionHeading, { color: colors.text }]}>Savings Goals & Pockets</Text>
            <TouchableOpacity
              onPress={() => setShowCreate(true)}
              style={[styles.createPlanBtn, { backgroundColor: colors.primary }]}
            >
              <Plus size={14} color="#FFFFFF" />
              <Text style={styles.createPlanText}>New plan</Text>
            </TouchableOpacity>
          </View>
          {visiblePockets.map((p) => {
            const pct = Math.round((p.currentAmount / p.targetAmount) * 100);
            return (
              <View
                key={p.id}
                style={[styles.pocketCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.pocketTop}>
                  <Text style={[styles.pocketName, { color: colors.text }]}>{p.name}</Text>
                  <Text style={[styles.pocketPct, { color: colors.primary }]}>{pct}%</Text>
                </View>
                <View style={[styles.pocketBar, { backgroundColor: colors.cardSecondary }]}>
                  <View
                    style={[
                      styles.pocketProgress,
                      { width: `${pct}%`, backgroundColor: p.color || colors.primary },
                    ]}
                  />
                </View>
                <View style={styles.pocketBottom}>
                  <Text style={[styles.pocketAmount, { color: colors.textSecondary }]}>
                    ${p.currentAmount.toLocaleString()} saved
                  </Text>
                  <Text style={[styles.pocketTarget, { color: colors.textMuted }]}>
                    Target: ${p.targetAmount.toLocaleString()}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>

      <Modal visible={showCreate} transparent animationType="slide">
        <View style={[styles.modalOverlay, { backgroundColor: colors.modalOverlay }]}>
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>Create Savings Plan</Text>
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Plan name</Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border }]}
              placeholder="e.g. Vacation fund"
              placeholderTextColor={colors.textMuted}
              value={planName}
              onChangeText={setPlanName}
            />
            <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 10 }]}>Target amount</Text>
            <TextInput
              style={[styles.modalInput, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border }]}
              placeholder="1000"
              placeholderTextColor={colors.textMuted}
              keyboardType="numeric"
              value={planTarget}
              onChangeText={setPlanTarget}
            />
            <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 10 }]}>Type</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
              {['flexible', 'fixed'].map((t) => (
                <TouchableOpacity
                  key={t}
                  style={[styles.typePill, { backgroundColor: planType === t ? colors.primary : colors.chip }]}
                  onPress={() => setPlanType(t)}
                >
                  <Text style={{ color: planType === t ? '#FFFFFF' : colors.text, fontWeight: '600', fontSize: 13 }}>
                    {t === 'fixed' ? 'Fixed' : 'Flexible'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 10 }]}>Currency</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
              {['USD', 'GBP', 'EUR', 'CAD'].map((c) => (
                <TouchableOpacity
                  key={c}
                  style={[styles.typePill, { backgroundColor: planCurrency === c ? colors.primary : colors.chip }]}
                  onPress={() => setPlanCurrency(c)}
                >
                  <Text style={{ color: planCurrency === c ? '#FFFFFF' : colors.text, fontWeight: '600', fontSize: 13 }}>{c}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity
              style={[styles.createPlanSubmit, { backgroundColor: colors.primary, marginTop: 16 }]}
              disabled={creating}
              onPress={async () => {
                if (!planName.trim() || !planTarget) return;
                setCreating(true);
                const res = await savingsService.createPocket({
                  name: planName.trim(),
                  targetAmount: Number(planTarget),
                  currency: planCurrency,
                  type: planType,
                });
                setCreating(false);
                if (res.success) {
                  const updated = await savingsService.getPockets();
                  if (updated.success) setPockets(updated.data);
                  setShowCreate(false);
                  setPlanName('');
                  setPlanTarget('');
                }
              }}
            >
              {creating ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.createPlanText}>Create Plan</Text>}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setShowCreate(false)} style={{ marginTop: 10, alignItems: 'center' }}>
              <Text style={{ color: colors.textSecondary }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  createPlanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  createPlanText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    borderRadius: 20,
    padding: 20,
    gap: 6,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 8,
  },
  modalInput: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
    marginTop: 4,
  },
  typePill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  createPlanSubmit: {
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  backBtn: {
    marginLeft: -6,
    padding: 2,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 32,
    gap: 16,
  },
  cashflowRow: {
    flexDirection: 'row',
    gap: 12,
  },
  cashflowCard: {
    flex: 1,
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    gap: 8,
  },
  cfTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cfLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  cfVal: {
    fontSize: 17,
    fontWeight: '700',
  },
  chartCard: {
    padding: 18,
    borderRadius: 20,
    borderWidth: 1,
  },
  chartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  chartBadge: {
    fontSize: 11,
    fontWeight: '600',
  },
  barGraph: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    height: 120,
    paddingHorizontal: 4,
  },
  barCol: {
    alignItems: 'center',
    gap: 8,
    width: 28,
  },
  barTrack: {
    height: 90,
    width: 14,
    borderRadius: 7,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: 7,
  },
  barDay: {
    fontSize: 11,
    fontWeight: '600',
  },
  breakdownCard: {
    padding: 18,
    borderRadius: 20,
    borderWidth: 1,
    gap: 14,
  },
  breakdownHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  walletList: {
    gap: 12,
  },
  walletRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  walletNameGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  flagIcon: {
    fontSize: 18,
  },
  walletTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  walletSub: {
    fontSize: 11,
  },
  walletBalText: {
    fontSize: 14,
    fontWeight: '700',
  },
  savingsSection: {
    gap: 12,
  },
  sectionHeading: {
    fontSize: 17,
    fontWeight: '700',
  },
  pocketCard: {
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    gap: 10,
  },
  pocketTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  pocketName: {
    fontSize: 14,
    fontWeight: '600',
  },
  pocketPct: {
    fontSize: 13,
    fontWeight: '700',
  },
  pocketBar: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  pocketProgress: {
    height: '100%',
    borderRadius: 4,
  },
  pocketBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  pocketAmount: {
    fontSize: 12,
    fontWeight: '500',
  },
  pocketTarget: {
    fontSize: 12,
  },
});
