import { useState, useRef, useEffect } from "react";
import {
  View, Text, StyleSheet, FlatList, TextInput,
  TouchableOpacity, KeyboardAvoidingView, Platform,
  ActivityIndicator
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { chatWithOllama } from "../utils/ollamaService";
import { getMonthlyTrends } from "../utils/storageService";

const SUGGESTED_QUESTIONS = [
  "Where did I spend the most?",
  "How much did I spend on food?",
  "Which month had highest spending?",
  "What are my top 3 expenses?",
  "Am I overspending on shopping?",
  "How does this month compare to last?",
];

const buildHistoryContext = (allTransactions, trends) => {
  if (!allTransactions || allTransactions.length === 0) return "";
  const months = Object.keys(trends).sort();
  if (months.length === 0) return "";

  let context = `\nFULL SPENDING HISTORY (${months.length} months):\n`;
  months.forEach(month => {
    const cats = trends[month];
    const total = Object.values(cats).reduce((s, v) => s + v, 0);
    const topCat = Object.entries(cats).sort((a, b) => b[1] - a[1])[0];
    context += `- ${month}: Total ₹${total.toFixed(0)}, Top: ${topCat?.[0]} (₹${topCat?.[1].toFixed(0)})\n`;
  });
  return context;
};

const MessageBubble = ({ msg }) => {
  const isUser = msg.role === "user";
  return (
    <View style={[styles.msgRow, isUser ? styles.msgRowUser : styles.msgRowAI]}>
      {!isUser && (
        <View style={styles.aiAvatar}>
          <Text style={styles.aiAvatarText}>🤖</Text>
        </View>
      )}
      <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleAI]}>
        <Text style={[styles.bubbleText, isUser ? styles.bubbleTextUser : styles.bubbleTextAI]}>
          {msg.content}
        </Text>
      </View>
      {isUser && (
        <View style={styles.userAvatar}>
          <Text style={styles.userAvatarText}>👤</Text>
        </View>
      )}
    </View>
  );
};

const TypingIndicator = () => (
  <View style={[styles.msgRow, styles.msgRowAI]}>
    <View style={styles.aiAvatar}>
      <Text style={styles.aiAvatarText}>🤖</Text>
    </View>
    <View style={[styles.bubble, styles.bubbleAI, styles.typingBubble]}>
      <View style={styles.typingDots}>
        {[0, 1, 2].map(i => (
          <View key={i} style={[styles.dot, { opacity: 0.4 + i * 0.2 }]} />
        ))}
      </View>
    </View>
  </View>
);

