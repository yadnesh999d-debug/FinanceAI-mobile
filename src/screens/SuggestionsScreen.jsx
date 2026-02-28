import { useState, useEffect } from "react";
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, ActivityIndicator
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { generateSuggestions } from "../utils/ollamaService";
import { getMonthlyTrends } from "../utils/storageService";

const STATIC_TIPS = [
  { icon: "📊", title: "Track Every Rupee", tip: "Awareness is the first step. Knowing where your money goes helps you make better decisions." },
  { icon: "🎯", title: "50/30/20 Rule", tip: "Spend 50% on needs, 30% on wants, and save at least 20% of your income every month." },
  { icon: "🚨", title: "Build an Emergency Fund", tip: "Aim to save at least 3-6 months of expenses as an emergency cushion before investing." },
  { icon: "📅", title: "Review Monthly", tip: "Set a fixed date every month to review your spending and adjust your budget accordingly." },
];

// Analyze trends and generate alerts
const analyzeTrends = (trends) => {
  const alerts = [];
  const months = Object.keys(trends).sort();
  if (months.length < 2) return alerts;

  const allCats = [...new Set(months.flatMap(m => Object.keys(trends[m])))];

  allCats.forEach(cat => {
    const monthlyAmounts = months
      .map(m => ({ month: m, amount: trends[m][cat] || 0 }))
      .filter(m => m.amount > 0);

    if (monthlyAmounts.length < 2) return;

    // Rising spending over 3 months
    const last3 = monthlyAmounts.slice(-3);
    if (last3.length === 3) {
      const isIncreasing = last3[0].amount < last3[1].amount && last3[1].amount < last3[2].amount;
      if (isIncreasing) {
        const pct = (((last3[2].amount - last3[0].amount) / last3[0].amount) * 100).toFixed(0);
        alerts.push({
          type: "warning",
          icon: "📈",
          title: `Rising ${cat} Spending`,
          message: `Your ${cat} spending increased ${pct}% over 3 months (₹${last3[0].amount.toFixed(0)} → ₹${last3[2].amount.toFixed(0)}).`,
        });
      }
    }

    // Category dominance
    const latestMonth = months[months.length - 1];
    const latestTotal = Object.values(trends[latestMonth]).reduce((s, v) => s + v, 0);
    const catAmt = trends[latestMonth][cat] || 0;
    const pct = latestTotal > 0 ? (catAmt / latestTotal) * 100 : 0;
    if (pct > 40 && catAmt > 500) {
      alerts.push({
        type: "info",
        icon: "⚠️",
        title: `${cat} is ${pct.toFixed(0)}% of Spending`,
        message: `This month ${cat} accounts for over ${pct.toFixed(0)}% of total spending (₹${catAmt.toFixed(0)}).`,
      });
    }

    // Sudden spike
    const avg = monthlyAmounts.slice(0, -1).reduce((s, m) => s + m.amount, 0) / (monthlyAmounts.length - 1);
    const latest = monthlyAmounts[monthlyAmounts.length - 1].amount;
    if (latest > avg * 1.5 && latest > 500) {
      alerts.push({
        type: "warning",
        icon: "🚨",
        title: `${cat} Spike Detected`,
        message: `${cat} this month (₹${latest.toFixed(0)}) is ${((latest / avg - 1) * 100).toFixed(0)}% above your average (₹${avg.toFixed(0)}).`,
      });
    }
  });

  // Consistent saving
  const savingMonths = months.filter(m => {
    const total = Object.values(trends[m]).reduce((s, v) => s + v, 0);
    return total < 5000;
  });
  if (savingMonths.length >= 2) {
    alerts.push({
      type: "success",
      icon: "🎉",
      title: "Great Spending Control!",
      message: `You've kept spending low in ${savingMonths.length} months. Keep it up!`,
    });
  }

  return alerts.slice(0, 5);
};

const alertColors = {
  warning: { bg: "#fffbeb", border: "#fcd34d", text: "#92400e" },
  info: { bg: "#eff6ff", border: "#bfdbfe", text: "#1e40af" },
  success: { bg: "#f0fdf4", border: "#bbf7d0", text: "#166534" },
};

