import { useState } from "react";
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, Dimensions
} from "react-native";
import { PieChart, BarChart } from "react-native-gifted-charts";
import { Ionicons } from "@expo/vector-icons";

const { width } = Dimensions.get("window");
const COLORS = ["#6366f1", "#8b5cf6", "#ec4899", "#f59e0b", "#10b981", "#3b82f6", "#ef4444", "#14b8a6"];

const fmt = (n) => `₹${Math.abs(n).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

const StatCard = ({ icon, label, value, color, sub }) => (
  <View style={[styles.statCard, { borderLeftColor: color }]}>
    <View style={styles.statContent}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      {sub && <Text style={styles.statSub}>{sub}</Text>}
    </View>
    <Text style={styles.statIcon}>{icon}</Text>
  </View>
);

export default function DashboardScreen({ transactions, statementType, allTransactions, onUploadMore }) {
  const [sourceFilter, setSourceFilter] = useState("all");

  const isCreditCard = statementType === "credit_card";

  // Filter transactions
  const filtered = sourceFilter === "all"
    ? transactions
    : transactions.filter(t => t.statementType === sourceFilter);

  // Stats
  const debits = filtered.filter(t => t.amount < 0);
  const credits = filtered.filter(t => t.amount > 0);
  const totalSpent = debits.reduce((s, t) => s + Math.abs(t.amount), 0);
  const totalIncome = credits.reduce((s, t) => s + t.amount, 0);
  const savings = totalIncome - totalSpent;
  const savingsRate = totalIncome > 0 ? ((savings / totalIncome) * 100).toFixed(1) : 0;

  // Credit card splits
  const payments = credits.filter(t => t.amount >= 1000);
  const refunds = credits.filter(t => t.amount < 1000);
  const totalPayments = payments.reduce((s, t) => s + t.amount, 0);
  const totalRefunds = refunds.reduce((s, t) => s + t.amount, 0);

  // Category breakdown
  const categoryMap = {};
  debits.forEach(t => {
    const cat = t.category || "Other";
    categoryMap[cat] = (categoryMap[cat] || 0) + Math.abs(t.amount);
  });
  const categoryData = Object.entries(categoryMap)
    .sort((a, b) => b[1] - a[1])
    .map(([name, value], i) => ({
      name,
      value: parseFloat(value.toFixed(2)),
      color: COLORS[i % COLORS.length],
      text: `${((value / totalSpent) * 100).toFixed(0)}%`,
    }));

  // Monthly data
  const monthMap = {};
  filtered.forEach(t => {
    const parts = t.date?.split(/[-/]/);
    if (!parts || parts.length < 2) return;
    const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const mIdx = parseInt(parts[0].length === 4 ? parts[1] : parts[1]) - 1;
    const month = months[mIdx] || "?";
    if (!monthMap[month]) monthMap[month] = { label: month, spent: 0, income: 0 };
    if (t.amount < 0) monthMap[month].spent += Math.abs(t.amount);
    else if (!isCreditCard) monthMap[month].income += t.amount;
  });
  const barData = Object.values(monthMap).flatMap(m => [
    { value: m.spent, label: m.label, frontColor: "#f43f5e", spacing: 4 },
    ...(!isCreditCard ? [{ value: m.income, frontColor: "#10b981" }] : []),
  ]);

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>

      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>💰 FinanceAI</Text>
          <Text style={styles.headerSub}>
            {filtered.length} transactions
          </Text>
        </View>
        <TouchableOpacity style={styles.addBtn} onPress={onUploadMore}>
          <Ionicons name="add" size={20} color="#ffffff" />
          <Text style={styles.addBtnText}>Add</Text>
        </TouchableOpacity>
      </View>

      {/* Source Filter */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
        {["all", "credit_card", "savings"].map(f => (
          <TouchableOpacity
            key={f}
            style={[styles.filterChip, sourceFilter === f && styles.filterChipActive]}
            onPress={() => setSourceFilter(f)}
          >
            <Text style={[styles.filterChipText, sourceFilter === f && styles.filterChipTextActive]}>
              {f === "all" ? "All Sources" : f === "credit_card" ? "💳 Credit Card" : "🏦 Savings"}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Stat Cards */}
      <View style={styles.statsGrid}>
        {isCreditCard ? (
          <>
            <StatCard icon="💸" label="Total Spent" value={fmt(totalSpent)} color="#ef4444" sub={`${debits.length} transactions`} />
            <StatCard icon="💳" label="Payments Made" value={fmt(totalPayments)} color="#3b82f6" sub="To bank" />
            <StatCard icon="💰" label="Refunds" value={fmt(totalRefunds)} color="#10b981" sub={`${refunds.length} refund(s)`} />
            <StatCard icon="📊" label="Avg per Txn" value={fmt(totalSpent / (debits.length || 1))} color="#8b5cf6" sub="Per purchase" />
          </>
        ) : (
          <>
            <StatCard icon="💰" label="Total Income" value={fmt(totalIncome)} color="#10b981" />
            <StatCard icon="💸" label="Total Spent" value={fmt(totalSpent)} color="#ef4444" />
            <StatCard icon="🏦" label="Net Savings" value={fmt(savings)} color={savings >= 0 ? "#6366f1" : "#ef4444"} />
            <StatCard icon="📊" label="Savings Rate" value={`${savingsRate}%`} color="#8b5cf6" />
          </>
        )}
      </View>

      {/* Credit Card Info */}
      {isCreditCard && (
        <View style={styles.infoBanner}>
          <Ionicons name="information-circle" size={16} color="#4f46e5" />
          <Text style={styles.infoText}>
            Payments Made = bill payments to bank, not income
          </Text>
        </View>
      )}

      {/* Pie Chart */}
      {categoryData.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>💳 Spending by Category</Text>
          <View style={styles.pieContainer}>
            <PieChart
              data={categoryData}
              donut
              radius={90}
              innerRadius={55}
              centerLabelComponent={() => (
                <View style={styles.pieCenterLabel}>
                  <Text style={styles.pieCenterValue}>{fmt(totalSpent)}</Text>
                  <Text style={styles.pieCenterSub}>Total</Text>
                </View>
              )}
            />
          </View>
          {/* Legend */}
          <View style={styles.legend}>
            {categoryData.slice(0, 5).map((cat, i) => (
              <View key={i} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: cat.color }]} />
                <Text style={styles.legendName}>{cat.name}</Text>
                <Text style={styles.legendValue}>{fmt(cat.value)}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Bar Chart */}
      {barData.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {isCreditCard ? "📅 Monthly Spending" : "📅 Monthly Overview"}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <BarChart
              data={barData}
              barWidth={22}
              spacing={isCreditCard ? 20 : 6}
              roundedTop
              xAxisThickness={0}
              yAxisThickness={0}
              yAxisTextStyle={{ color: "#9ca3af", fontSize: 10 }}
              noOfSections={4}
              yAxisLabelFormatter={v => `₹${(v/1000).toFixed(0)}k`}
              width={Math.max(width - 80, barData.length * 30)}
              height={160}
            />
          </ScrollView>
          <View style={styles.barLegend}>
            <View style={styles.barLegendItem}>
              <View style={[styles.legendDot, { backgroundColor: "#f43f5e" }]} />
              <Text style={styles.legendName}>Spent</Text>
            </View>
            {!isCreditCard && (
              <View style={styles.barLegendItem}>
                <View style={[styles.legendDot, { backgroundColor: "#10b981" }]} />
                <Text style={styles.legendName}>Income</Text>
              </View>
            )}
          </View>
        </View>
      )}

      {/* Top Categories */}
      <View style={[styles.card, { marginBottom: 32 }]}>
        <Text style={styles.cardTitle}>🏆 Top Spending Categories</Text>
        {categoryData.slice(0, 5).map((cat, i) => (
          <View key={i} style={styles.topCatItem}>
            <View style={styles.topCatHeader}>
              <Text style={styles.topCatName}>{cat.name}</Text>
              <Text style={styles.topCatValue}>{fmt(cat.value)}</Text>
            </View>
            <View style={styles.progressBar}>
              <View style={[
                styles.progressFill,
                {
                  width: `${(cat.value / categoryData[0].value) * 100}%`,
                  backgroundColor: cat.color
                }
              ]} />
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
  headerSub: { fontSize: 12, color: "#9ca3af", marginTop: 2 },
  addBtn: {
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: "#6366f1", borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 8,
  },
  addBtnText: { color: "#ffffff", fontWeight: "700", fontSize: 13 },
  filterRow: { paddingHorizontal: 16, paddingVertical: 12, backgroundColor: "#ffffff" },
  filterChip: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20,
    backgroundColor: "#f3f4f6", marginRight: 8,
  },
  filterChipActive: { backgroundColor: "#6366f1" },
  filterChipText: { fontSize: 12, color: "#6b7280", fontWeight: "600" },
  filterChipTextActive: { color: "#ffffff" },
  statsGrid: { padding: 16, gap: 10 },
  statCard: {
    backgroundColor: "#ffffff", borderRadius: 14, padding: 16,
    borderLeftWidth: 4, flexDirection: "row",
    justifyContent: "space-between", alignItems: "center",
    shadowColor: "#000", shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
  },
  statContent: { flex: 1 },
  statLabel: { fontSize: 12, color: "#9ca3af" },
  statValue: { fontSize: 22, fontWeight: "800", color: "#1f2937", marginTop: 2 },
  statSub: { fontSize: 11, color: "#9ca3af", marginTop: 2 },
  statIcon: { fontSize: 28 },
  infoBanner: {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: "#eef2ff", marginHorizontal: 16, borderRadius: 10,
    padding: 12, marginBottom: 8,
  },
  infoText: { fontSize: 12, color: "#4f46e5", flex: 1 },
  card: {
    backgroundColor: "#ffffff", borderRadius: 16, margin: 16,
    marginBottom: 0, padding: 16,
    shadowColor: "#000", shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
  },
  cardTitle: { fontSize: 15, fontWeight: "700", color: "#1f2937", marginBottom: 16 },
  pieContainer: { alignItems: "center", marginBottom: 16 },
  pieCenterLabel: { alignItems: "center" },
  pieCenterValue: { fontSize: 14, fontWeight: "800", color: "#1f2937" },
  pieCenterSub: { fontSize: 10, color: "#9ca3af" },
  legend: { gap: 8 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 8 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendName: { flex: 1, fontSize: 13, color: "#4b5563" },
  legendValue: { fontSize: 13, fontWeight: "700", color: "#1f2937" },
  barLegend: { flexDirection: "row", gap: 16, marginTop: 8 },
  barLegendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  topCatItem: { marginBottom: 12 },
  topCatHeader: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4 },
  topCatName: { fontSize: 13, color: "#4b5563" },
  topCatValue: { fontSize: 13, fontWeight: "700", color: "#1f2937" },
  progressBar: { height: 6, backgroundColor: "#f3f4f6", borderRadius: 3 },
  progressFill: { height: 6, borderRadius: 3 },
});