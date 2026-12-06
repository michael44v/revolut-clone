import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Home, CreditCard, User, Menu } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';

const VISIBLE_TABS = ['index', 'wallet', 'profile', 'more'];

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
      {state.routes.filter((route) => VISIBLE_TABS.includes(route.name)).map((route) => {
        const { options } = descriptors[route.key];
        const isFocused = state.routes[state.index]?.key === route.key;

        const onPress = () => {
          if (!isFocused) {
            router.navigate(route.name === 'index' ? '/(tabs)' : `/(tabs)/${route.name}`);
          }
        };

        const activeColor = colors.primary;
        const inactiveColor = colors.textSecondary;
        const iconSize = 22;

        let IconComponent = Home;
        if (route.name === 'wallet') IconComponent = CreditCard;
        if (route.name === 'profile') IconComponent = User;
        if (route.name === 'more') IconComponent = Menu;

        const label = options.tabBarLabel || route.name;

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
                size={iconSize}
                color={isFocused ? activeColor : inactiveColor}
                strokeWidth={isFocused ? 2.4 : 1.8}
              />
            </View>
            <Text
              style={[
                styles.tabLabel,
                {
                  color: isFocused ? activeColor : inactiveColor,
                  fontWeight: isFocused ? '600' : '500',
                },
              ]}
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
      <Tabs.Screen
        name="index"
        options={{
          tabBarLabel: 'Home',
        }}
      />
      <Tabs.Screen
        name="wallet"
        options={{
          tabBarLabel: 'Wallet',
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          tabBarLabel: 'Profile',
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          tabBarLabel: 'More',
        }}
      />
      <Tabs.Screen
        name="cards"
        options={{
          href: null,
          tabBarLabel: 'Cards',
        }}
      />
      <Tabs.Screen
        name="payments"
        options={{
          href: null,
          tabBarLabel: 'Payments',
        }}
      />
      <Tabs.Screen
        name="analytics"
        options={{
          href: null,
          tabBarLabel: 'Analytics',
        }}
      />
      <Tabs.Screen
        name="trade"
        options={{
          href: null,
          tabBarLabel: 'Trade',
        }}
      />
      <Tabs.Screen
        name="travel"
        options={{
          href: null,
          tabBarLabel: 'Travel',
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          href: null,
          tabBarLabel: 'History',
        }}
      />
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
    fontSize: 11,
    marginTop: 2,
  },
});
