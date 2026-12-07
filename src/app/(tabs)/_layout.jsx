import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TrendingUp, CreditCard } from 'lucide-react-native';
import { RevolutMark, BitcoinMark, RevPointsMark } from '../../components/TabIcons';
import { useTheme } from '../../context/ThemeContext';

const TAB_META = {
  index: { label: 'Home', icon: RevolutMark },
  invest: { label: 'Invest', icon: TrendingUp },
  payments: { label: 'Payments', icon: CreditCard },
  crypto: { label: 'Crypto', icon: BitcoinMark },
  rewards: { label: 'RevPoints', icon: RevPointsMark },
};

const VISIBLE_TABS = Object.keys(TAB_META);

function CustomTabBar({ state, descriptors }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  return (
    <View
      style={[
        styles.tabBar,
        {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.tabBarBorder,
          paddingBottom: Math.max(insets.bottom, 12),
        },
      ]}
    >
      {state.routes
        .filter((route) => VISIBLE_TABS.includes(route.name))
        .map((route) => {
          const { options } = descriptors[route.key];
          const isFocused = state.routes[state.index]?.key === route.key;
          const meta = TAB_META[route.name];
          const IconComponent = meta.icon;

          const onPress = () => {
            if (!isFocused) {
              router.navigate(route.name === 'index' ? '/(tabs)' : `/(tabs)/${route.name}`);
            }
          };

          const activeColor = colors.primary;
          const inactiveColor = colors.textSecondary;
          const label = options.tabBarLabel || meta.label;

          return (
            <TouchableOpacity
              key={route.key}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={label}
              onPress={onPress}
              activeOpacity={0.7}
              style={styles.tabButton}
            >
              <View style={[styles.iconWrapper, isFocused && { backgroundColor: colors.primaryLight }]}>
                <IconComponent
                  size={21}
                  color={isFocused ? activeColor : inactiveColor}
                  strokeWidth={isFocused ? 2.4 : 1.8}
                />
              </View>
              <Text
                style={[
                  styles.tabLabel,
                  {
                    color: isFocused ? activeColor : inactiveColor,
                    fontWeight: isFocused ? '700' : '500',
                  },
                ]}
                numberOfLines={1}
              >
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
    </View>
  );
}

export default function TabLayout() {
  return (
    <Tabs
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tabs.Screen name="index" options={{ tabBarLabel: 'Home' }} />
      <Tabs.Screen name="invest" options={{ tabBarLabel: 'Invest' }} />
      <Tabs.Screen name="payments" options={{ tabBarLabel: 'Payments' }} />
      <Tabs.Screen name="crypto" options={{ tabBarLabel: 'Crypto' }} />
      <Tabs.Screen name="rewards" options={{ tabBarLabel: 'RevPoints' }} />
      {/* Kept out of the custom tab bar by VISIBLE_TABS above. They must stay
          routable (no href: null) so links like /profile actually resolve. */}
      <Tabs.Screen name="profile" options={{ tabBarLabel: 'Profile' }} />
      <Tabs.Screen name="cards" options={{ tabBarLabel: 'Cards' }} />
      <Tabs.Screen name="more" options={{ tabBarLabel: 'More' }} />
      <Tabs.Screen name="wallet" options={{ tabBarLabel: 'Wallet' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 8,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -2 },
        shadowOpacity: 0.05,
        shadowRadius: 4,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  iconWrapper: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: {
    fontSize: 10.5,
    marginTop: 2,
  },
});
