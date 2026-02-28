import * as FileSystem from "expo-file-system";
import { decompressSync, strFromU8 } from "fflate";

// ─── Category Rules ───────────────────────────────────────────────────────
const CATEGORY_RULES = {
  "Food & Dining": ["swiggy", "zomato", "restaurant", "cafe", "food", "pizza", "burger", "kanchi", "lemon tree", "dominos", "kfc", "mcdonalds"],
  "Shopping": ["amazon", "flipkart", "myntra", "meesho", "zepto", "blinkit", "shop", "store", "mart", "retail", "bigbasket"],
  "Transport": ["uber", "ola", "rapido", "redbus", "petrol", "fuel", "metro", "bus", "auto", "cab", "fastag"],
  "Travel": ["irctc", "railway", "hotel", "flight", "makemytrip", "goibibo", "airbnb", "oyo", "red fox", "cleartrip"],
  "Entertainment": ["netflix", "spotify", "prime", "hotstar", "movie", "cinema", "game", "youtube"],
  "Health": ["pharmacy", "medical", "hospital", "clinic", "doctor", "medicine", "apollo", "1mg", "practo"],
  "Utilities": ["electricity", "water", "gas", "bill", "recharge", "broadband", "wifi", "jio", "airtel", "bsnl", "vodafone"],
  "Education": ["udemy", "coursera", "college", "school", "fees", "book", "course", "byju", "unacademy"],
  "Transfer": ["upi", "neft", "imps", "transfer", "sent", "received", "payment", "cc payment"],
};

const detectCategory = (desc) => {
  if (!desc) return "Other";
  const lower = desc.toLowerCase();
  for (const [cat, keywords] of Object.entries(CATEGORY_RULES)) {
    if (keywords.some(k => lower.includes(k))) return cat;
  }
  return "Other";
};

const parseAmount = (val) => {
  if (!val) return 0;
  return parseFloat(val.toString().replace(/[^0-9.]/g, "")) || 0;
};

// ─── Convert base64 to Uint8Array ─────────────────────────────────────────
const base64ToUint8Array = (base64) => {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

// ─── Extract text from PDF using fflate decompression ────────────────────
const extractTextFromPDF = async (uri, password = "") => {
  try {
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: "base64",
    });

    const pdfBytes = base64ToUint8Array(base64);
    const pdfStr = Array.from(pdfBytes).map(b => String.fromCharCode(b)).join("");

    let fullText = "";

    // Find all FlateDecode compressed streams and decompress them
    const streamRegex = /<<[^>]*\/Filter\s*\/FlateDecode[^>]*>>[\s\r\n]*stream[\r\n]([\s\S]*?)endstream/g;
    let match;

    while ((match = streamRegex.exec(pdfStr)) !== null) {
      try {
        const streamData = match[1];
        // Convert stream string to Uint8Array
        const streamBytes = new Uint8Array(streamData.length);
        for (let i = 0; i < streamData.length; i++) {
          streamBytes[i] = streamData.charCodeAt(i) & 0xff;
        }

        // Decompress using fflate
        const decompressed = decompressSync(streamBytes);
        const decompressedStr = strFromU8(decompressed);

        // Extract text from decompressed PDF content stream
        // Look for text rendering operators
        const textBlocks = decompressedStr.match(/\(([^\)\\]{1,200})\)\s*(?:Tj|TJ|'|")/g) || [];
        textBlocks.forEach(block => {
          const text = block
            .replace(/\([^\)]*\)\s*(?:Tj|TJ|'|")/g, (m) => {
              return m.match(/\((.*)\)/)?.[1] || "";
            })
            .replace(/\\n/g, "\n")
            .replace(/\\r/g, " ")
            .replace(/\\\(/g, "(")
            .replace(/\\\)/g, ")")
            .trim();
          if (text.length > 1) fullText += text + " ";
        });

        // Also extract array text objects like [(text) -100 (more)] TJ
        const arrayBlocks = decompressedStr.match(/\[([^\]]+)\]\s*TJ/g) || [];
        arrayBlocks.forEach(block => {
          const texts = block.match(/\(([^\)\\]{1,100})\)/g) || [];
          texts.forEach(t => {
            const clean = t.slice(1, -1)
              .replace(/\\n/g, "\n")
              .replace(/\\\(/g, "(")
              .replace(/\\\)/g, ")")
              .trim();
            if (clean.length > 1) fullText += clean + " ";
          });
        });

      } catch (decompErr) {
        // Skip streams that fail to decompress
      }
    }

    // Also try uncompressed text objects directly
    const directText = pdfStr.match(/\(([^\)\\]{2,100})\)\s*(?:Tj|TJ)/g) || [];
    directText.forEach(block => {
      const text = block.match(/\((.*)\)/)?.[1] || "";
      const readable = text.replace(/[^\x20-\x7E]/g, "").trim();
      if (readable.length > 2) fullText += readable + " ";
    });

    console.log("Extracted text length:", fullText.length);
    console.log("Text sample:", fullText.substring(0, 500));

    return fullText;
  } catch (err) {
    throw new Error("Failed to read PDF: " + err.message);
  }
};