export default function AIChatScreen({ transactions, allTransactions }) {
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      content: `Hi! 👋 I'm your personal finance assistant. I have access to all your transaction history. Ask me anything about your spending!`
    }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [trends, setTrends] = useState({});
  const listRef = useRef(null);

  useEffect(() => {
    getMonthlyTrends().then(setTrends);
  }, [allTransactions]);

  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    }
  }, [messages, loading]);

  const sendMessage = async (text) => {
    const userMsg = text || input.trim();
    if (!userMsg || loading) return;
    setInput("");

    const newMessages = [...messages, { role: "user", content: userMsg }];
    setMessages(newMessages);
    setLoading(true);

    const historyContext = buildHistoryContext(allTransactions, trends);
    const enrichedTransactions = {
      current: transactions,
      historyContext,
      monthCount: Object.keys(trends).length,
    };

    const history = newMessages.slice(1).map(m => ({
      role: m.role, content: m.content
    }));

    try {
      const reply = await chatWithOllama(userMsg, enrichedTransactions, history.slice(0, -1));
      setMessages(prev => [...prev, { role: "assistant", content: reply }]);
    } catch {
      setMessages(prev => [...prev, {
        role: "assistant",
        content: "⚠️ Could not reach Ollama. Make sure it's running on your laptop with `ollama serve`."
      }]);
    } finally {
      setLoading(false);
    }
  };

  const monthCount = Object.keys(trends).length;

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
    >
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>🤖 AI Chat</Text>
        {monthCount > 0 && (
          <View style={styles.contextBadge}>
            <Ionicons name="analytics" size={12} color="#4f46e5" />
            <Text style={styles.contextText}>
              {allTransactions.length} txns • {monthCount} months
            </Text>
          </View>
        )}
      </View>

      {/* Messages */}
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(_, i) => i.toString()}
        renderItem={({ item }) => <MessageBubble msg={item} />}
        contentContainerStyle={styles.messagesList}
        showsVerticalScrollIndicator={false}
        ListFooterComponent={loading ? <TypingIndicator /> : null}
        ListFooterComponentStyle={styles.typingFooter}
      />

      {/* Suggested Questions */}
      {messages.length <= 2 && (
        <View style={styles.suggestionsContainer}>
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            data={SUGGESTED_QUESTIONS}
            keyExtractor={item => item}
            contentContainerStyle={styles.suggestionsList}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.suggestionChip}
                onPress={() => sendMessage(item)}
              >
                <Text style={styles.suggestionText}>{item}</Text>
              </TouchableOpacity>
            )}
          />
        </View>
      )}

      {/* Input */}
      <View style={styles.inputContainer}>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder="Ask anything about your finances..."
          placeholderTextColor="#9ca3af"
          multiline
          maxLength={500}
          onSubmitEditing={() => sendMessage()}
        />
        <TouchableOpacity
          style={[styles.sendBtn, (!input.trim() || loading) && styles.sendBtnDisabled]}
          onPress={() => sendMessage()}
          disabled={!input.trim() || loading}
        >
          {loading
            ? <ActivityIndicator size="small" color="#ffffff" />
            : <Ionicons name="send" size={18} color="#ffffff" />
          }
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f9fafb" },
  header: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    paddingHorizontal: 20, paddingTop: 60, paddingBottom: 16,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1, borderBottomColor: "#f3f4f6",
  },
  headerTitle: { fontSize: 22, fontWeight: "800", color: "#1f2937" },
  contextBadge: {
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: "#eef2ff", borderRadius: 8,
    paddingHorizontal: 10, paddingVertical: 5,
  },
  contextText: { fontSize: 11, color: "#4f46e5", fontWeight: "600" },
  messagesList: { padding: 16, paddingBottom: 8 },
  msgRow: { flexDirection: "row", alignItems: "flex-end", marginBottom: 12 },
  msgRowUser: { justifyContent: "flex-end" },
  msgRowAI: { justifyContent: "flex-start" },
  aiAvatar: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: "#eef2ff", alignItems: "center",
    justifyContent: "center", marginRight: 8,
  },
  aiAvatarText: { fontSize: 16 },
  userAvatar: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: "#6366f1", alignItems: "center",
    justifyContent: "center", marginLeft: 8,
  },
  userAvatarText: { fontSize: 16 },
  bubble: {
    maxWidth: "75%", borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10,
  },
  bubbleUser: { backgroundColor: "#6366f1", borderBottomRightRadius: 4 },
  bubbleAI: {
    backgroundColor: "#ffffff", borderBottomLeftRadius: 4,
    shadowColor: "#000", shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
  },
  bubbleText: { fontSize: 14, lineHeight: 20 },
  bubbleTextUser: { color: "#ffffff" },
  bubbleTextAI: { color: "#1f2937" },
  typingBubble: { paddingVertical: 14 },
  typingDots: { flexDirection: "row", gap: 4, alignItems: "center" },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#6366f1" },
  typingFooter: { paddingHorizontal: 16 },
  suggestionsContainer: { backgroundColor: "#ffffff", paddingVertical: 10 },
  suggestionsList: { paddingHorizontal: 16, gap: 8 },
  suggestionChip: {
    backgroundColor: "#eef2ff", borderWidth: 1, borderColor: "#c7d2fe",
    borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8,
  },
  suggestionText: { fontSize: 12, color: "#4f46e5", fontWeight: "600" },
  inputContainer: {
    flexDirection: "row", alignItems: "flex-end", gap: 10,
    padding: 16, backgroundColor: "#ffffff",
    borderTopWidth: 1, borderTopColor: "#f3f4f6",
  },
  input: {
    flex: 1, backgroundColor: "#f3f4f6", borderRadius: 20,
    paddingHorizontal: 16, paddingVertical: 10,
    fontSize: 14, color: "#1f2937", maxHeight: 100,
  },
  sendBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: "#6366f1", alignItems: "center", justifyContent: "center",
  },
  sendBtnDisabled: { backgroundColor: "#c7d2fe" },
});