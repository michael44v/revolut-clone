import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Image } from 'react-native';
import { Search, X, BarChart3, ChevronLeft } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import ProfileSidebar from './ProfileSidebar';

/**
 * Fixed app top bar, rendered at the top of every screen:
 *   avatar (animates the profile sidebar) · page search · analytics · page action.
 */
export default function TopBar({
  title,
  showBack = false,
  searchValue = '',
  onSearchChange,
  searchPlaceholder = 'Search',
  actionIcon: ActionIcon,
  onActionPress,
  actionLabel = 'Page action',
}) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const router = useRouter();
  const [sidebarVisible, setSidebarVisible] = useState(false);
  const [localSearch, setLocalSearch] = useState('');

  const value = onSearchChange ? searchValue : localSearch;
  const handleChange = onSearchChange || setLocalSearch;
  const initial = String(user?.name || 'A').charAt(0).toUpperCase();

  return (
    <>
      <View
        style={[
          styles.bar,
          { backgroundColor: colors.background, borderBottomColor: colors.borderSubtle },
        ]}
      >
        <View style={styles.row}>
          <TouchableOpacity
            style={[styles.avatarBtn, { backgroundColor: colors.primary }]}
            onPress={() => setSidebarVisible(true)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Open profile menu"
          >
            {user?.avatar ? (
              <Image source={{ uri: user.avatar }} style={styles.avatarImage} />
            ) : (
              <Text style={styles.avatarInitial}>{initial}</Text>
            )}
          </TouchableOpacity>

          <View
            style={[
              styles.searchField,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Search size={16} color={colors.textSecondary} />
            <TextInput
              style={[styles.searchInput, { color: colors.text }]}
              value={value}
              onChangeText={handleChange}
              placeholder={searchPlaceholder}
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
            />
            {value ? (
              <TouchableOpacity
                onPress={() => handleChange('')}
                hitSlop={8}
                accessibilityLabel="Clear search"
              >
                <X size={15} color={colors.textSecondary} />
              </TouchableOpacity>
            ) : null}
          </View>

          <TouchableOpacity
            style={[styles.iconBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.push('/analytics')}
            accessibilityLabel="Analytics"
            activeOpacity={0.8}
          >
            <BarChart3 size={18} color={colors.text} />
          </TouchableOpacity>

          {ActionIcon ? (
            <TouchableOpacity
              style={[
                styles.iconBtn,
                { backgroundColor: colors.primaryLight, borderColor: colors.primaryLight },
              ]}
              onPress={onActionPress}
              accessibilityLabel={actionLabel}
              activeOpacity={0.8}
            >
              <ActionIcon size={18} color={colors.primary} />
            </TouchableOpacity>
          ) : null}
        </View>

        {title ? (
          <View style={styles.titleRow}>
            {showBack ? (
              <TouchableOpacity
                onPress={() => router.back()}
                hitSlop={10}
                style={styles.backBtn}
                accessibilityLabel="Back"
              >
                <ChevronLeft size={22} color={colors.text} />
              </TouchableOpacity>
            ) : null}
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
              {title}
            </Text>
          </View>
        ) : null}
      </View>

      <ProfileSidebar visible={sidebarVisible} onClose={() => setSidebarVisible(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  avatarBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  avatarInitial: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  searchField: {
    flex: 1,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 7,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 0,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 10,
  },
  backBtn: {
    marginLeft: -4,
    padding: 2,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
    flex: 1,
  },
});
