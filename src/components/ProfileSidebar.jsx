import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Image,
  Pressable,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  User,
  CreditCard,
  BarChart3,
  ShieldCheck,
  LifeBuoy,
  Sparkles,
  ChevronRight,
  X,
  LogOut,
  Copy,
  Check,
} from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';

const ITEMS = [
  { key: 'profile', label: 'Profile & settings', icon: User, path: '/(tabs)/profile' },
  { key: 'cards', label: 'My cards', icon: CreditCard, path: '/(tabs)/cards' },
  { key: 'analytics', label: 'Analytics', icon: BarChart3, path: '/analytics' },
  { key: 'kyc', label: 'Identity verification', icon: ShieldCheck, path: '/kyc' },
  { key: 'support', label: 'Support', icon: LifeBuoy, path: '/support' },
  { key: 'more', label: 'More features', icon: Sparkles, path: '/(tabs)/more' },
];

/** Animated drawer opened from the top-bar avatar; leads into the profile page. */
export default function ProfileSidebar({ visible, onClose }) {
  const { colors } = useTheme();
  const { user, isDemoUser, logout } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const drawerWidth = Math.min(340, Math.round(width * 0.84));
  const [slide] = useState(() => new Animated.Value(-drawerWidth));
  const [fade] = useState(() => new Animated.Value(0));
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!visible) return;
    slide.setValue(-drawerWidth);
    fade.setValue(0);
    Animated.parallel([
      Animated.timing(slide, { toValue: 0, duration: 260, useNativeDriver: true }),
      Animated.timing(fade, { toValue: 1, duration: 200, useNativeDriver: true }),
    ]).start();
  }, [visible, drawerWidth, slide, fade]);

  const close = (after) => {
    Animated.parallel([
      Animated.timing(slide, { toValue: -drawerWidth, duration: 190, useNativeDriver: true }),
      Animated.timing(fade, { toValue: 0, duration: 160, useNativeDriver: true }),
    ]).start(() => {
      onClose?.();
      after?.();
    });
  };

  // Navigate first, then dismiss: pushing from the drawer's close callback
  // could fire while the modal was still animating out and the screen never
  // changed.
  const go = (path) => {
    onClose?.();
    router.push(path);
  };

  const handleLogout = () => {
    close(async () => {
      await logout();
      router.replace('/(auth)/welcome');
    });
  };

  const name = user?.name || 'Alex Rivera';
  const email = user?.email || 'alex.rivera@example.com';
  const initial = name.charAt(0).toUpperCase();
  const tag = user?.tag || '';

  const copyTag = async () => {
    if (!tag) return;
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (_e) {}
    try {
      await Clipboard.setStringAsync(tag);
    } catch (_e) {}
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={() => close()}>
      <View style={styles.overlay}>
        <Animated.View
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.modalOverlay, opacity: fade }]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityLabel="Close profile menu" />
        </Animated.View>

        <Animated.View
          style={[
            styles.drawer,
            {
              width: drawerWidth,
              backgroundColor: colors.card,
              borderRightColor: colors.border,
              paddingTop: insets.top + 16,
              paddingBottom: insets.bottom + 16,
              transform: [{ translateX: slide }],
            },
          ]}
        >
          <View style={styles.drawerTop}>
            <Text style={[styles.drawerEyebrow, { color: colors.textSecondary }]}>ACCOUNT</Text>
            <TouchableOpacity onPress={() => close()} hitSlop={10} accessibilityLabel="Close">
              <X size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
            <TouchableOpacity
              style={styles.profileHead}
              onPress={() => go('/(tabs)/profile')}
              activeOpacity={0.8}
            >
              {user?.avatar ? (
                <Image source={{ uri: user.avatar }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatarPlaceholder, { backgroundColor: colors.primary }]}>
                  <Text style={styles.avatarInitial}>{initial}</Text>
                </View>
              )}
              <View style={styles.identity}>
                <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                  {name}
                </Text>
                <Text style={[styles.email, { color: colors.textSecondary }]} numberOfLines={1}>
                  {email}
                </Text>
                <View style={styles.badges}>
                  <View style={[styles.planBadge, { backgroundColor: colors.chip }]}>
                    <Text style={[styles.planText, { color: colors.text }]}>
                      {user?.tier || 'Standard'}
                    </Text>
                  </View>
                  {isDemoUser ? (
                    <View style={[styles.planBadge, { backgroundColor: colors.primaryLight }]}>
                      <Text style={[styles.planText, { color: colors.primary }]}>Demo</Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </TouchableOpacity>

            {tag ? (
              <TouchableOpacity
                style={[styles.tagRow, { backgroundColor: colors.cardSecondary, borderColor: colors.border }]}
                onPress={copyTag}
                activeOpacity={0.8}
                accessibilityLabel={`Copy your tag ${tag}`}
              >
                <View style={styles.tagTextWrap}>
                  <Text style={[styles.tagLabel, { color: colors.textSecondary }]}>YOUR TAG</Text>
                  <Text style={[styles.tagValue, { color: colors.text }]} numberOfLines={1}>
                    {tag}
                  </Text>
                </View>
                <View style={[styles.copyBtn, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  {copied ? (
                    <Check size={14} color={colors.success} />
                  ) : (
                    <Copy size={14} color={colors.primary} />
                  )}
                  <Text style={[styles.copyText, { color: copied ? colors.success : colors.primary }]}>
                    {copied ? 'Copied' : 'Copy'}
                  </Text>
                </View>
              </TouchableOpacity>
            ) : null}

            <View style={styles.menu}>
              {ITEMS.map((item, index) => {
                const Icon = item.icon;
                return (
                  <TouchableOpacity
                    key={item.key}
                    style={[
                      styles.menuRow,
                      index < ITEMS.length - 1 && {
                        borderBottomWidth: 1,
                        borderBottomColor: colors.borderSubtle,
                      },
                    ]}
                    onPress={() => go(item.path)}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.menuIcon, { backgroundColor: colors.cardSecondary }]}>
                      <Icon size={17} color={colors.primary} />
                    </View>
                    <Text style={[styles.menuLabel, { color: colors.text }]}>{item.label}</Text>
                    <ChevronRight size={17} color={colors.textSecondary} />
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              style={[styles.logoutBtn, { backgroundColor: colors.dangerLight }]}
              onPress={handleLogout}
              activeOpacity={0.85}
            >
              <LogOut size={16} color={colors.danger} />
              <Text style={[styles.logoutText, { color: colors.danger }]}>Log out</Text>
            </TouchableOpacity>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
  },
  drawer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRightWidth: 1,
    paddingHorizontal: 18,
    shadowColor: '#000000',
    shadowOffset: { width: 6, height: 0 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 16,
  },
  drawerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  drawerEyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
  },
  scroll: {
    paddingTop: 18,
    paddingBottom: 24,
    gap: 16,
  },
  profileHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
  },
  avatarPlaceholder: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
  },
  identity: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: 16,
    fontWeight: '700',
  },
  email: {
    fontSize: 12,
  },
  badges: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 4,
  },
  planBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  planText: {
    fontSize: 10,
    fontWeight: '700',
  },
  tagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 8,
  },
  tagTextWrap: { flex: 1, gap: 2 },
  tagLabel: { fontSize: 9.5, fontWeight: '700', letterSpacing: 0.8 },
  tagValue: { fontSize: 14, fontWeight: '700' },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  copyText: { fontSize: 11.5, fontWeight: '700' },

  menu: {
    gap: 0,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
  },
  menuIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: 13,
  },
  logoutText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
