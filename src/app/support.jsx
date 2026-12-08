import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Linking,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { Phone } from 'lucide-react-native';
import { supportService } from '../services/supportService';
import TopBar from '../components/TopBar';

export default function SupportScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef(null);
  const [chatUid, setChatUid] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [phone, setPhone] = useState('');
  const [search, setSearch] = useState('');
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    (async () => {
      const p = await supportService.getPhone();
      if (p?.success) setPhone(p.data?.phone || '');
      const c = await supportService.createChat();
      if (c?.success) setChatUid(c.data?.chatUid);
    })();
  }, []);

  // Track keyboard so the latest message stays visible and the bottom inset is dropped while typing
  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvt, () => {
      setKeyboardOpen(true);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    });
    const hideSub = Keyboard.addListener(hideEvt, () => setKeyboardOpen(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  async function send() {
    if (!input.trim() || !chatUid) return;
    const text = input.trim();
    setInput('');
    setMessages((m) => [...m, { sender: 'user', content: text }]);
    setSending(true);
    const res = await supportService.sendMessage(chatUid, text);
    setSending(false);
    if (res?.success) {
      setMessages((m) => [...m, { sender: 'assistant', content: res.data?.reply }]);
      if (res.data?.escalated) {
        Alert.alert('Escalated', `A human agent will assist you. Call ${res.data?.phone || phone}.`);
      }
    } else {
      Alert.alert('Error', res?.message || 'Failed');
    }
  }

  function callSupport() {
    if (phone && phone !== '<TO BE ADDED>') {
      Linking.openURL(`tel:${phone}`);
    } else {
      Alert.alert('Support', 'Support phone number not configured yet.');
    }
  }

  const supportTerm = search.trim().toLowerCase();
  const visibleMessages = supportTerm
    ? messages.filter((m) => String(m.content || '').toLowerCase().includes(supportTerm))
    : messages;

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <SafeAreaView style={styles.container} edges={['top']}>
        <TopBar
          title="Support"
          showBack
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search this conversation"
          actionIcon={Phone}
          actionLabel="Talk to a human"
          onActionPress={callSupport}
        />
        <ScrollView
          ref={scrollRef}
          style={styles.container}
          contentContainerStyle={styles.messages}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        >
          {visibleMessages.map((m, i) => (
            <View
              key={i}
              style={[
                styles.bubble,
                m.sender === 'user' ? styles.userBubble : styles.aiBubble,
                { backgroundColor: m.sender === 'user' ? colors.primary : colors.card },
              ]}
            >
              <Text style={{ color: m.sender === 'user' ? '#fff' : colors.text }}>{m.content}</Text>
            </View>
          ))}
          {sending && <ActivityIndicator style={styles.aiBubble} />}
        </ScrollView>
        <View
          style={[
            styles.inputRow,
            {
              borderTopColor: colors.border,
              backgroundColor: colors.background,
              paddingBottom: keyboardOpen ? 12 : Math.max(insets.bottom, 12),
            },
          ]}
        >
          <TextInput
            style={[styles.input, { backgroundColor: colors.cardSecondary, color: colors.text, borderColor: colors.border }]}
            value={input}
            onChangeText={setInput}
            placeholder="Type a message..."
            placeholderTextColor={colors.textMuted}
            returnKeyType="send"
            onSubmitEditing={send}
            blurOnSubmit={false}
          />
          <TouchableOpacity
            onPress={send}
            disabled={!input.trim() || sending}
            style={[styles.sendBtn, { backgroundColor: colors.primary, opacity: !input.trim() || sending ? 0.5 : 1 }]}
          >
            <Text style={{ color: '#fff', fontWeight: '600' }}>Send</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  messages: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 8 },
  bubble: { padding: 12, borderRadius: 14, maxWidth: '80%' },
  userBubble: { alignSelf: 'flex-end' },
  aiBubble: { alignSelf: 'flex-start' },
  inputRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingTop: 12,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: { flex: 1, height: 44, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 14 },
  sendBtn: { paddingHorizontal: 16, borderRadius: 12, justifyContent: 'center' },
});