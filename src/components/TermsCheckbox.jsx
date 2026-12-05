import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Check } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';

export default function TermsCheckbox({ checked, onToggle, error = false, style }) {
  const { colors } = useTheme();
  const router = useRouter();

  return (
    <View style={style}>
      <View style={styles.row}>
        <TouchableOpacity
          onPress={onToggle}
          activeOpacity={0.7}
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
          accessibilityLabel="I accept the Terms and Conditions"
          style={styles.hitArea}
        >
          <View
            style={[
              styles.box,
              {
                borderColor: checked ? colors.primary : error ? colors.danger : colors.border,
                backgroundColor: checked ? colors.primary : 'transparent',
              },
            ]}
          >
            {checked ? <Check size={12} color="#FFFFFF" strokeWidth={3.5} /> : null}
          </View>
        </TouchableOpacity>

        <Text style={[styles.text, { color: colors.textSecondary }]}>
          <Text style={[styles.tappable, { color: colors.text }]} onPress={onToggle}>
            I accept the{' '}
          </Text>
          <Text
            style={[styles.tappable, styles.link, { color: colors.primary }]}
            onPress={() => router.push('/(auth)/terms')}
          >
            Terms &amp; Conditions
          </Text>
        </Text>
      </View>

      {error && !checked ? (
        <Text style={[styles.error, { color: colors.danger }]}>
          Please accept the Terms &amp; Conditions to continue.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  hitArea: {
    paddingTop: 1,
  },
  box: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },
  tappable: {
    fontSize: 13,
  },
  link: {
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  error: {
    marginTop: 6,
    marginLeft: 30,
    fontSize: 12,
    fontWeight: '500',
  },
});
