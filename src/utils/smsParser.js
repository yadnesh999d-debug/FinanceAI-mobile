// ─── Category Rules ───────────────────────────────────────────────────────
const CATEGORY_RULES = {
  "Food & Dining": ["swiggy", "zomato", "restaurant", "cafe", "food", "pizza", "burger", "dominos", "kfc", "mcdonalds"],
  "Shopping": ["amazon", "flipkart", "myntra", "meesho", "zepto", "blinkit", "bigbasket", "shop", "store", "mart"],
  "Transport": ["uber", "ola", "rapido", "redbus", "petrol", "fuel", "metro", "fastag"],
  "Travel": ["irctc", "railway", "hotel", "flight", "makemytrip", "goibibo", "airbnb", "oyo"],
  "Entertainment": ["netflix", "spotify", "prime", "hotstar", "movie", "cinema", "youtube"],
  "Health": ["pharmacy", "medical", "hospital", "clinic", "doctor", "medicine", "apollo", "1mg"],
  "Utilities": ["electricity", "water", "gas", "bill", "recharge", "broadband", "jio", "airtel", "bsnl"],
  "Education": ["udemy", "coursera", "college", "school", "fees", "book", "course", "byju"],
  "Transfer": ["upi", "neft", "imps", "transfer", "sent", "received", "payment"],
};

const detectCategory = (description) => {
  if (!description) return "Other";
  const lower = description.toLowerCase();
  for (const [cat, keywords] of Object.entries(CATEGORY_RULES)) {
    if (keywords.some(k => lower.includes(k))) return cat;
  }
  return "Other";
};

// ─── Check if SMS is a bank transaction SMS ───────────────────────────────
const isTransactionSMS = (body) => {
  if (!body) return false;
  const lower = body.toLowerCase();

  // Must have amount indicator
  const hasAmount = /rs\.?\s*\d|inr\s*\d|\d+\.\d{2}/.test(lower);

  // Must have transaction keyword
  const hasTransactionKeyword =
    lower.includes("debited") ||
    lower.includes("credited") ||
    lower.includes("spent") ||
    lower.includes("withdrawn") ||
    lower.includes("transferred") ||
    lower.includes("payment") ||
    lower.includes("purchase") ||
    lower.includes("transaction") ||
    lower.includes("a/c") ||
    lower.includes("acct");

  // Must NOT be OTP or promotional
  const isOTP = lower.includes("otp") || lower.includes("one time password");
  const isPromo =
    lower.includes("congratulations") ||
    lower.includes("offer") ||
    lower.includes("discount") ||
    lower.includes("cashback offer") ||
    lower.includes("pre-approved");

  return hasAmount && hasTransactionKeyword && !isOTP && !isPromo;
};

// ─── Extract amount from SMS ───────────────────────────────────────────────
const extractAmount = (body) => {
  // Match patterns like: Rs.412, INR 1,234.56, Rs 5000, INR412.00
  const patterns = [
    /(?:rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i,
    /([\d,]+(?:\.\d{1,2})?)\s*(?:rs\.?|inr)/i,
  ];
  for (const p of patterns) {
    const match = body.match(p);
    if (match) {
      return parseFloat(match[1].replace(/,/g, ""));
    }
  }
  return 0;
};

// ─── Extract date from SMS ────────────────────────────────────────────────
const extractDate = (body, smsDate) => {
  // Try to find date in SMS body first
  const patterns = [
    /(\d{2}[-/]\d{2}[-/]\d{4})/,
    /(\d{2}[-/]\d{2}[-/]\d{2})/,
    /(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\s+\d{4})/i,
  ];
  for (const p of patterns) {
    const match = body.match(p);
    if (match) return match[1];
  }
  // Fall back to SMS received date
  if (smsDate) {
    const d = new Date(smsDate * 1000); // SMS date is Unix timestamp
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  }
  return new Date().toLocaleDateString("en-IN");
};

// ─── Extract merchant/description from SMS ────────────────────────────────
const extractDescription = (body) => {
  // Common patterns for merchant name in SMS
  const patterns = [
    /(?:at|to|from|@)\s+([A-Za-z0-9 ._*-]{3,30}?)(?:\s+on|\s+for|\s+via|\.|,|$)/i,
    /(?:spent at|paid to|purchase at)\s+([A-Za-z0-9 ._*-]{3,30})/i,
  ];
  for (const p of patterns) {
    const match = body.match(p);
    if (match) return match[1].trim();
  }
  // Fall back — extract bank name from sender
  return "Bank Transaction";
};

// ─── Determine if debit or credit ────────────────────────────────────────
const determineType = (body) => {
  const lower = body.toLowerCase();
  if (
    lower.includes("credited") ||
    lower.includes("received") ||
    lower.includes("deposited") ||
    lower.includes("refund")
  ) return "credit";
  return "debit"; // default to debit
};

// ─── Main SMS Parser ──────────────────────────────────────────────────────
export const parseSMSTransactions = (smsList) => {
  const transactions = [];

  smsList.forEach((sms, idx) => {
    const body = sms.body || sms.message || "";
    const smsDate = sms.date || sms.timestamp;

    // Filter — only process bank transaction SMS
    if (!isTransactionSMS(body)) return;

    const amount = extractAmount(body);
    if (!amount || amount <= 0) return;

    const date = extractDate(body, smsDate);
    const description = extractDescription(body);
    const type = determineType(body);

    transactions.push({
      id: `sms_${idx}_${Date.now()}`,
      date,
      description,
      amount: type === "credit" ? amount : -amount,
      category: detectCategory(description + " " + body),
      type,
      source: "SMS",
    });
  });

  return transactions;
};

// ─── Filter only new SMS since last sync ─────────────────────────────────
export const filterNewSMS = (smsList, lastSyncTimestamp) => {
  if (!lastSyncTimestamp) return smsList;
  return smsList.filter(sms => {
    const smsTime = sms.date || sms.timestamp || 0;
    return smsTime > lastSyncTimestamp;
  });
};