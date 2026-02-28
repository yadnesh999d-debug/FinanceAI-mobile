import { useState, useMemo } from "react";
import {
  View, Text, StyleSheet, FlatList,
  TextInput, TouchableOpacity, Dimensions
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

const { width } = Dimensions.get("window");

const CATEGORIES = [
  "All", "Food & Dining", "Shopping", "Transport", "Travel",
  "Entertainment", "Health", "Utilities", "Education", "Transfer", "Other"
];

const CATEGORY_ICONS = {
  "Food & Dining": "🍔", "Shopping": "🛍️", "Transport": "🚗",
  "Travel": "✈️", "Entertainment": "🎬", "Health": "💊",
  "Utilities": "💡", "Education": "📚", "Transfer": "💸", "Other": "📌",
};

const fmt = (n) => `₹${Math.abs(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const TransactionItem = ({ item }) => (
  <View style={styles.txnItem}>
    <View style={styles.txnIconWrap}>
      <Text style={styles.txnCatIcon}>{CATEGORY_ICONS[item.category] || "📌"}</Text>
    </View>
    <View style={styles.txnInfo}>
      <Text style={styles.txnDesc} numberOfLines={1}>{item.description}</Text>
      <View style={styles.txnMeta}>
        <Text style={styles.txnDate}>{item.date}</Text>
        <View style={styles.txnCatBadge}>
          <Text style={styles.txnCatText}>{item.category}</Text>
        </View>
      </View>
    </View>
    <Text style={[
      styles.txnAmount,
      { color: item.amount > 0 ? "#10b981" : "#ef4444" }
    ]}>
      {item.amount > 0 ? "+" : "-"}{fmt(item.amount)}
    </Text>
  </View>
);

export default function TransactionsScreen({ transactions }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [type, setType] = useState("All");

  const filtered = useMemo(() => {
    return transactions.filter(t => {
      const matchSearch = t.description?.toLowerCase().includes(search.toLowerCase());
      const matchCat = category === "All" || t.category === category;
      const matchType = type === "All" || t.type === type;
      return matchSearch && matchCat && matchType;
    });
  }, [transactions, search, category, type]);

  // Summary stats
  const totalDebit = filtered.filter(t => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);
  const totalCredit = filtered.filter(t => t.amount > 0).reduce((s, t) => s + t.amount, 0);

  return (
    <View style={styles.container}>

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>💳 Transactions</Text>
        <Text style={styles.headerSub}>{filtered.length} results</Text>
      </View>

      {/* Search */}
      <View style={styles.searchRow}>
        <Ionicons name="search" size={16} color="#9ca3af" style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search transactions..."
          placeholderTextColor="#9ca3af"
          value={search}
          onChangeText={setSearch}
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch("")}>
            <Ionicons name="close-circle" size={16} color="#9ca3af" />
          </TouchableOpacity>
        )}
      </View>

      {/* Type Filter */}
      <View style={styles.typeRow}>
        {["All", "debit", "credit"].map(t => (
          <TouchableOpacity
            key={t}
            style={[styles.typeChip, type === t && styles.typeChipActive]}
            onPress={() => setType(t)}
          >
            <Text style={[styles.typeChipText, type === t && styles.typeChipTextActive]}>
              {t === "All" ? "All" : t === "debit" ? "💸 Expenses" : "💰 Income"}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Category Filter */}
      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        data={CATEGORIES}
        keyExtractor={item => item}
        style={styles.catRow}
        renderItem={({ item: cat }) => (
          <TouchableOpacity
            style={[styles.catChip, category === cat && styles.catChipActive]}
            onPress={() => setCategory(cat)}
          >
            <Text style={[styles.catChipText, category === cat && styles.catChipTextActive]}>
              {cat !== "All" ? `${CATEGORY_ICONS[cat]} ` : ""}{cat}
            </Text>
          </TouchableOpacity>
        )}
      />

      {/* Summary Row */}
      <View style={styles.summaryRow}>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Total Spent</Text>
          <Text style={[styles.summaryValue, { color: "#ef4444" }]}>{fmt(totalDebit)}</Text>
        </View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Total Income</Text>
          <Text style={[styles.summaryValue, { color: "#10b981" }]}>{fmt(totalCredit)}</Text>
        </View>
      </View>

      {/* Transaction List */}
      <FlatList
        data={filtered}
        keyExtractor={item => item.uid || item.id}
        renderItem={({ item }) => <TransactionItem item={item} />}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>🔍</Text>
            <Text style={styles.emptyText}>No transactions found</Text>
          </View>
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
      />
    </View>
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
  searchRow: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "#f3f4f6", marginHorizontal: 16, marginVertical: 10,
    borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10,
  },
  searchIcon: { marginRight: 8 },
  searchInput: { flex: 1, fontSize: 14, color: "#1f2937" },
  typeRow: {
    flexDirection: "row", gap: 8,
    paddingHorizontal: 16, marginBottom: 8,
  },
  typeChip: {
    flex: 1, paddingVertical: 8, borderRadius: 10,
    backgroundColor: "#f3f4f6", alignItems: "center",
  },
  typeChipActive: { backgroundColor: "#6366f1" },
  typeChipText: { fontSize: 12, color: "#6b7280", fontWeight: "600" },
  typeChipTextActive: { color: "#ffffff" },
  catRow: { paddingHorizontal: 16, marginBottom: 8 },
  catChip: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20,
    backgroundColor: "#f3f4f6", marginRight: 8,
  },
  catChipActive: { backgroundColor: "#6366f1" },
  catChipText: { fontSize: 12, color: "#6b7280", fontWeight: "600" },
  catChipTextActive: { color: "#ffffff" },
  summaryRow: {
    flexDirection: "row", backgroundColor: "#ffffff",
    marginHorizontal: 16, borderRadius: 12, padding: 12,
    marginBottom: 8,
    shadowColor: "#000", shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
  },
  summaryItem: { flex: 1, alignItems: "center" },
  summaryLabel: { fontSize: 11, color: "#9ca3af" },
  summaryValue: { fontSize: 16, fontWeight: "800", marginTop: 2 },
  summaryDivider: { width: 1, backgroundColor: "#f3f4f6" },
  listContent: { paddingHorizontal: 16, paddingBottom: 32 },
  txnItem: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "#ffffff", borderRadius: 12, padding: 14,
  },
  txnIconWrap: {
    width: 40, height: 40, borderRadius: 12,
    backgroundColor: "#f3f4f6", alignItems: "center",
    justifyContent: "center", marginRight: 12,
  },
  txnCatIcon: { fontSize: 20 },
  txnInfo: { flex: 1 },
  txnDesc: { fontSize: 14, fontWeight: "600", color: "#1f2937" },
  txnMeta: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  txnDate: { fontSize: 11, color: "#9ca3af" },
  txnCatBadge: {
    backgroundColor: "#f3f4f6", borderRadius: 6,
    paddingHorizontal: 6, paddingVertical: 2,
  },
  txnCatText: { fontSize: 10, color: "#6b7280" },
  txnAmount: { fontSize: 14, fontWeight: "800" },
  separator: { height: 8 },
  emptyContainer: { alignItems: "center", paddingTop: 60 },
  emptyIcon: { fontSize: 40, marginBottom: 12 },
  emptyText: { fontSize: 14, color: "#9ca3af" },
});