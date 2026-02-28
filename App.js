import { useState, useEffect } from "react";
import { View, Text, StyleSheet, ActivityIndicator } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import AppNavigator from "./src/navigation/AppNavigator";
import UploadScreen from "./src/screens/UploadScreen";
import {
  loadAllTransactions,
  loadUploads,
} from "./src/utils/storageService";
import { parseSMSTransactions, filterNewSMS } from "./src/utils/smsParser";
import { saveSMSTransactions } from "./src/utils/storageService";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

const LAST_SMS_SYNC_KEY = "last_sms_sync";

export default function App() {
  const [transactions, setTransactions] = useState([]);
  const [uploads, setUploads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showUpload, setShowUpload] = useState(false);
  const [sourceFilter, setSourceFilter] = useState("all");

  useEffect(() => {
    initApp();
  }, []);

  const initApp = async () => {
    setLoading(true);
    try {
      // Load existing data from SQLite
      const [txns, ups] = await Promise.all([
        loadAllTransactions(),
        loadUploads(),
      ]);
      setTransactions(txns);
      setUploads(ups);

      // Auto sync SMS on Android silently in background
      if (Platform.OS === "android" && txns.length > 0) {
        syncSMSSilently();
      }

      // Show upload screen if no data
      if (txns.length === 0) setShowUpload(true);
    } catch (err) {
      console.error("Init error:", err);
      setShowUpload(true);
    } finally {
      setLoading(false);
    }
  };

  // Auto SMS sync — runs silently in background on app open
  const syncSMSSilently = async () => {
    try {
      const lastSync = await AsyncStorage.getItem(LAST_SMS_SYNC_KEY);
      const lastSyncTime = lastSync ? parseInt(lastSync) : null;

      const SmsAndroid = await import("react-native-get-sms-android").catch(() => null);
      if (!SmsAndroid) return;

      const filter = { box: "inbox", minDate: lastSyncTime || undefined };

      SmsAndroid.default.list(
        JSON.stringify(filter),
        (fail) => console.log("SMS sync skipped:", fail),
        async (count, smsList) => {
          const messages = JSON.parse(smsList);
          const filtered = filterNewSMS(messages, lastSyncTime);
          const txns = parseSMSTransactions(filtered);
          const saved = await saveSMSTransactions(txns);

          await AsyncStorage.setItem(LAST_SMS_SYNC_KEY, Date.now().toString());

          // Reload data if new transactions found
          if (saved > 0) await loadData();
        }
      );
    } catch (err) {
      console.log("Silent SMS sync error:", err);
    }
  };

  const loadData = async () => {
    try {
      const [txns, ups] = await Promise.all([
        loadAllTransactions(),
        loadUploads(),
      ]);
      setTransactions(txns);
      setUploads(ups);
    } catch (err) {
      console.error("Load error:", err);
    }
  };

  const handleDataLoaded = async () => {
    await loadData();
    setShowUpload(false);
  };

  // Filter transactions by source
  const filteredTransactions = sourceFilter === "all"
    ? transactions
    : transactions.filter(t => t.statementType === sourceFilter);

  // Detect dominant statement type
  const creditCount = transactions.filter(t => t.statementType === "credit_card").length;
  const savingsCount = transactions.filter(t => t.statementType === "savings").length;
  const statementType = sourceFilter !== "all"
    ? sourceFilter
    : creditCount > savingsCount ? "credit_card" : "savings";

  // Loading screen
  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.loadingEmoji}>💰</Text>
        <Text style={styles.loadingTitle}>FinanceAI</Text>
        <ActivityIndicator color="#6366f1" style={styles.loadingSpinner} />
        <Text style={styles.loadingText}>Loading your financial data...</Text>
      </View>
    );
  }

  // Upload screen
  if (showUpload) {
    return (
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <UploadScreen
          onDataLoaded={handleDataLoaded}
          existingUploads={uploads}
        />
      </SafeAreaProvider>
    );
  }

  // Main app
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AppNavigator
        transactions={filteredTransactions}
        statementType={statementType}
        allTransactions={transactions}
        onUploadMore={() => setShowUpload(true)}
      />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1, backgroundColor: "#f5f3ff",
    alignItems: "center", justifyContent: "center", gap: 8,
  },
  loadingEmoji: { fontSize: 56, marginBottom: 8 },
  loadingTitle: { fontSize: 28, fontWeight: "800", color: "#1f2937" },
  loadingSpinner: { marginTop: 24 },
  loadingText: { fontSize: 13, color: "#9ca3af", marginTop: 8 },
});