// ─── Universal Transaction Parser ─────────────────────────────────────────
const parseTransactions = (text) => {
  const transactions = [];
  const lines = text
    .split(/\n|(?=\d{2}[\/\-]\d{2}[\/\-]\d{4})/)
    .map(l => l.trim())
    .filter(l => l.length > 5);

  const dateRegex = /\b(\d{2}[\/\-]\d{2}[\/\-]\d{4}|\d{4}[\/\-]\d{2}[\/\-]\d{2}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\s+\d{4})\b/i;
  const amountRegex = /\b(\d{1,3}(?:,\d{3})*\.\d{2})\b/g;

  const skipKeywords = [
    "opening balance", "closing balance", "statement", "billing",
    "due date", "credit limit", "minimum", "available", "total amount",
    "finance charge", "previous", "gstin"
  ];

  lines.forEach((line, idx) => {
    const lower = line.toLowerCase();
    if (skipKeywords.some(k => lower.includes(k))) return;

    const dateMatch = line.match(dateRegex);
    if (!dateMatch) return;

    const amounts = [...line.matchAll(amountRegex)]
      .map(m => parseAmount(m[1]))
      .filter(n => n > 0);
    if (amounts.length === 0) return;

    const description = line
      .replace(dateRegex, "")
      .replace(/\d{2}:\d{2}/g, "")
      .replace(/\|/g, "")
      .replace(/[+\-]\s*\d{1,4}\b(?!\.\d)/g, "")
      .replace(/\bC\b/g, "")
      .replace(/\b[CD]R\b/gi, "")
      .replace(/\b\d{1,3}(?:,\d{3})*\.\d{2}\b/g, "")
      .replace(/\s{2,}/g, " ")
      .trim();

    if (!description || description.length < 2) return;

    const amount = amounts[0];
    const isCredit =
      lower.includes(" cr ") ||
      lower.includes("credit") ||
      lower.includes("deposit") ||
      lower.includes("refund") ||
      lower.includes("cashback") ||
      lower.includes("reversal");

    transactions.push({
      id: `pdf_txn_${idx}`,
      date: dateMatch[1],
      description,
      amount: isCredit ? amount : -amount,
      category: detectCategory(description),
      type: isCredit ? "credit" : "debit",
    });
  });

  return transactions;
};

// ─── Extract payment from credit card header ──────────────────────────────
const extractCreditCardPayment = (text) => {
  console.log("PAYMENT SECTION:", text.substring(text.indexOf("PREVIOUS"), text.indexOf("PREVIOUS") + 200));
  const payments = [];

  const sectionPattern = /PREVIOUS\s+STATEMENT\s+DUES\s+PAYMENTS\/CREDITS\s+RECEIVED\s+PURCHASES\/DEBIT\s+FINANCE\s+CHARGES\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})/i;
  const match = text.match(sectionPattern);

  if (match) {
    const paymentAmount = parseAmount(match[2]);
    if (paymentAmount > 0) {
      payments.push({
        id: "payment_received",
        date: new Date().toLocaleDateString("en-IN"),
        description: "Payment to Bank",
        amount: paymentAmount,
        category: "Transfer",
        type: "credit",
      });
    }
  }

  console.log("PAYMENTS FOUND:", payments);
  return payments;
};

// ─── Detect statement type ────────────────────────────────────────────────
const detectStatementType = (text) => {
  const lower = text.toLowerCase();
  const signals = [
    "credit card", "card statement", "minimum due",
    "total amount due", "credit limit", "reward points", "billing cycle"
  ];
  return signals.filter(s => lower.includes(s)).length >= 2
    ? "credit_card"
    : "savings";
};

export const PASSWORD_REQUIRED = "PASSWORD_REQUIRED";

export const parsePDF = async (uri, password = "") => {
  try {
    const text = await extractTextFromPDF(uri, password);

    if (!text || text.trim().length < 50) {
      throw new Error("Could not read this PDF. Please try uploading a CSV instead.");
    }

    const transactions = parseTransactions(text);
    const statementType = detectStatementType(text);

    // For credit card statements extract payment from header
    if (statementType === "credit_card") {
      const payments = extractCreditCardPayment(text);
      transactions.push(...payments);
    }

    if (transactions.length === 0) {
      throw new Error("No transactions found in this PDF. Please try uploading a CSV instead.");
    }

    return { transactions, statementType };
  } catch (err) {
    if (err.message === PASSWORD_REQUIRED) throw err;
    throw new Error(err.message || "Failed to parse PDF.");
  }
};