const OLLAMA_URL = "http://192.168.1.41:11434/api/chat"; // your laptop IP
const MODEL = "llama3.2";

// Build a summary of transactions to give AI context
const buildFinancialContext = (transactions) => {
  // Handle enriched object from AIChat (with history) or plain array
  const txnArray = Array.isArray(transactions) ? transactions : (transactions?.current || []);
  const historyContext = !Array.isArray(transactions) ? (transactions?.historyContext || "") : "";
  const monthCount = !Array.isArray(transactions) ? (transactions?.monthCount || 0) : 0;

  if (!txnArray || txnArray.length === 0) return "No transaction data available.";

  const debits = txnArray.filter(t => t.amount < 0);
  const credits = txnArray.filter(t => t.amount > 0);
  const totalSpent = debits.reduce((sum, t) => sum + Math.abs(t.amount), 0);
  const totalIncome = credits.reduce((sum, t) => sum + t.amount, 0);

  const categoryMap = {};
  debits.forEach(t => {
    const cat = t.category || "Other";
    categoryMap[cat] = (categoryMap[cat] || 0) + Math.abs(t.amount);
  });

  const categoryBreakdown = Object.entries(categoryMap)
    .sort((a, b) => b[1] - a[1])
    .map(([cat, amt]) => `${cat}: ₹${amt.toFixed(2)}`)
    .join(", ");

  // Top 5 transactions per category
  const topTxnsByCategory = {};
  Object.keys(categoryMap).forEach(cat => {
    topTxnsByCategory[cat] = debits
      .filter(t => (t.category || "Other") === cat)
      .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
      .slice(0, 5)
      .map(t => `  • ${t.description} (₹${Math.abs(t.amount).toFixed(2)}) on ${t.date}`)
      .join("\n");
  });

  const topTxnsText = Object.entries(topTxnsByCategory)
    .sort((a, b) => categoryMap[b[0]] - categoryMap[a[0]])
    .map(([cat, txns]) => `${cat}:\n${txns}`)
    .join("\n\n");

  return `
User's Current Financial Summary:
- Total Transactions: ${txnArray.length}
- Total Income: ₹${totalIncome.toFixed(2)}
- Total Spent: ₹${totalSpent.toFixed(2)}
- Net Savings: ₹${(totalIncome - totalSpent).toFixed(2)}
- Spending by Category: ${categoryBreakdown}

Top Transactions by Category:
${topTxnsText}
${monthCount > 1 ? historyContext : ""}
  `;
};

// Send a message to Ollama and get a response
export const chatWithOllama = async (userMessage, transactions, conversationHistory = []) => {
  const financialContext = buildFinancialContext(transactions);

  const systemPrompt = `You are a personal finance assistant. You have access to the user's banking data.
${financialContext}
Answer the user's questions based on this data. Be concise, helpful, and friendly.
Use ₹ for currency. Give actionable suggestions when relevant.`;

  const messages = [
    ...conversationHistory,
    { role: "user", content: userMessage }
  ];

  try {
    const res = await fetch(OLLAMA_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          ...messages
        ],
        stream: false
      })
    });

    const data = await res.json();
    return data.message?.content || "Sorry, I couldn't process that.";
  } catch (err) {
    console.error("Ollama error:", err);
    return "⚠️ Ollama is not running. Please start it with `ollama serve` in your terminal.";
  }
};

// Generate automatic suggestions based on transactions
export const generateSuggestions = async (transactions) => {
  const financialContext = buildFinancialContext(transactions);

  const prompt = `Based on this financial data, give exactly 4 short, practical money-saving suggestions.
${financialContext}
Format each suggestion as a single sentence starting with an emoji. No numbering.`;

  try {
    const res = await fetch(OLLAMA_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: "user", content: prompt }],
        stream: false
      })
    });

    const data = await res.json();
    const text = data.message?.content || "";
    return text.split("\n").filter(line => line.trim().length > 0).slice(0, 4);
  } catch (err) {
    console.error("Ollama error:", err);
    return ["⚠️ Start Ollama with `ollama serve` to get AI suggestions."];
  }
};