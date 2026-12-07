import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme } from '../context/ThemeContext';

/** Row of page feature shortcuts (icon + label). */
export default function FeatureGrid({ items = [], onPress, columns = 4 }) {
  const { colors } = useTheme();

  return (
    <View style={styles.container}>
      {items.map((item) => {
        const Icon = item.icon;
        const width = `${100 / columns}%`;
        return (
          <TouchableOpacity
            key={item.id}
            style={[styles.item, { width }]}
            onPress={() => onPress?.(item.id)}
            activeOpacity={0.7}
          >
            <View
              style={[styles.iconCircle, { backgroundColor: colors.primaryLight, borderColor: colors.border }]}
            >
              <Icon size={21} color={colors.primary} />
            </View>
            <Text style={[styles.label, { color: colors.text }]} numberOfLines={1}>
              {item.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 14,
    marginHorizontal: 20,
    marginBottom: 22,
  },
  item: {
    alignItems: 'center',
    gap: 7,
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
});
