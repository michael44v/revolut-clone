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
import { useRouter } from 'expo-router';
import { useTheme } from '../context/ThemeContext';
import {
  Phone,
  MessageCircle,
  History,
  Plus,
  Headset,
  ChevronLeft,
  Send,
  Check,
  CheckCheck,
  Sparkles,
} from 'lucide-react-native';
import { supportService } from '../services/supportService';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad(value) {
  return String(value).padStart(2, '0');
}

// Server times arrive as "YYYY-MM-DD HH:MM:SS" in UTC, or as ISO with a zone.
function toDate(value) {
  if (!value) return null;
  const text = String(value);
  const date = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text)
    ? new Date(text.replace(' ', 'T') + 'Z')
    : new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatTime(value) {
  const date = toDate(value);
  if (!date) return '';
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function dayLabel(value) {
  const date = toDate(value);
  if (!date) return '';
  const now = new Date();
  const same = (a, b) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (same(date, now)) return 'Today';
  const yesterday = new Date(now.getTime() - 86400000);
  if (same(date, yesterday)) return 'Yesterday';
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

function dayKey(value) {
  const date = toDate(value);
  if (!date) return '';
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

// Adds the day divider before the first message of each day.
function withDayDividers(list) {
  let previous = '';
  return (list || []).map((message) => {
    const key = dayKey(message.createdAt);
    const divider = key && key !== previous ? dayLabel(message.createdAt) : '';
    if (key) previous = key;
    return { message, divider };
  });
}

function formatChatDate(value) {
  if (!value) return '';
  const date = toDate(value);
  if (!date) return String(value).slice(0, 16);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function SupportScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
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
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [agentMode, setAgentMode] = useState(false);
  const [agentBusy, setAgentBusy] = useState(false);
  const [agentReadAt, setAgentReadAt] = useState('');
  const [livePrompt, setLivePrompt] = useState(false);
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
      setAgentReadAt(res.data?.agentReadAt || '');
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
      setAgentReadAt('');
      setLivePrompt(false);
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

  // Track keyboard so the latest message stays visible and the bottom inset is
  // dropped while typing.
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
    setMessages((m) => [
      ...m,
      { sender: 'user', content: trimmed, createdAt: new Date().toISOString() },
    ]);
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
          createdAt: new Date().toISOString(),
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
      setLivePrompt(false);
      const history = await supportService.getHistory(chatUid, lastIdRef.current);
      if (history?.success) {
        appendNew(history.data?.messages);
        if (history.data?.agentReadAt) setAgentReadAt(history.data.agentReadAt);
      }
      refreshChats();
    } else {
      Alert.alert('Live chat', res?.message || 'Could not start the live chat. Please try again.');
    }
  }

  // Live chat poll: while a human is on the chat, ask for new messages every
  // 2.5 seconds so replies and read receipts show up almost at once.
  useEffect(() => {
    if (!agentMode || !chatUid) return undefined;
    let stopped = false;
    const tick = async () => {
      const res = await supportService.getHistory(chatUid, lastIdRef.current);
      if (!stopped && res?.success) {
        appendNew(res.data?.messages);
        if (typeof res.data?.agentReadAt === 'string') setAgentReadAt(res.data.agentReadAt);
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

  // The user picked a topic. Offer the live agent right away, so they know a
  // real person can take over the chat.
  function chooseTopic(text, topicId) {
    setLivePrompt(true);
    send(text, topicId);
  }

  function openWhatsApp() {
    const digits = String(contact.whatsapp || contact.phone || '').replace(/[^\d]/g, '');
    if (digits) {
      Linking.openURL(`https://wa.me/${digits}`);
    } else {
      Alert.alert('Support', 'WhatsApp number is not available yet.');
    }
  }

  function isRead(message) {
    if (message.read) return true;
    const at = toDate(message.createdAt);
    const seen = toDate(agentReadAt);
    if (!at || !seen) return false;
    return at.getTime() <= seen.getTime();
  }

  let lastAssistantIndex = -1;
  messages.forEach((m, i) => {
    if (m.sender !== 'user') lastAssistantIndex = i;
  });

  const rows = withDayDividers(messages);

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={() => router.back()}
            accessibilityLabel="Back"
            hitSlop={8}
          >
            <ChevronLeft size={24} color={colors.text} />
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <View style={[styles.headerAvatar, { backgroundColor: colors.primary }]}>
              <Headset size={17} color="#fff" />
            </View>
            <View style={styles.headerText}>
              <Text style={[styles.headerTitle, { color: colors.text }]}>Support</Text>
              <View style={styles.statusRow}>
                <View
                  style={[
                    styles.statusDot,
                    { backgroundColor: agentMode ? '#22C55E' : colors.textSecondary },
                  ]}
                />
                <Text style={[styles.headerSub, { color: colors.textSecondary }]} numberOfLines={1}>
                  {agentMode ? 'Live agent · online' : 'AI assistant · replies at once'}
                </Text>
              </View>
            </View>
          </View>

          <TouchableOpacity
            style={styles.headerBtn}
            onPress={callSupport}
            accessibilityLabel="Call support"
            hitSlop={8}
          >
            <Phone size={18} color={colors.text} />
          </TouchableOpacity>
        </View>

        <View style={styles.toolbar}>
          <TouchableOpacity
            style={[styles.toolBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={startNewChat}
            activeOpacity={0.8}
          >
            <Plus size={14} color={colors.text} />
            <Text style={[styles.toolText, { color: colors.text }]}>New</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.toolBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => setShowChats((v) => !v)}
            activeOpacity={0.8}
          >
            <History size={14} color={colors.text} />
            <Text style={[styles.toolText, { color: colors.text }]}>
              {showChats ? 'Hide' : `Chats${chats.length ? ` (${chats.length})` : ''}`}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.toolBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={openWhatsApp}
            activeOpacity={0.8}
          >
            <MessageCircle size={14} color={colors.text} />
            <Text style={[styles.toolText, { color: colors.text }]}>WhatsApp</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.toolBtn,
              styles.agentBtn,
              {
                backgroundColor: agentMode ? colors.primary : colors.primary + '18',
                borderColor: colors.primary,
              },
            ]}
            onPress={requestLiveAgent}
            disabled={!chatUid || agentBusy || agentMode}
            activeOpacity={0.8}
          >
            <Headset size={14} color={agentMode ? '#fff' : colors.primary} />
            <Text style={[styles.toolText, { color: agentMode ? '#fff' : colors.primary }]}>
              {agentMode ? 'Live' : agentBusy ? 'Connecting…' : 'Agent'}
            </Text>
          </TouchableOpacity>
        </View>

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
            {loading ? <ActivityIndicator style={styles.loader} color={colors.primary} /> : null}

            {rows.map(({ message: m, divider }, i) => {
              const key = m.message_uid || `${m.sender}-${i}`;

              if (m.sender === 'system') {
                return (
                  <View key={key} style={styles.systemRow}>
                    <Text style={[styles.systemText, { color: colors.textSecondary }]}>
                      {m.content}
                    </Text>
                  </View>
                );
              }

              const isUser = m.sender === 'user';
              const read = isUser && isRead(m);
              const showCatalog =
                !isUser &&
                i === lastAssistantIndex &&
                Array.isArray(m.options) &&
                m.options.length > 0;

              return (
                <View key={key}>
                  {divider ? (
                    <View style={styles.dayRow}>
                      <Text style={[styles.dayText, { color: colors.textSecondary }]}>
                        {divider}
                      </Text>
                    </View>
                  ) : null}

                  <View style={[styles.msgRow, isUser && styles.msgRowUser]}>
                    {!isUser ? (
                      <View
                        style={[
                          styles.msgAvatar,
                          {
                            backgroundColor: m.agent ? colors.primary + '22' : colors.cardSecondary,
                            borderColor: colors.border,
                          },
                        ]}
                      >
                        {m.agent ? (
                          <Headset size={13} color={colors.primary} />
                        ) : (
                          <Sparkles size={13} color={colors.textSecondary} />
                        )}
                      </View>
                    ) : null}

                    <View style={styles.msgBody}>
                      {!isUser && m.agent ? (
                        <Text style={[styles.senderLabel, { color: colors.primary }]}>
                          Support agent
                        </Text>
                      ) : null}

                      <View
                        style={[
                          styles.bubble,
                          isUser ? styles.userBubble : styles.aiBubble,
                          {
                            backgroundColor: isUser ? colors.primary : colors.card,
                            borderColor: isUser ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.bubbleText,
                            { color: isUser ? '#fff' : colors.text },
                          ]}
                        >
                          {m.content}
                        </Text>
                      </View>

                      <View style={[styles.metaRow, isUser && styles.metaRowUser]}>
                        <Text
                          style={[
                            styles.metaText,
                            { color: isUser ? colors.textMuted : colors.textSecondary },
                          ]}
                        >
                          {formatTime(m.createdAt)}
                        </Text>
                        {isUser ? (
                          <View style={styles.readWrap}>
                            {read ? (
                              <CheckCheck size={12} color={colors.primary} />
                            ) : (
                              <Check size={12} color={colors.textMuted} />
                            )}
                            <Text
                              style={[
                                styles.metaText,
                                { color: read ? colors.primary : colors.textMuted },
                              ]}
                            >
                              {read ? 'Read' : 'Sent'}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      {showCatalog ? (
                        <View style={styles.catalog}>
                          {m.options.map((option) => (
                            <TouchableOpacity
                              key={option.id || option.label}
                              style={[
                                styles.catalogBtn,
                                {
                                  backgroundColor: colors.cardSecondary,
                                  borderColor: colors.border,
                                },
                              ]}
                              onPress={() => chooseTopic(option.prompt || option.label, option.topic)}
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
                  </View>
                </View>
              );
            })}

            {sending ? (
              <View style={styles.typingRow}>
                <ActivityIndicator size="small" color={colors.textSecondary} />
              </View>
            ) : null}
          </ScrollView>
        )}

        {livePrompt && !agentMode && !showChats ? (
          <View
            style={[
              styles.liveCard,
              { backgroundColor: colors.primary + '12', borderColor: colors.primary },
            ]}
          >
            <View style={styles.liveCardText}>
              <Text style={[styles.liveCardTitle, { color: colors.text }]}>
                Want a real person?
              </Text>
              <Text style={[styles.liveCardSub, { color: colors.textSecondary }]}>
                Switch to live support. A support agent will answer you here.
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.liveCardBtn, { backgroundColor: colors.primary }]}
              onPress={requestLiveAgent}
              disabled={agentBusy}
              activeOpacity={0.85}
            >
              {agentBusy ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Headset size={14} color="#fff" />
              )}
              <Text style={styles.liveCardBtnText}>
                {agentBusy ? 'Connecting…' : 'Go live'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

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
                  onPress={() => chooseTopic(`I need help with ${String(topic.label).toLowerCase()}.`, topic.id)}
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
            style={[
              styles.input,
              {
                backgroundColor: colors.card,
                color: colors.text,
                borderColor: colors.border,
              },
            ]}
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
            accessibilityLabel="Send message"
            style={[
              styles.sendBtn,
              {
                backgroundColor: colors.primary,
                opacity: !input.trim() || !chatUid || sending ? 0.4 : 1,
              },
            ]}
          >
            <Send size={17} color="#fff" />
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loader: { marginTop: 16 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  headerCenter: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerAvatar: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  headerText: { flex: 1 },
  headerTitle: { fontSize: 17, fontWeight: '700', letterSpacing: -0.2 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  headerSub: { fontSize: 11, flexShrink: 1 },

  toolbar: { flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 6 },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  toolText: { fontSize: 11.5, fontWeight: '600' },
  agentBtn: { marginLeft: 'auto' },

  messages: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 18, gap: 12 },
  msgRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  msgRowUser: { justifyContent: 'flex-end' },
  msgAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  msgBody: { maxWidth: '80%', gap: 3 },
  senderLabel: { fontSize: 10.5, fontWeight: '700', marginBottom: 1 },
  bubble: { paddingHorizontal: 13, paddingVertical: 10, borderRadius: 18 },
  userBubble: { borderBottomRightRadius: 6 },
  aiBubble: { borderBottomLeftRadius: 6, borderWidth: 1 },
  bubbleText: { fontSize: 14.5, lineHeight: 20 },

  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 2 },
  metaRowUser: { justifyContent: 'flex-end' },
  metaText: { fontSize: 10.5 },
  readWrap: { flexDirection: 'row', alignItems: 'center', gap: 2 },

  dayRow: { alignItems: 'center', marginVertical: 6 },
  dayText: { fontSize: 10.5, fontWeight: '600', letterSpacing: 0.2 },

  systemRow: {
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(128,128,128,0.14)',
  },
  systemText: { fontSize: 10.5, textAlign: 'center' },

  typingRow: { paddingVertical: 4, paddingLeft: 34 },

  catalog: { gap: 6, marginTop: 4 },
  catalogBtn: { borderWidth: 1, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 13 },
  catalogText: { fontSize: 13, fontWeight: '600' },

  chatList: { paddingHorizontal: 14, paddingBottom: 16, gap: 8 },
  chatListHint: { fontSize: 12, marginBottom: 2 },
  emptyText: { fontSize: 13 },
  chatRow: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 13, paddingVertical: 11 },
  chatRowText: { gap: 2 },
  chatRowTitle: { fontSize: 13.5, fontWeight: '600' },
  chatRowMeta: { fontSize: 11 },

  liveCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 14,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderRadius: 14,
  },
  liveCardText: { flex: 1, gap: 2 },
  liveCardTitle: { fontSize: 13, fontWeight: '700' },
  liveCardSub: { fontSize: 11.5, lineHeight: 15 },
  liveCardBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  liveCardBtnText: { fontSize: 12, fontWeight: '700', color: '#fff' },

  chipRow: { gap: 8, paddingHorizontal: 14, paddingVertical: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 7 },
  chipText: { fontSize: 12, fontWeight: '600' },

  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 10,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: { flex: 1, height: 44, borderRadius: 22, borderWidth: 1, paddingHorizontal: 15, fontSize: 14 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
