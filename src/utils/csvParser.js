import Papa from "papaparse";

// Keywords to auto-categorize transactions
const CATEGORY_RULES = {
  "Food & Dining": ["swiggy", "zomato", "restaurant", "cafe", "food", "pizza", "burger", "hotel", "eat"],
  "Shopping": ["amazon", "flipkart", "myntra", "meesho", "shop", "store", "mart", "retail"],
  "Transport": ["uber", "ola", "rapido", "petrol", "fuel", "metro", "bus", "auto", "cab"],
  "Entertainment": ["netflix", "spotify", "prime", "hotstar", "movie", "cinema", "game"],
  "Health": ["pharmacy", "medical", "hospital", "clinic", "doctor", "medicine", "apollo"],
  "Utilities": ["electricity", "water", "gas", "bill", "recharge", "broadband", "wifi", "jio", "airtel"],
  "Education": ["udemy", "coursera", "college", "school", "fees", "book", "course"],
  "Transfer": ["upi", "neft", "imps", "transfer", "sent", "received", "payment"],
};

// Auto detect category based on transaction description
const detectCategory = (description) => {
  if (!description) return "Other";
  const lower = description.toLowerCase();
  for (const [category, keywords] of Object.entries(CATEGORY_RULES)) {
    if (keywords.some(k => lower.includes(k))) return category;
  }
  return "Other";
};

// Try to detect which column is which across different bank CSV formats
const detectColumns = (headers) => {
  const lower = headers.map(h => h?.toLowerCase().trim());

  const dateCol = lower.findIndex(h => h.includes("date"));
  const descCol = lower.findIndex(h =>
    h.includes("description") || h.includes("narration") ||
    h.includes("particulars") || h.includes("remarks") || h.includes("details")
  );
  const debitCol = lower.findIndex(h => h.includes("debit") || h.includes("withdrawal"));
  const creditCol = lower.findIndex(h => h.includes("credit") || h.includes("deposit"));
  const amountCol = lower.findIndex(h => h.includes("amount") && !h.includes("debit") && !h.includes("credit"));

  return { dateCol, descCol, debitCol, creditCol, amountCol };
};

// Parse a number string — remove commas, spaces etc.
const parseAmount = (val) => {
  if (!val || val.toString().trim() === "" || val.toString().trim() === "-") return 0;
  return parseFloat(val.toString().replace(/[^0-9.-]/g, "")) || 0;
};

export const parseCSV = (file) => {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      skipEmptyLines: true,
      dynamicTyping: false,
      complete: (results) => {
        try {
          const rows = results.data;
          if (rows.length < 2) {
            reject("CSV file is empty or invalid.");
            return;
          }

          // Find header row (first row with date-like content)
          let headerIndex = 0;
          for (let i = 0; i < Math.min(5, rows.length); i++) {
            const row = rows[i].map(c => c?.toLowerCase() || "");
            if (row.some(c => c.includes("date"))) {
              headerIndex = i;
              break;
            }
          }

          const headers = rows[headerIndex];
          const { dateCol, descCol, debitCol, creditCol, amountCol } = detectColumns(headers);
          const transactions = [];

          for (let i = headerIndex + 1; i < rows.length; i++) {
            const row = rows[i];
            if (!row || row.length < 2) continue;

            const date = dateCol >= 0 ? row[dateCol]?.trim() : "";
            const description = descCol >= 0 ? row[descCol]?.trim() : "Unknown";
            if (!date) continue;

            let amount = 0;
            if (debitCol >= 0 || creditCol >= 0) {
              const debit = parseAmount(debitCol >= 0 ? row[debitCol] : 0);
              const credit = parseAmount(creditCol >= 0 ? row[creditCol] : 0);
              amount = credit > 0 ? credit : -debit;
            } else if (amountCol >= 0) {
              amount = parseAmount(row[amountCol]);
            }

            if (amount === 0) continue;

            transactions.push({
              id: `txn_${i}`,
              date,
              description,
              amount,
              category: detectCategory(description),
              type: amount > 0 ? "credit" : "debit",
            });
          }

          if (transactions.length === 0) {
            reject("No valid transactions found. Please check your CSV format.");
            return;
          }

          resolve(transactions);
        } catch (err) {
          reject("Failed to parse CSV: " + err.message);
        }
      },
      error: (err) => reject("CSV read error: " + err.message),
    });
  });
};