export default function SuggestionsScreen({ transactions, allTransactions }) {
  const [aiTips, setAiTips] = useState([]);
  const [loading, setLoading] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [trends, setTrends] = useState({});
  const [alerts, setAlerts] = useState([]);

  useEffect(() => {
    getMonthlyTrends().then(t => {
      setTrends(t);
      setAlerts(analyzeTrends(t));
    });
  }, [allTransactions]);

  const fetchSuggestions = async () => {
    setLoading(true);
    try {
      const tips = await generateSuggestions(transactions, trends);
      setAiTips(tips);
      setGenerated(true);
    } catch {
      setAiTips(["⚠️ Could not generate suggestions. Make sure Ollama is running on your laptop."]);
      setGenerated(true);
    } finally {
      setLoading(false);
    }
  };

  // Health score
  const debits = transactions.filter(t => t.amount < 0);
  const credits = transactions.filter(t => t.amount > 0);
  const totalSpent = debits.reduce((s, t) => s + Math.abs(t.amount), 0);
  const totalIncome = credits.reduce((s, t) => s + t.amount, 0);
  const savingsRate = totalIncome > 0 ? ((totalIncome - totalSpent) / totalIncome) * 100 : 0;
  const score = Math.min(100, Math.max(0, Math.round(
    (savingsRate > 20 ? 40 : savingsRate * 2) +
    (debits.length < 50 ? 30 : 20) +
    (totalIncome > totalSpent ? 30 : 10)
  )));

  const scoreColor = score >= 70 ? "#10b981" : score >= 40 ? "#f59e0b" : "#ef4444";
  const scoreLabel = score >= 70 ? "Great 🎉" : score >= 40 ? "Average 📈" : "Needs Work ⚠️";
  const monthCount = Object.keys(trends).length;

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>💡 Suggestions</Text>
        <Text style={styles.headerSub}>{monthCount} months of history</Text>
      </View>

      {/* Health Score */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>🏅 Financial Health Score</Text>
        <View style={styles.scoreRow}>
          <View style={styles.scoreCircle}>
            <Text style={[styles.scoreNumber, { color: scoreColor }]}>{score}</Text>
            <Text style={[styles.scoreLabel, { color: scoreColor }]}>{scoreLabel}</Text>
            <Text style={styles.scoreOut}>out of 100</Text>
          </View>
          <View style={styles.scoreBars}>
            <View style={styles.scoreBarItem}>
              <View style={styles.scoreBarHeader}>
                <Text style={styles.scoreBarLabel}>Overall Score</Text>
                <Text style={styles.scoreBarValue}>{score}/100</Text>
              </View>
              <View style={styles.progressBar}>
                <View style={[styles.progressFill, { width: `${score}%`, backgroundColor: scoreColor }]} />
              </View>
            </View>
            <View style={styles.scoreBarItem}>
              <View style={styles.scoreBarHeader}>
                <Text style={styles.scoreBarLabel}>Savings Rate</Text>
                <Text style={styles.scoreBarValue}>{savingsRate.toFixed(1)}%</Text>
              </View>
              <View style={styles.progressBar}>
                <View style={[styles.progressFill, { width: `${Math.min(100, savingsRate)}%`, backgroundColor: "#6366f1" }]} />
              </View>
            </View>
            <Text style={styles.scoreMonths}>Based on {monthCount} month{monthCount !== 1 ? "s" : ""}</Text>
          </View>
        </View>
      </View>

      {/* Trend Alerts */}
      {alerts.length > 0 && (
        <View style={styles.card}>
          <View style={styles.cardTitleRow}>
            <Text style={styles.cardTitle}>🔔 Trend Alerts</Text>
            <View style={styles.monthBadge}>
              <Text style={styles.monthBadgeText}>{monthCount} months</Text>
            </View>
          </View>
          {alerts.map((alert, i) => {
            const colors = alertColors[alert.type];
            return (
              <View key={i} style={[styles.alertItem, { backgroundColor: colors.bg, borderColor: colors.border }]}>
                <Text style={styles.alertIcon}>{alert.icon}</Text>
                <View style={styles.alertContent}>
                  <Text style={[styles.alertTitle, { color: colors.text }]}>{alert.title}</Text>
                  <Text style={[styles.alertMsg, { color: colors.text }]}>{alert.message}</Text>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* Not enough history */}
      {monthCount < 2 && (
        <View style={styles.nudgeBanner}>
          <Ionicons name="information-circle" size={18} color="#4f46e5" />
          <Text style={styles.nudgeText}>
            Upload statements from 2+ months to unlock trend alerts and pattern detection.
          </Text>
        </View>
      )}

      {/* AI Suggestions */}
      <View style={styles.card}>
        <View style={styles.cardTitleRow}>
          <Text style={styles.cardTitle}>🤖 AI Suggestions</Text>
          {!generated ? (
            <TouchableOpacity
              style={styles.generateBtn}
              onPress={fetchSuggestions}
              disabled={loading}
            >
              {loading
                ? <ActivityIndicator size="small" color="#ffffff" />
                : <Text style={styles.generateBtnText}>Generate ✨</Text>
              }
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.refreshBtn}
              onPress={fetchSuggestions}
              disabled={loading}
            >
              <Text style={styles.refreshBtnText}>{loading ? "..." : "↻ Refresh"}</Text>
            </TouchableOpacity>
          )}
        </View>

        {!generated && !loading && (
          <View style={styles.emptyAI}>
            <Text style={styles.emptyAIIcon}>✨</Text>
            <Text style={styles.emptyAIText}>
              Tap Generate to get AI-powered suggestions based on your spending history
            </Text>
          </View>
        )}

        {loading && (
          <View style={styles.loadingAI}>
            <ActivityIndicator color="#6366f1" />
            <Text style={styles.loadingAIText}>Analyzing your finances...</Text>
          </View>
        )}

        {generated && !loading && (
          <View style={styles.tipsContainer}>
            {aiTips.map((tip, i) => (
              <View key={i} style={styles.tipItem}>
                <Text style={styles.tipIcon}>{tip.split(" ")[0]}</Text>
                <Text style={styles.tipText}>{tip.substring(tip.indexOf(" ") + 1)}</Text>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Static Tips */}
      <View style={[styles.card, { marginBottom: 32 }]}>
        <Text style={styles.cardTitle}>💡 General Finance Tips</Text>
        {STATIC_TIPS.map((t, i) => (
          <View key={i} style={styles.staticTip}>
            <Text style={styles.staticTipIcon}>{t.icon}</Text>
            <View style={styles.staticTipContent}>
              <Text style={styles.staticTipTitle}>{t.title}</Text>
              <Text style={styles.staticTipText}>{t.tip}</Text>
            </View>
          </View>
        ))}
      </View>

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f9fafb" },
  header: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    paddingHorizontal: 20, paddingTop: 60, paddingBottom: 16,
    backgroundColor: "#ffffff",
  },
  headerTitle: { fontSize: 22, fontWeight: "800", color: "#1f2937" },
  headerSub: { fontSize: 12, color: "#9ca3af" },
  card: {
    backgroundColor: "#ffffff", borderRadius: 16,
    margin: 16, marginBottom: 0, padding: 16,
    shadowColor: "#000", shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
  },
  cardTitle: { fontSize: 15, fontWeight: "700", color: "#1f2937", marginBottom: 12 },
  cardTitleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  scoreRow: { flexDirection: "row", gap: 16, alignItems: "center" },
  scoreCircle: { alignItems: "center", minWidth: 80 },
  scoreNumber: { fontSize: 40, fontWeight: "800" },
  scoreLabel: { fontSize: 12, fontWeight: "700", marginTop: 2 },
  scoreOut: { fontSize: 10, color: "#9ca3af" },
  scoreBars: { flex: 1, gap: 10 },
  scoreBarItem: { gap: 4 },
  scoreBarHeader: { flexDirection: "row", justifyContent: "space-between" },
  scoreBarLabel: { fontSize: 11, color: "#9ca3af" },
  scoreBarValue: { fontSize: 11, color: "#9ca3af" },
  progressBar: { height: 6, backgroundColor: "#f3f4f6", borderRadius: 3 },
  progressFill: { height: 6, borderRadius: 3 },
  scoreMonths: { fontSize: 10, color: "#9ca3af" },
  monthBadge: {
    backgroundColor: "#eef2ff", borderRadius: 8,
    paddingHorizontal: 8, paddingVertical: 4,
  },
  monthBadgeText: { fontSize: 11, color: "#4f46e5", fontWeight: "600" },
  alertItem: {
    flexDirection: "row", gap: 10, borderWidth: 1,
    borderRadius: 12, padding: 12, marginBottom: 8,
  },
  alertIcon: { fontSize: 20 },
  alertContent: { flex: 1 },
  alertTitle: { fontSize: 13, fontWeight: "700", marginBottom: 2 },
  alertMsg: { fontSize: 12, lineHeight: 18 },
  nudgeBanner: {
    flexDirection: "row", alignItems: "flex-start", gap: 8,
    backgroundColor: "#eef2ff", borderWidth: 1, borderColor: "#c7d2fe",
    borderRadius: 12, margin: 16, marginBottom: 0, padding: 12,
  },
  nudgeText: { flex: 1, fontSize: 13, color: "#4f46e5", lineHeight: 18 },
  generateBtn: {
    backgroundColor: "#6366f1", borderRadius: 8,
    paddingHorizontal: 14, paddingVertical: 7,
  },
  generateBtnText: { color: "#ffffff", fontSize: 13, fontWeight: "700" },
  refreshBtn: {
    borderWidth: 1, borderColor: "#c7d2fe", borderRadius: 8,
    paddingHorizontal: 12, paddingVertical: 6,
  },
  refreshBtnText: { color: "#6366f1", fontSize: 13 },
  emptyAI: { alignItems: "center", paddingVertical: 24 },
  emptyAIIcon: { fontSize: 32, marginBottom: 8 },
  emptyAIText: { fontSize: 13, color: "#9ca3af", textAlign: "center", lineHeight: 20 },
  loadingAI: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 16 },
  loadingAIText: { fontSize: 13, color: "#6366f1" },
  tipsContainer: { gap: 10 },
  tipItem: {
    flexDirection: "row", gap: 10, alignItems: "flex-start",
    backgroundColor: "#eef2ff", borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: "#c7d2fe",
  },
  tipIcon: { fontSize: 20 },
  tipText: { flex: 1, fontSize: 13, color: "#374151", lineHeight: 20 },
  staticTip: { flexDirection: "row", gap: 12, marginBottom: 12, alignItems: "flex-start" },
  staticTipIcon: { fontSize: 24 },
  staticTipContent: { flex: 1 },
  staticTipTitle: { fontSize: 13, fontWeight: "700", color: "#1f2937", marginBottom: 2 },
  staticTipText: { fontSize: 12, color: "#6b7280", lineHeight: 18 },
});