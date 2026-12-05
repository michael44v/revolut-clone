import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';

const LAST_UPDATED = 'Last updated: December 2026';

// ---------------------------------------------------------------------------
// EDIT THE TERMS CONTENT HERE.
// Each item is one section of the page: a title and its paragraph(s).
// Add, remove or reorder sections freely — the page renders them in order.
// ---------------------------------------------------------------------------
const TERMS_SECTIONS = [
  {
    title: '1. About this app',
    body: 'Placeholder text. Write the introduction to your terms here, describing what the app is and who may use it.',
  },
  {
    title: '2. Simulation notice',
    body: 'Placeholder text. Explain that this is a simulation environment, that no real money is held or transferred, and that balances and cards are for demonstration only.',
  },
  {
    title: '3. Your account',
    body: 'Placeholder text. Cover account registration, the accuracy of the information you provide, keeping your credentials secure and your responsibility for activity on your account.',
  },
  {
    title: '4. Acceptable use',
    body: 'Placeholder text. List what users may and may not do with the app.',
  },
  {
    title: '5. Personal data',
    body: 'Placeholder text. Describe what data is collected, why it is collected, and how it is stored and used.',
  },
  {
    title: '6. Changes to these terms',
    body: 'Placeholder text. Explain how and when these terms may be updated, and what happens when they are.',
  },
  {
    title: '7. Contact',
    body: 'Placeholder text. Add your contact details for questions about these terms.',
  },
];

export default function TermsScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={[styles.backButton, { backgroundColor: colors.card, borderColor: colors.border }]}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <ArrowLeft size={20} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.title, { color: colors.text }]}>Terms &amp; Conditions</Text>
          <Text style={[styles.updated, { color: colors.textMuted }]}>{LAST_UPDATED}</Text>
        </View>

        {TERMS_SECTIONS.map((section) => (
          <View key={section.title} style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>{section.title}</Text>
            <Text style={[styles.sectionBody, { color: colors.textSecondary }]}>
              {section.body}
            </Text>
          </View>
        ))}

        <Text style={[styles.footerNote, { color: colors.textMuted }]}>
          By creating an account you confirm that you have read and agree to these terms.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingBottom: 40,
  },
  header: {
    paddingTop: 12,
    marginBottom: 20,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginBottom: 20,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  updated: {
    fontSize: 13,
  },
  section: {
    marginBottom: 20,
    gap: 6,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  sectionBody: {
    fontSize: 14,
    lineHeight: 21,
  },
  footerNote: {
    fontSize: 12,
    lineHeight: 18,
    marginTop: 8,
  },
});
