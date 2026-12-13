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
import { Phone, MessageCircle, History, Plus, Headset, UserRound } from 'lucide-react-native';
import { supportService } from '../services/supportService';
import TopBar from '../components/TopBar';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatChatDate(value) {
  if (!value) return '';
  const date = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 16);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${hours}:${minutes}`;
}

export default function SupportScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef(null);

  const [chatUid, setChatUid] = useState(null);
  const [messages, setMessages] = useState([]);
  const [chats, setChats] = useState([]);
  const [topics, setTopics] = useState([]);
  const [contact, setContact] = useState({ phone: '', whatsapp: '' });
  const [showChats, setShowChats] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [agentMode, setAgentMode] = useState(false);
  const [agentBusy, setAgentBusy] = useState(false);
  const lastIdRef = useRef(0);

  function trackIds(list) {
    (list || []).forEach((m) => {
      if (m.id) lastIdRef.current = Math.max(lastIdRef.current, m.id);
    });
  }

  function appendNew(list) {
    if (!Array.isArray(list) || list.length === 0) return;
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.message_uid));
      const fresh = list.filter((m) => m.message_uid && !seen.has(m.message_uid));
      if (!fresh.length) return prev;
      // A message typed here shows at once, before the server answers. Drop the
      // local copy when the saved copy arrives, so it never shows twice.
      const kept = prev.filter(
        (p) =>
          p.message_uid ||
          !fresh.some(
            (f) => f.sender === p.sender && String(f.content).trim() === String(p.content).trim()
          )
      );
      return [...kept, ...fresh];
    });
    trackIds(list);
  }

  async function refreshChats() {
    const res = await supportService.listChats();
    if (res?.success) setChats(res.data?.chats || []);
  }

  async function openChat(uid) {
    const res = await supportService.getHistory(uid);
    if (res?.success) {
      setChatUid(uid);
      const list = res.data?.messages || [];
      setMessages(list);
      setAgentMode(Boolean(res.data?.agentMode));
      lastIdRef.current = 0;
      trackIds(list);
      setShowChats(false);
    } else if (!res?.isNetworkError) {
      Alert.alert('Error', res?.message || 'Could not load this chat.');
    }
  }

  async function startNewChat() {
    const res = await supportService.createChat();
    if (res?.success) {
      const greeting = res.data?.message;
      setChatUid(res.data?.chatUid || null);
      setMessages(greeting ? [greeting] : []);
      setAgentMode(false);
      lastIdRef.current = 0;
      setShowChats(false);
      refreshChats();
    } else {
      Alert.alert('Error', res?.message || 'Could not start a chat. Please try again.');
    }
  }

  // Load contacts, topics and the saved chats. The newest chat is resumed, so
  // nothing the user wrote in an earlier session is lost.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [phoneRes, topicRes, listRes] = await Promise.all([
        supportService.getPhone(),
        supportService.getTopics(),
        supportService.listChats(),
      ]);
      if (cancelled) return;

      if (phoneRes?.success) {
        setContact({
          phone: phoneRes.data?.phone || '',
          whatsapp: phoneRes.data?.whatsapp || '',
        });
      }
      if (topicRes?.success) setTopics(topicRes.data?.topics || []);

      const saved = listRes?.success ? listRes.data?.chats || [] : [];
      setChats(saved);

      if (saved.length > 0) {
        await openChat(saved[0].chatUid);
      } else {
        await startNewChat();
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
    // Runs once on mount: the helpers are stable enough and must not re-trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  async function send(text, topicId) {
    const trimmed = String(text || '').trim();
    if (!trimmed || !chatUid || sending) return;
    setInput('');
    setMessages((m) => [...m, { sender: 'user', content: trimmed }]);
    setSending(true);
    const res = await supportService.sendMessage(chatUid, trimmed, topicId);
    setSending(false);
    const saved = res?.data?.message;
    if (saved?.message_uid) {
      // Give the bubble that is already on screen the saved id, so the poll
      // knows it and does not add a second copy.
      setMessages((m) =>
        m.map((x) =>
          !x.message_uid && x.sender === 'user' && String(x.content).trim() === trimmed
            ? { ...x, ...saved, sender: 'user' }
            : x
        )
      );
      lastIdRef.current = Math.max(lastIdRef.current, Number(saved.id) || 0);
    }
    if (res?.success && (res.data?.agentMode || agentMode)) {
      // A human answers in the admin panel. The poll below picks it up.
      if (res.data?.escalated) setAgentMode(true);
      refreshChats();
      return;
    }
    if (res?.success) {
      setMessages((m) => [
        ...m,
        {
          sender: 'assistant',
          content: res.data?.reply,
          topic: res.data?.topic || null,
          options: res.data?.options || [],
        },
      ]);
      if (res.data?.escalated) {
        Alert.alert(
          'Human agent',
          `A human agent will assist you. Call ${res.data?.phone || contact.phone} or send a WhatsApp message.`
        );
      }
      refreshChats();
    } else {
      Alert.alert('Error', res?.message || 'Message failed. Please try again.');
    }
  }

  async function requestLiveAgent() {
    if (!chatUid || agentBusy) return;
    setAgentBusy(true);
    const res = await supportService.requestLiveAgent(chatUid);
    setAgentBusy(false);
    if (res?.success) {
      setAgentMode(true);
      const history = await supportService.getHistory(chatUid, lastIdRef.current);
      if (history?.success) appendNew(history.data?.messages);
      refreshChats();
    } else {
      Alert.alert('Live chat', res?.message || 'Could not start the live chat. Please try again.');
    }
  }

  // Live chat poll: while a human is on the chat, ask for new messages every
  // 2.5 seconds so replies show up almost at once.
  useEffect(() => {
    if (!agentMode || !chatUid) return undefined;
    let stopped = false;
    const tick = async () => {
      const res = await supportService.getHistory(chatUid, lastIdRef.current);
      if (!stopped && res?.success) {
        appendNew(res.data?.messages);
        if (res.data?.agentMode === false) setAgentMode(false);
      }
    };
    const timer = setInterval(tick, 2500);
    tick();
    return () => {
      stopped = true;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentMode, chatUid]);

  function callSupport() {
    const number = String(contact.phone || '').replace(/[^\d+]/g, '');
    if (number) {
      Linking.openURL(`tel:${number}`);
    } else {
      Alert.alert('Support', 'Support phone number is not available yet.');
    }
  }

  function openWhatsApp() {
    const digits = String(contact.whatsapp || contact.phone || '').replace(/[^\d]/g, '');
    if (digits) {
      Linking.openURL(`https://wa.me/${digits}`);
    } else {
      Alert.alert('Support', 'WhatsApp number is not available yet.');
    }
  }

  const supportTerm = search.trim().toLowerCase();
  const visibleMessages = supportTerm
    ? messages.filter((m) => String(m.content || '').toLowerCase().includes(supportTerm))
    : messages;

  let lastAssistantIndex = -1;
  visibleMessages.forEach((m, i) => {
    if (m.sender !== 'user') lastAssistantIndex = i;
  });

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
          searchPlaceholder="Search this chat"
          actionIcon={Phone}
          actionLabel="Call support"
          onActionPress={callSupport}
        />

        <View style={styles.contactRow}>
          <TouchableOpacity
            style={[styles.contactPill, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={callSupport}
            activeOpacity={0.8}
          >
            <Phone size={14} color={colors.primary} />
            <Text style={[styles.contactText, { color: colors.text }]}>
              {contact.phone || 'Call support'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.contactPill, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={openWhatsApp}
            activeOpacity={0.8}
          >
            <MessageCircle size={14} color={colors.primary} />
            <Text style={[styles.contactText, { color: colors.text }]}>WhatsApp</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.toolbar}>
          <TouchableOpacity
            style={[styles.toolBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={startNewChat}
            activeOpacity={0.8}
          >
            <Plus size={14} color={colors.text} />
            <Text style={[styles.toolText, { color: colors.text }]}>New chat</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.toolBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => setShowChats((v) => !v)}
            activeOpacity={0.8}
          >
            <History size={14} color={colors.text} />
            <Text style={[styles.toolText, { color: colors.text }]}>
              {showChats ? 'Hide chats' : `Past chats${chats.length ? ` (${chats.length})` : ''}`}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.toolBtn,
              styles.agentBtn,
              {
                backgroundColor: agentMode ? colors.primary : colors.primary + '22',
                borderColor: colors.primary,
              },
            ]}
            onPress={requestLiveAgent}
            disabled={!chatUid || agentBusy || agentMode}
            activeOpacity={0.8}
          >
            <Headset size={14} color={agentMode ? '#fff' : colors.primary} />
            <Text style={[styles.toolText, { color: agentMode ? '#fff' : colors.primary }]}>
              {agentMode ? 'Live agent' : agentBusy ? 'Connecting…' : 'Live agent'}
            </Text>
          </TouchableOpacity>
        </View>

        {agentMode ? (
          <View style={[styles.agentBanner, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <UserRound size={14} color={colors.primary} />
            <Text style={[styles.agentBannerText, { color: colors.textSecondary }]}>
              You are chatting with a live support agent.
            </Text>
          </View>
        ) : null}


        {showChats ? (
          <ScrollView contentContainerStyle={styles.chatList} keyboardShouldPersistTaps="handled">
            <Text style={[styles.chatListHint, { color: colors.textSecondary }]}>
              Your chats are saved. Open an earlier chat to continue it.
            </Text>
            {chats.length === 0 ? (
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                No saved chats yet.
              </Text>
            ) : null}
            {chats.map((chat) => {
              const active = chat.chatUid === chatUid;
              return (
                <TouchableOpacity
                  key={chat.chatUid}
                  style={[
                    styles.chatRow,
                    {
                      backgroundColor: colors.card,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                  onPress={() => openChat(chat.chatUid)}
                  activeOpacity={0.8}
                >
                  <View style={styles.chatRowText}>
                    <Text style={[styles.chatRowTitle, { color: colors.text }]} numberOfLines={1}>
                      {chat.lastMessage || 'New chat'}
                    </Text>
                    <Text style={[styles.chatRowMeta, { color: colors.textSecondary }]}>
                      {formatChatDate(chat.updatedAt)}
                      {chat.messageCount ? ` · ${chat.messageCount} messages` : ''}
                      {chat.status === 'escalated' ? ' · escalated' : ''}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        ) : (
          <ScrollView
            ref={scrollRef}
            style={styles.container}
            contentContainerStyle={styles.messages}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
          >
            {loading ? <ActivityIndicator style={styles.loader} /> : null}

            {visibleMessages.map((m, i) => {
              if (m.sender === 'system') {
                return (
                  <View key={m.message_uid || `s-${i}`} style={styles.systemRow}>
                    <Text style={[styles.systemText, { color: colors.textSecondary }]}>{m.content}</Text>
                  </View>
                );
              }
              const isUser = m.sender === 'user';
              const showCatalog =
                !isUser &&
                i === lastAssistantIndex &&
                Array.isArray(m.options) &&
                m.options.length > 0;
              return (
                <View key={m.message_uid || `${isUser ? 'u' : 'a'}-${i}`} style={styles.messageGroup}>
                  <View
                    style={[
                      styles.bubble,
                      isUser ? styles.userBubble : styles.aiBubble,
                      { backgroundColor: isUser ? colors.primary : colors.card },
                    ]}
                  >
                    <Text style={{ color: isUser ? '#fff' : colors.text }}>{m.content}</Text>
                  </View>

                  {!isUser && m.agent ? (
                    <Text style={[styles.agentLabel, { color: colors.textSecondary }]}>Support agent</Text>
                  ) : null}

                  {showCatalog ? (
                    <View style={styles.catalog}>
                      {m.options.map((option) => (
                        <TouchableOpacity
                          key={option.id || option.label}
                          style={[
                            styles.catalogBtn,
                            { backgroundColor: colors.cardSecondary, borderColor: colors.border },
                          ]}
                          onPress={() => send(option.prompt || option.label, option.topic)}
                          disabled={sending}
                          activeOpacity={0.8}
                        >
                          <Text style={[styles.catalogText, { color: colors.text }]}>
                            {option.label}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            })}

            {sending ? <ActivityIndicator style={styles.aiBubble} /> : null}
          </ScrollView>
        )}

        {topics.length > 0 && !showChats && !agentMode ? (
          <View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
              keyboardShouldPersistTaps="handled"
            >
              {topics.map((topic) => (
                <TouchableOpacity
                  key={topic.id}
                  style={[styles.chip, { backgroundColor: colors.card, borderColor: colors.border }]}
                  onPress={() => send(`I need help with ${String(topic.label).toLowerCase()}.`, topic.id)}
                  disabled={!chatUid || sending}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.chipText, { color: colors.text }]}>{topic.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        ) : null}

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
            onSubmitEditing={() => send(input)}
            blurOnSubmit={false}
          />
          <TouchableOpacity
            onPress={() => send(input)}
            disabled={!input.trim() || !chatUid || sending}
            style={[styles.sendBtn, { backgroundColor: colors.primary, opacity: !input.trim() || !chatUid || sending ? 0.5 : 1 }]}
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
  loader: { marginTop: 16 },
  messages: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 8 },
  messageGroup: { gap: 6 },
  bubble: { padding: 12, borderRadius: 14, maxWidth: '80%' },
  userBubble: { alignSelf: 'flex-end' },
  aiBubble: { alignSelf: 'flex-start' },
  catalog: { gap: 6, maxWidth: '92%' },
  catalogBtn: { borderWidth: 1, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12 },
  catalogText: { fontSize: 13, fontWeight: '600' },
  contactRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 6 },
  contactPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  contactText: { fontSize: 12, fontWeight: '600' },
  toolbar: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  toolText: { fontSize: 12, fontWeight: '600' },
  chatList: { paddingHorizontal: 16, paddingBottom: 16, gap: 8 },
  chatListHint: { fontSize: 12, marginBottom: 4 },
  emptyText: { fontSize: 13 },
  chatRow: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  chatRowText: { gap: 2 },
  chatRowTitle: { fontSize: 13, fontWeight: '600' },
  chatRowMeta: { fontSize: 11 },
  agentBtn: { marginLeft: 'auto' },
  agentBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: 16,
    marginBottom: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderRadius: 10,
  },
  agentBannerText: { fontSize: 12, flex: 1 },
  systemRow: { alignItems: 'center', paddingVertical: 4 },
  systemText: { fontSize: 11, textAlign: 'center' },
  agentLabel: { fontSize: 10, fontWeight: '600', marginBottom: 2 },
  chipRow: { gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { fontSize: 12, fontWeight: '600' },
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
