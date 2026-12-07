import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Hotel, Smartphone, Plane, Shield, Wallet, Gift } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import { travelService } from '../services/travelService';
import { rewardsService } from '../services/rewardsService';
import TopBar from '../components/TopBar';
import { useRouter, useLocalSearchParams } from 'expo-router';

export default function TravelScreen({ embedded = false } = {}) {
  const { colors } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams();
  const tabParam = Array.isArray(params?.tab) ? params.tab[0] : params?.tab;
  const [pendingTab, setPendingTab] = useState('hotels');
  const tab = tabParam || pendingTab;
  const setTab = (key) => {
    setPendingTab(key);
    if (tabParam && tabParam !== key) router.setParams({ tab: key });
  };
  const [topSearch, setTopSearch] = useState('');
  const [hotels, setHotels] = useState([]);
  const [esims, setEsims] = useState([]);
  const [lounges, setLounges] = useState([]);
  const [policies, setPolicies] = useState([]);
  const [plans, setPlans] = useState([]);
  const [offers, setOffers] = useState([]);
  const [spend, setSpend] = useState([]);
  const [rewards, setRewards] = useState(null);
  const [loading, setLoading] = useState(false);
  const [city, setCity] = useState('');
  const [hotelResults, setHotelResults] = useState([]);
  const [esimPlans, setEsimPlans] = useState([]);
  const [loungeResults, setLoungeResults] = useState([]);
  const [esimRegion, setEsimRegion] = useState('');
  const [airport, setAirport] = useState('');
  const [browsing, setBrowsing] = useState(false);

  async function loadAll() {
    const [h, e, l, p, s, r, o] = await Promise.all([
      travelService.getHotelBookings(),
      travelService.getEsims(),
      travelService.getLounges(),
      travelService.getInsurance(),
      travelService.getTravelSpend(),
      rewardsService.getBalance(),
      rewardsService.getOffers(),
    ]);
    if (h.success) setHotels(h.data.bookings || []);
    if (e.success) setEsims(e.data.esims || []);
    if (l.success) setLounges(l.data.passes || []);
    if (p.success) {
      setPolicies(p.data.policies || []);
      setPlans(p.data.plans || []);
    }
    if (s.success) setSpend(s.data.summary || []);
    if (r.success) setRewards(r.data.rewards);
    if (o.success) setOffers(o.data.offers || []);
    setLoading(false);
  }

  function isoDate(offsetDays) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString().slice(0, 10);
  }

  async function buyPlan(plan) {
    const r = await travelService.purchaseInsurance({
      plan: plan.plan,
      coverage: plan.coverage_summary,
      premiumMinor: plan.premium_minor,
      currency: plan.currency,
      startDate: isoDate(0),
      endDate: isoDate(30),
    });
    Alert.alert(r.success ? 'Purchased' : 'Failed', r.message);
    loadAll();
  }

  useEffect(() => {
    let isMounted = true;
    async function run() {
      if (isMounted) await loadAll();
      const [h, e, l] = await Promise.all([
        travelService.searchHotels({ city: '', guests: 1 }),
        travelService.browseEsims(''),
        travelService.searchLounges(''),
      ]);
      if (!isMounted) return;
      if (h.success) setHotelResults(h.data.hotels || []);
      if (e.success) setEsimPlans(e.data.plans || []);
      if (l.success) setLoungeResults(l.data.lounges || []);
    }
    run();
    return () => { isMounted = false; };
  }, []);

  async function browseHotels() {
    setBrowsing(true);
    const res = await travelService.searchHotels({ city, guests: 1 });
    setBrowsing(false);
    if (res.success) setHotelResults(res.data.hotels || []);
    else Alert.alert('Search failed', res.message);
  }

  async function bookHotelItem(h) {
    const book = await travelService.bookHotel({
      hotelId: h.hotel_id, hotelName: h.name, city: h.city, country: h.country,
      checkIn: isoDate(7), checkOut: isoDate(9), guests: 1,
      totalMinor: h.price_minor, currency: h.currency,
    });
    Alert.alert(book.success ? 'Booked' : 'Failed', book.message);
    if (book.success) loadAll();
  }

  async function searchEsimPlans() {
    setBrowsing(true);
    const res = await travelService.browseEsims(esimRegion);
    setBrowsing(false);
    if (res.success) setEsimPlans(res.data.plans || []);
    else Alert.alert('Search failed', res.message);
  }

  async function buyEsimPlan(plan) {
    const r = await travelService.purchaseEsim({
      countryRegion: plan.country_region,
      planName: plan.plan_name,
      dataGb: plan.data_gb,
      validityDays: plan.validity_days,
      priceMinor: plan.price_minor,
      currency: plan.currency,
    });
    Alert.alert(r.success ? 'Purchased' : 'Failed', r.message + (r.data?.activationCode ? ` Code: ${r.data.activationCode}` : ''));
    if (r.success) loadAll();
  }

  async function searchLoungePasses() {
    setBrowsing(true);
    const res = await travelService.searchLounges(airport.trim().toUpperCase());
    setBrowsing(false);
    if (res.success) setLoungeResults(res.data.lounges || []);
    else Alert.alert('Search failed', res.message);
  }

  async function buyLoungePass(lounge) {
    const r = await travelService.purchaseLounge({
      airport: lounge.airport,
      loungeName: lounge.lounge_name,
      visitDate: isoDate(7),
      priceMinor: lounge.price_minor,
      currency: lounge.currency,
    });
    Alert.alert(r.success ? 'Purchased' : 'Failed', r.message + (r.data?.passCode ? ` Code: ${r.data.passCode}` : ''));
    if (r.success) loadAll();
  }

  const term = topSearch.trim().toLowerCase();
  const filteredHotels = hotelResults.filter(
    (h) => !term || `${h.name} ${h.city} ${h.country}`.toLowerCase().includes(term)
  );
  const filteredEsims = esimPlans.filter(
    (p) => !term || `${p.plan_name} ${p.country_region}`.toLowerCase().includes(term)
  );
  const filteredLounges = loungeResults.filter(
    (l) => !term || `${l.lounge_name} ${l.airport} ${l.city}`.toLowerCase().includes(term)
  );

  const tabs = [
    { key: 'hotels', label: 'Hotels', icon: Hotel },
    { key: 'esims', label: 'eSIMs', icon: Smartphone },
    { key: 'lounges', label: 'Lounges', icon: Plane },
    { key: 'insurance', label: 'Insurance', icon: Shield },
    { key: 'spend', label: 'Spend', icon: Wallet },
    { key: 'rewards', label: 'Rewards', icon: Gift },
  ];

  const Container = embedded ? View : SafeAreaView;

  return (
    <Container
      style={[styles.container, { backgroundColor: colors.background }]}
      {...(embedded ? {} : { edges: ['top'] })}
    >
      {!embedded && (
        <TopBar
          title="Travel & lifestyle"
          showBack
          searchValue={topSearch}
          onSearchChange={setTopSearch}
          searchPlaceholder="Search this page"
          actionIcon={Plane}
          actionLabel="Lounge passes"
          onActionPress={() => setTab('lounges')}
        />
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabRow}>
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <TouchableOpacity key={t.key} onPress={() => setTab(t.key)}
              style={[styles.tabChip, { backgroundColor: tab === t.key ? colors.primary : colors.card, borderColor: colors.border }]}>
              <Icon size={14} color={tab === t.key ? '#fff' : colors.text} />
              <Text style={{ color: tab === t.key ? '#fff' : colors.text, fontSize: 12, fontWeight: '600' }}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.content}>
        {loading && <ActivityIndicator />}
        {tab === 'hotels' && (
          <View style={styles.section}>
            <View style={styles.searchRow}>
              <TextInput style={[styles.input, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border }]} placeholder="City or country" value={city} onChangeText={setCity} placeholderTextColor={colors.textMuted} />
              <TouchableOpacity onPress={browseHotels} style={[styles.btn, { backgroundColor: colors.primary }]} disabled={browsing}>
                <Text style={styles.btnText}>{browsing ? 'Searching…' : 'Search'}</Text>
              </TouchableOpacity>
            </View>

            <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>Available hotels ({hotelResults.length})</Text>
            {filteredHotels.slice(0, 12).map((h) => (
              <View key={h.hotel_id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>{h.name}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{h.city}, {h.country} · ★ {Number(h.rating).toFixed(1)}</Text>
                <View style={styles.itemRow}>
                  <Text style={{ color: colors.text, fontWeight: '600' }}>{h.currency} {(h.price_minor / 100).toFixed(2)}</Text>
                  <TouchableOpacity onPress={() => bookHotelItem(h)} style={[styles.smallBtn, { backgroundColor: colors.primary }]}>
                    <Text style={styles.smallBtnText}>Book</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
            {hotelResults.length === 0 && (
              <Text style={[styles.hint, { color: colors.textSecondary }]}>No hotels match that search.</Text>
            )}
            {hotelResults.length > 12 && (
              <Text style={[styles.hint, { color: colors.textMuted }]}>Showing 12 of {hotelResults.length} — search a city to narrow down.</Text>
            )}

            <Text style={[styles.sectionHeading, { color: colors.textSecondary, marginTop: 8 }]}>My bookings</Text>
            {hotels.length === 0 && (
              <Text style={[styles.hint, { color: colors.textSecondary }]}>No hotel bookings yet.</Text>
            )}
            {hotels.map((h) => (
              <View key={h.booking_uid} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>{h.hotel_name}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{h.city}, {h.country} · {h.check_in} → {h.check_out}</Text>
                <Text style={{ color: colors.text, fontWeight: '600', marginTop: 4 }}>{h.currency} {(h.total_minor/100).toFixed(2)} · {h.status}</Text>
              </View>
            ))}
          </View>
        )}
        {tab === 'esims' && (
          <View style={styles.section}>
            <View style={styles.searchRow}>
              <TextInput style={[styles.input, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border }]} placeholder="Country or region" value={esimRegion} onChangeText={setEsimRegion} placeholderTextColor={colors.textMuted} />
              <TouchableOpacity onPress={searchEsimPlans} style={[styles.btn, { backgroundColor: colors.primary }]} disabled={browsing}>
                <Text style={styles.btnText}>{browsing ? 'Searching…' : 'Search'}</Text>
              </TouchableOpacity>
            </View>

            <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>Available eSIM plans ({esimPlans.length})</Text>
            {filteredEsims.slice(0, 12).map((p) => (
              <View key={p.plan_id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>{p.plan_name}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{p.country_region} · {p.data_gb}GB · {p.validity_days} days</Text>
                <View style={styles.itemRow}>
                  <Text style={{ color: colors.text, fontWeight: '600' }}>{p.currency} {(p.price_minor / 100).toFixed(2)}</Text>
                  <TouchableOpacity onPress={() => buyEsimPlan(p)} style={[styles.smallBtn, { backgroundColor: colors.primary }]}>
                    <Text style={styles.smallBtnText}>Buy</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
            {esimPlans.length === 0 && (
              <Text style={[styles.hint, { color: colors.textSecondary }]}>No plans match that search.</Text>
            )}
            {esimPlans.length > 12 && (
              <Text style={[styles.hint, { color: colors.textMuted }]}>Showing 12 of {esimPlans.length} — search a country to narrow down.</Text>
            )}

            <Text style={[styles.sectionHeading, { color: colors.textSecondary, marginTop: 8 }]}>My eSIMs</Text>
            {esims.length === 0 && (
              <Text style={[styles.hint, { color: colors.textSecondary }]}>No eSIMs purchased yet.</Text>
            )}
            {esims.map((e) => (
              <View key={e.esim_uid} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>{e.plan_name}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{e.country_region} · {e.data_gb}GB · {e.validity_days} days</Text>
                <Text style={{ color: colors.text, fontSize: 12, marginTop: 4 }}>Code: {e.activation_code}</Text>
              </View>
            ))}
          </View>
        )}
        {tab === 'lounges' && (
          <View style={styles.section}>
            <View style={styles.searchRow}>
              <TextInput style={[styles.input, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border }]} placeholder="Airport code (e.g. LHR)" value={airport} onChangeText={setAirport} autoCapitalize="characters" placeholderTextColor={colors.textMuted} />
              <TouchableOpacity onPress={searchLoungePasses} style={[styles.btn, { backgroundColor: colors.primary }]} disabled={browsing}>
                <Text style={styles.btnText}>{browsing ? 'Searching…' : 'Search'}</Text>
              </TouchableOpacity>
            </View>

            <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>Available lounges ({loungeResults.length})</Text>
            {filteredLounges.slice(0, 12).map((l) => (
              <View key={l.lounge_id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>{l.lounge_name}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{l.airport} · {l.city}, {l.country}</Text>
                <View style={styles.itemRow}>
                  <Text style={{ color: colors.text, fontWeight: '600' }}>{l.currency} {(l.price_minor / 100).toFixed(2)}</Text>
                  <TouchableOpacity onPress={() => buyLoungePass(l)} style={[styles.smallBtn, { backgroundColor: colors.primary }]}>
                    <Text style={styles.smallBtnText}>Buy pass</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
            {loungeResults.length === 0 && (
              <Text style={[styles.hint, { color: colors.textSecondary }]}>No lounges match that airport.</Text>
            )}
            {loungeResults.length > 12 && (
              <Text style={[styles.hint, { color: colors.textMuted }]}>Showing 12 of {loungeResults.length} — enter an airport code to narrow down.</Text>
            )}

            <Text style={[styles.sectionHeading, { color: colors.textSecondary, marginTop: 8 }]}>My lounge passes</Text>
            {lounges.length === 0 && (
              <Text style={[styles.hint, { color: colors.textSecondary }]}>No lounge passes yet.</Text>
            )}
            {lounges.map((l) => (
              <View key={l.pass_uid} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>{l.lounge_name}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{l.airport} · {l.visit_date}</Text>
                <Text style={{ color: colors.text, fontSize: 12, marginTop: 4 }}>Code: {l.pass_code}</Text>
              </View>
            ))}
          </View>
        )}
        {tab === 'insurance' && (
          <View style={styles.section}>
            <TouchableOpacity onPress={async () => {
              const elig = await travelService.insuranceEligibility();
              if (!elig.success || !elig.data?.eligible) { Alert.alert('Not eligible', 'Upgrade your plan to access travel insurance.'); return; }
              const r = await travelService.purchaseInsurance({ plan: 'Basic Travel', coverage: 'Medical + Trip cancellation', premiumMinor: 5000, currency: 'USD', startDate: '2026-12-01', endDate: '2027-01-01' });
              Alert.alert(r.success ? 'Purchased' : 'Failed', r.message);
              loadAll();
            }} style={[styles.btn, { backgroundColor: colors.primary, alignSelf: 'flex-start' }]}>
              <Text style={styles.btnText}>Buy sample policy</Text>
            </TouchableOpacity>
            {policies.map((p) => (
              <View key={p.policy_uid} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>{p.plan}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{p.start_date} → {p.end_date} · {p.status}</Text>
              </View>
            ))}
            <Text style={[styles.cardTitle, { color: colors.text, marginTop: 8 }]}>Available plans ({plans.length})</Text>
            {plans.map((pl) => (
              <View key={pl.plan_id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>{pl.plan}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{pl.provider} · {pl.region}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{pl.coverage_summary}</Text>
                <Text style={{ color: colors.text, fontWeight: '600', marginTop: 4 }}>{pl.currency} {(pl.premium_minor / 100).toFixed(2)}</Text>
                <TouchableOpacity onPress={() => buyPlan(pl)} style={[styles.btn, { backgroundColor: colors.primary, alignSelf: 'flex-start', marginTop: 6 }]}>
                  <Text style={styles.btnText}>Buy plan</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}
        {tab === 'spend' && (
          <View style={styles.section}>
            <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>Travel spend</Text>
            {spend.length === 0 && (
              <Text style={[styles.hint, { color: colors.textSecondary }]}>
                No travel spend yet. Hotel, eSIM, lounge and insurance purchases appear here.
              </Text>
            )}
            {spend.map((s, i) => (
              <View key={i} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>{s.category} · {s.country || '—'}</Text>
                <Text style={{ color: colors.text, fontWeight: '600' }}>{s.currency} {(s.total_minor/100).toFixed(2)} ({s.cnt} txns)</Text>
              </View>
            ))}
          </View>
        )}
        {tab === 'rewards' && (
          <View style={styles.section}>
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Rewards Balance</Text>
              <Text style={{ color: colors.text }}>Points: {rewards?.points_balance ?? 0}</Text>
              <Text style={{ color: colors.text }}>Cashback: {((rewards?.cashback_balance_minor ?? 0)/100).toFixed(2)} {rewards?.cashback_currency}</Text>
            </View>
            <TouchableOpacity onPress={async () => {
              const r = await rewardsService.redeem(100);
              Alert.alert(r.success ? 'Redeemed' : 'Failed', r.message);
              loadAll();
            }} style={[styles.btn, { backgroundColor: colors.primary, alignSelf: 'flex-start', marginTop: 8 }]}>
              <Text style={styles.btnText}>Redeem 100 points</Text>
            </TouchableOpacity>
            <Text style={[styles.cardTitle, { color: colors.text, marginTop: 8 }]}>Reward offers ({offers.length})</Text>
            {offers.map((o) => (
              <View key={o.offer_id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>{o.title}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{o.partner} · {o.category} · {o.country}</Text>
                <Text style={{ color: colors.text, fontWeight: '600', marginTop: 4 }}>{o.points_cost} points · {o.currency} {(o.cashback_minor / 100).toFixed(2)} cashback</Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </Container>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 20, paddingVertical: 12 },
  backBtn: { marginLeft: -6, padding: 2 },
  title: { fontSize: 24, fontWeight: '700' },
  tabRow: { paddingHorizontal: 16, marginBottom: 8 },
  tabChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, marginRight: 8 },
  content: { paddingHorizontal: 20, paddingBottom: 32, gap: 12 },
  section: { gap: 12 },
  searchRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, height: 44, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 14 },
  btn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12 },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  card: { padding: 14, borderRadius: 16, borderWidth: 1, gap: 4 },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  sectionHeading: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  smallBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  smallBtnText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  hint: { fontSize: 12, lineHeight: 17 },
});
