import * as SQLite from "expo-sqlite";

let db = null;

// ─── Open / Init DB ────────────────────────────────────────────────────────
const getDB = async () => {
  if (db) return db;
  db = await SQLite.openDatabaseAsync("financeai.db");

  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS transactions (
      uid TEXT PRIMARY KEY,
      date TEXT,
      description TEXT,
      amount REAL,
      category TEXT,
      type TEXT,
      source TEXT,
      statementType TEXT,
      uploadId TEXT,
      fingerprint TEXT UNIQUE
    );

    CREATE TABLE IF NOT EXISTS uploads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uploadId TEXT UNIQUE,
      fileName TEXT,
      statementType TEXT,
      uploadedAt TEXT,
      transactionCount INTEGER,
      skippedDuplicates INTEGER
    );
  `);

  return db;
};

// ─── Generate fingerprint for duplicate detection ─────────────────────────
const txnFingerprint = (t) => {
  const desc = t.description?.trim().toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/private|limited|ltd|india|pvt/gi, "")
    .trim();
  return `${t.date}_${desc}_${Math.abs(t.amount).toFixed(2)}`;
};

// ─── Check overlap before saving ─────────────────────────────────────────
export const checkOverlap = async (transactions) => {
  const existing = await loadAllTransactions();
  const existingFPs = new Set(existing.map(t => txnFingerprint(t)));

  const overlapping = transactions.filter(t => existingFPs.has(txnFingerprint(t)));
  const overlapPct = transactions.length > 0
    ? (overlapping.length / transactions.length) * 100
    : 0;

  return {
    total: transactions.length,
    overlapping: overlapping.length,
    new: transactions.length - overlapping.length,
    overlapPct: parseFloat(overlapPct.toFixed(1)),
    isDuplicate: overlapPct >= 80,
    isPartial: overlapPct >= 30 && overlapPct < 80,
  };
};

// ─── Save transactions from upload ───────────────────────────────────────
export const saveUpload = async (transactions, fileName, statementType) => {
  const db = await getDB();
  const uploadId = `${fileName}_${Date.now()}`;

  // Get existing fingerprints
  const existing = await db.getAllAsync("SELECT fingerprint FROM transactions");
  const existingFingerprints = new Set(existing.map(r => r.fingerprint));

  // Filter duplicates
  const unique = transactions.filter(
    t => !existingFingerprints.has(txnFingerprint(t))
  );
  const skipped = transactions.length - unique.length;

  // Save upload metadata
  await db.runAsync(
    `INSERT INTO uploads (uploadId, fileName, statementType, uploadedAt, transactionCount, skippedDuplicates)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [uploadId, fileName, statementType, new Date().toISOString(), unique.length, skipped]
  );

  // Save unique transactions
  for (const t of unique) {
    const fp = txnFingerprint(t);
    await db.runAsync(
      `INSERT OR IGNORE INTO transactions 
       (uid, date, description, amount, category, type, source, statementType, uploadId, fingerprint)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        `${uploadId}_${Math.random()}`,
        t.date, t.description, t.amount,
        t.category, t.type, fileName,
        statementType, uploadId, fp
      ]
    );
  }

  return { uploadId, saved: unique.length, skipped };
};

// ─── Save SMS transactions ────────────────────────────────────────────────
export const saveSMSTransactions = async (transactions) => {
  const db = await getDB();
  const existing = await db.getAllAsync("SELECT fingerprint FROM transactions");
  const existingFPs = new Set(existing.map(r => r.fingerprint));

  let saved = 0;
  for (const t of transactions) {
    const fp = txnFingerprint(t);
    if (existingFPs.has(fp)) continue;
    await db.runAsync(
      `INSERT OR IGNORE INTO transactions
       (uid, date, description, amount, category, type, source, statementType, uploadId, fingerprint)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        `sms_${Date.now()}_${Math.random()}`,
        t.date, t.description, t.amount,
        t.category, t.type, "SMS",
        "savings", "sms", fp
      ]
    );
    saved++;
  }
  return saved;
};

// ─── Load all transactions ────────────────────────────────────────────────
export const loadAllTransactions = async () => {
  const db = await getDB();
  return await db.getAllAsync("SELECT * FROM transactions ORDER BY date DESC");
};

// ─── Load all uploads ─────────────────────────────────────────────────────
export const loadUploads = async () => {
  const db = await getDB();
  return await db.getAllAsync("SELECT * FROM uploads ORDER BY uploadedAt DESC");
};

// ─── Delete upload and its transactions ──────────────────────────────────
export const deleteUpload = async (uploadId) => {
  const db = await getDB();
  await db.runAsync("DELETE FROM transactions WHERE uploadId = ?", [uploadId]);
  await db.runAsync("DELETE FROM uploads WHERE uploadId = ?", [uploadId]);
};

// ─── Clear all data ───────────────────────────────────────────────────────
export const clearAllData = async () => {
  const db = await getDB();
  await db.execAsync("DELETE FROM transactions; DELETE FROM uploads;");
};

// ─── Get monthly trends ───────────────────────────────────────────────────
export const getMonthlyTrends = async () => {
  const transactions = await loadAllTransactions();
  const debits = transactions.filter(t => t.amount < 0);
  const trends = {};

  debits.forEach(t => {
    const parts = t.date?.split(/[-/]/);
    if (!parts || parts.length < 2) return;

    let month, year;
    if (parts[0].length === 4) {
      year = parts[0]; month = parts[1];
    } else {
      month = parts[1]; year = parts[2];
    }

    const key = `${year}-${month}`;
    const cat = t.category || "Other";
    if (!trends[key]) trends[key] = {};
    if (!trends[key][cat]) trends[key][cat] = 0;
    trends[key][cat] += Math.abs(t.amount);
  });

  return trends;
};