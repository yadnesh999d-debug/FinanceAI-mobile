import { useState } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet,
  ActivityIndicator, ScrollView, Alert, Platform
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { Ionicons } from "@expo/vector-icons";
import { parseCSV } from "../utils/csvParser";
import { parsePDF, PASSWORD_REQUIRED } from "../utils/pdfParser";
import { saveUpload, checkOverlap } from "../utils/storageService";
import { parseSMSTransactions, filterNewSMS } from "../utils/smsParser";
import { saveSMSTransactions } from "../utils/storageService";
import AsyncStorage from "@react-native-async-storage/async-storage";

const LAST_SMS_SYNC_KEY = "last_sms_sync";

export default function UploadScreen({ onDataLoaded, existingUploads = [] }) {
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState([]);
  const [error, setError] = useState("");
  const [passwordPrompt, setPasswordPrompt] = useState(null);
  const [overlapWarning, setOverlapWarning] = useState(null);
  const [syncingSMS, setSyncingSMS] = useState(false);

  // ─── SMS Sync ───────────────────────────────────────────────────────────
  const syncSMS = async () => {
    if (Platform.OS !== "android") {
      Alert.alert("iOS Not Supported", "SMS parsing is only available on Android. Please upload a CSV or PDF statement.");
      return;
    }

    setSyncingSMS(true);
    try {
      // Get last sync timestamp
      const lastSync = await AsyncStorage.getItem(LAST_SMS_SYNC_KEY);
      const lastSyncTime = lastSync ? parseInt(lastSync) : null;

      // Request SMS permission and read SMS
      const { status } = await import("expo-sms").then(m => ({ status: "granted" }));

      // Read SMS from device
      const SmsAndroid = await import("react-native-get-sms-android").catch(() => null);

      if (!SmsAndroid) {
        Alert.alert(
          "SMS Library Missing",
          "Please install react-native-get-sms-android to enable SMS sync."
        );
        setSyncingSMS(false);
        return;
      }

      const filter = {
        box: "inbox",
        minDate: lastSyncTime || undefined,
      };

      SmsAndroid.default.list(
        JSON.stringify(filter),
        (fail) => {
          console.error("SMS read failed:", fail);
          setSyncingSMS(false);
        },
        async (count, smsList) => {
          const messages = JSON.parse(smsList);
          const filtered = filterNewSMS(messages, lastSyncTime);
          const transactions = parseSMSTransactions(filtered);
          const saved = await saveSMSTransactions(transactions);

          // Update last sync timestamp
          await AsyncStorage.setItem(LAST_SMS_SYNC_KEY, Date.now().toString());

          setSyncingSMS(false);

          if (saved > 0) {
            Alert.alert("SMS Synced! ✅", `Found ${saved} new transactions from your SMS.`);
            onDataLoaded();
          } else {
            Alert.alert("No New Transactions", "No new bank transactions found in your SMS.");
          }
        }
      );
    } catch (err) {
      console.error("SMS sync error:", err);
      setSyncingSMS(false);
      Alert.alert("Error", "Failed to sync SMS. Please try again.");
    }
  };

  // ─── File Upload ────────────────────────────────────────────────────────
  const pickFiles = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "text/csv", "text/comma-separated-values"],
        multiple: true,
        copyToCacheDirectory: true,
      });

      if (result.canceled) return;
      await processFiles(result.assets);
    } catch (err) {
      setError("Failed to pick files. Please try again.");
    }
  };

  const processFiles = async (files, passwordMap = {}) => {
    setError("");
    setLoading(true);
    const statuses = files.map(f => ({ name: f.name, status: "processing" }));
    setProgress([...statuses]);

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const ext = file.name.split(".").pop().toLowerCase();
      const pwd = passwordMap[i] || "";

      try {
        let transactions = [];
        let statementType = "savings";

        if (ext === "csv") {
          const content = await fetch(file.uri).then(r => r.text());
          transactions = await parseCSV(content);
        } else if (ext === "pdf") {
          const result = await parsePDF(file.uri, pwd);
          transactions = result.transactions;
          statementType = result.statementType;
        } else {
          throw new Error("Only CSV or PDF supported.");
        }

        // Check overlap
        const overlap = await checkOverlap(transactions);

        if (overlap.isDuplicate) {
          setLoading(false);
          setOverlapWarning({
            fileName: file.name,
            overlap,
            transactions,
            statementType,
            fileIndex: i,
            files,
            passwordMap,
          });
          statuses[i] = { name: file.name, status: "warning" };
          setProgress([...statuses]);
          return;
        }

        const { saved, skipped } = await saveUpload(transactions, file.name, statementType);
        statuses[i] = { name: file.name, status: "done", saved, skipped };
        setProgress([...statuses]);

      } catch (err) {
        console.log("FILE ERROR:", err.message, err);
        if (err.message === PASSWORD_REQUIRED) {
          setLoading(false);
          setPasswordPrompt({ files, index: i, passwordMap });
          statuses[i] = { name: file.name, status: "locked" };
          setProgress([...statuses]);
          return;
        }
        statuses[i] = { name: file.name, status: "error", error: err.message };
        setProgress([...statuses]);
      }
    }

    setLoading(false);
    const anyDone = statuses.some(s => s.status === "done");
    if (anyDone) onDataLoaded();
  };

  const handleOverlapProceed = async () => {
    const { transactions, statementType, fileName, fileIndex } = overlapWarning;
    setOverlapWarning(null);
    setLoading(true);
    const { saved, skipped } = await saveUpload(transactions, fileName, statementType);
    setProgress(prev => prev.map((p, i) =>
      i === fileIndex ? { ...p, status: "done", saved, skipped } : p
    ));
    setLoading(false);
    onDataLoaded();
  };

  const statusIcon = (status) => {
    switch (status) {
      case "done": return { name: "checkmark-circle", color: "#10b981" };
      case "error": return { name: "close-circle", color: "#ef4444" };
      case "locked": return { name: "lock-closed", color: "#f59e0b" };
      case "warning": return { name: "warning", color: "#f59e0b" };
      case "processing": return { name: "hourglass", color: "#6366f1" };
      default: return { name: "document", color: "#9ca3af" };
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.emoji}>💰</Text>
        <Text style={styles.title}>FinanceAI</Text>
        <Text style={styles.subtitle}>Your private, on-device finance assistant</Text>
      </View>

      {/* Privacy Badge */}
      <View style={styles.privacyBadge}>
        <Ionicons name="lock-closed" size={14} color="#16a34a" />
        <Text style={styles.privacyText}>Your data never leaves your device</Text>
      </View>

      {/* Existing uploads */}
      {existingUploads.length > 0 && !overlapWarning && (
        <View style={styles.infoBanner}>
          <Ionicons name="folder" size={14} color="#4f46e5" />
          <Text style={styles.infoText}>
            {existingUploads.length} file(s) previously uploaded. Add more to grow your history.
          </Text>
        </View>
      )}

      {/* Overlap Warning */}
      {overlapWarning && (
        <View style={styles.warningCard}>
          <Text style={styles.warningTitle}>⚠️ Possible Duplicate Statement</Text>
          <Text style={styles.warningFile}>{overlapWarning.fileName}</Text>
          <View style={styles.overlapStats}>
            <View style={styles.overlapRow}>
              <Text style={styles.overlapLabel}>Total transactions</Text>
              <Text style={styles.overlapValue}>{overlapWarning.overlap.total}</Text>
            </View>
            <View style={styles.overlapRow}>
              <Text style={styles.overlapLabel}>Already exist</Text>
              <Text style={[styles.overlapValue, { color: "#ef4444" }]}>{overlapWarning.overlap.overlapping}</Text>
            </View>
            <View style={styles.overlapRow}>
              <Text style={styles.overlapLabel}>New transactions</Text>
              <Text style={[styles.overlapValue, { color: "#10b981" }]}>{overlapWarning.overlap.new}</Text>
            </View>
            <View style={styles.overlapRow}>
              <Text style={styles.overlapLabel}>Overlap</Text>
              <Text style={[styles.overlapValue, { color: "#f59e0b" }]}>{overlapWarning.overlap.overlapPct}%</Text>
            </View>
          </View>
          <View style={styles.warningButtons}>
            <TouchableOpacity style={styles.proceedBtn} onPress={handleOverlapProceed}>
              <Text style={styles.proceedText}>Proceed Anyway</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={() => { setOverlapWarning(null); onDataLoaded(); }}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Upload Options */}
      {!overlapWarning && (
        <View style={styles.uploadOptions}>

          {/* Upload PDF/CSV */}
          <TouchableOpacity
            style={styles.uploadBtn}
            onPress={pickFiles}
            disabled={loading}
          >
            <Ionicons name="cloud-upload" size={32} color="#6366f1" />
            <Text style={styles.uploadBtnTitle}>Upload Bank Statement</Text>
            <Text style={styles.uploadBtnSub}>CSV or PDF • Multiple files supported</Text>
          </TouchableOpacity>

          {/* SMS Sync — Android only */}
          {Platform.OS === "android" && (
            <TouchableOpacity
              style={[styles.smsBtn, syncingSMS && styles.btnDisabled]}
              onPress={syncSMS}
              disabled={syncingSMS}
            >
              {syncingSMS ? (
                <ActivityIndicator color="#ffffff" size="small" />
              ) : (
                <Ionicons name="chatbubble-ellipses" size={24} color="#ffffff" />
              )}
              <Text style={styles.smsBtnText}>
                {syncingSMS ? "Syncing SMS..." : "Sync Bank SMS"}
              </Text>
              <Text style={styles.smsBtnSub}>Auto-read transaction messages</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Progress */}
      {progress.length > 0 && (
        <View style={styles.progressContainer}>
          {progress.map((p, i) => {
            const icon = statusIcon(p.status);
            return (
              <View key={i} style={styles.progressItem}>
                <Ionicons name={icon.name} size={18} color={icon.color} />
                <Text style={styles.progressName} numberOfLines={1}>{p.name}</Text>
                {p.status === "done" && (
                  <Text style={styles.progressCount}>{p.saved} saved</Text>
                )}
              </View>
            );
          })}
        </View>
      )}

      {/* Loading */}
      {loading && (
        <View style={styles.loadingRow}>
          <ActivityIndicator color="#6366f1" size="small" />
          <Text style={styles.loadingText}>Processing files...</Text>
        </View>
      )}

      {/* Error */}
      {error !== "" && (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>⚠️ {error}</Text>
        </View>
      )}
      {/* Clear Data — for testing */}
      <TouchableOpacity
        style={{ marginTop: 20, padding: 10 }}
        onPress={async () => {
          const { clearAllData } = await import("../utils/storageService");
          await clearAllData();
          alert("All data cleared!");
        }}
      >
        <Text style={{ color: "#ef4444", fontSize: 12, textAlign: "center" }}>
          🗑️ Clear All Data
        </Text>
      </TouchableOpacity>
      {/* Supported Banks */}
      {!overlapWarning && progress.length === 0 && (
        <View style={styles.banksContainer}>
          <Text style={styles.banksTitle}>Works with statements from</Text>
          <Text style={styles.banksText}>HDFC • SBI • ICICI • Axis • Kotak • Yes Bank & more</Text>
        </View>
      )}

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f3ff" },
  content: { padding: 24, alignItems: "center" },
  header: { alignItems: "center", marginBottom: 20, marginTop: 40 },
  emoji: { fontSize: 48, marginBottom: 8 },
  title: { fontSize: 28, fontWeight: "800", color: "#1f2937" },
  subtitle: { fontSize: 14, color: "#6b7280", marginTop: 4 },
  privacyBadge: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: "#f0fdf4", borderWidth: 1, borderColor: "#bbf7d0",
    borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8,
    marginBottom: 16,
  },
  privacyText: { fontSize: 12, color: "#16a34a", fontWeight: "600" },
  infoBanner: {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: "#eef2ff", borderWidth: 1, borderColor: "#c7d2fe",
    borderRadius: 10, padding: 12, marginBottom: 16, width: "100%",
  },
  infoText: { fontSize: 12, color: "#4f46e5", flex: 1 },
  uploadOptions: { width: "100%", gap: 12, marginBottom: 20 },
  uploadBtn: {
    backgroundColor: "#ffffff", borderWidth: 2, borderColor: "#e0e7ff",
    borderStyle: "dashed", borderRadius: 16, padding: 28,
    alignItems: "center", gap: 8,
  },
  uploadBtnTitle: { fontSize: 16, fontWeight: "700", color: "#1f2937" },
  uploadBtnSub: { fontSize: 12, color: "#9ca3af" },
  smsBtn: {
    backgroundColor: "#6366f1", borderRadius: 16, padding: 20,
    alignItems: "center", gap: 6,
  },
  btnDisabled: { opacity: 0.6 },
  smsBtnText: { fontSize: 16, fontWeight: "700", color: "#ffffff" },
  smsBtnSub: { fontSize: 12, color: "#c7d2fe" },
  progressContainer: { width: "100%", gap: 8, marginBottom: 16 },
  progressItem: {
    flexDirection: "row", alignItems: "center", gap: 10,
    backgroundColor: "#ffffff", borderRadius: 10, padding: 12,
  },
  progressName: { flex: 1, fontSize: 13, color: "#374151" },
  progressCount: { fontSize: 12, color: "#6b7280" },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 16 },
  loadingText: { color: "#6366f1", fontSize: 14 },
  errorBox: {
    backgroundColor: "#fef2f2", borderWidth: 1, borderColor: "#fecaca",
    borderRadius: 10, padding: 12, width: "100%", marginBottom: 16,
  },
  errorText: { color: "#dc2626", fontSize: 13 },
  banksContainer: { alignItems: "center", marginTop: 16 },
  banksTitle: { fontSize: 12, color: "#6b7280", fontWeight: "600", marginBottom: 4 },
  banksText: { fontSize: 11, color: "#9ca3af", textAlign: "center" },
  warningCard: {
    backgroundColor: "#fffbeb", borderWidth: 2, borderColor: "#fcd34d",
    borderRadius: 16, padding: 20, width: "100%", marginBottom: 16,
  },
  warningTitle: { fontSize: 16, fontWeight: "700", color: "#92400e", textAlign: "center", marginBottom: 4 },
  warningFile: { fontSize: 13, color: "#b45309", textAlign: "center", marginBottom: 12 },
  overlapStats: { backgroundColor: "#ffffff", borderRadius: 10, padding: 12, marginBottom: 12 },
  overlapRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
  overlapLabel: { fontSize: 13, color: "#6b7280" },
  overlapValue: { fontSize: 13, fontWeight: "700", color: "#1f2937" },
  warningButtons: { flexDirection: "row", gap: 10 },
  proceedBtn: {
    flex: 1, backgroundColor: "#f59e0b", borderRadius: 10,
    padding: 12, alignItems: "center",
  },
  proceedText: { color: "#ffffff", fontWeight: "700", fontSize: 14 },
  cancelBtn: {
    flex: 1, backgroundColor: "#f3f4f6", borderRadius: 10,
    padding: 12, alignItems: "center",
  },
  cancelText: { color: "#4b5563", fontWeight: "700", fontSize: 14 },
});