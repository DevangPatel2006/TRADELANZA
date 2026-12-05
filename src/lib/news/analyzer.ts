import crypto from "crypto";
import type {
  NewsAnalysis,
  NewsArticle,
  NewsAssetImpact,
  NewsTag,
  SentimentLabel,
} from "@/types/trading";

export function canonicalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function createArticleId(canonicalKey: string): string {
  return crypto.createHash("sha256").update(canonicalKey).digest("hex").slice(0, 16);
}

const TAG_PATTERNS: { tag: NewsTag; regex: RegExp }[] = [
  { tag: "BTC", regex: /\b(bitcoin|btc|satoshi|halving|microstrategy|strategy)\b/i },
  { tag: "ETH", regex: /\b(ethereum|eth|vitalik|ether|staking|layer 2)\b/i },
  { tag: "GOLD", regex: /\b(gold|xau|bullion|precious metal|central bank gold|comex)\b/i },
  { tag: "FED", regex: /\b(fed|federal reserve|fomc|powell|jerome powell|central bank)\b/i },
  { tag: "USD", regex: /\b(usd|dollar|dxy|greenback|treasury|yields)\b/i },
  { tag: "inflation", regex: /\b(inflation|cpi|pce|consumer price|ppi|stagflation)\b/i },
  { tag: "interest rates", regex: /\b(interest rate|rate cut|rate hike|higher for longer|basis points|bps|monetary policy)\b/i },
  { tag: "regulations", regex: /\b(sec|cftc|regulation|regulatory|lawsuit|ban|compliance|mica|congress|senate)\b/i },
  { tag: "ETF", regex: /\b(etf|spot etf|blackrock|ibit|fidelity|inflows|outflows)\b/i },
  { tag: "geopolitical", regex: /\b(war|conflict|sanctions|tariff|geopolitical|middle east|china|russia|ukraine|escalation)\b/i },
];

const BULLISH_TERMS = [
  "surge",
  "rally",
  "inflow",
  "inflows",
  "approval",
  "approved",
  "rate cut",
  "dovish",
  "cooling inflation",
  "adoption",
  "breakout",
  "record high",
  "all-time high",
  "accumulation",
  "central bank buying",
  "weakening dollar",
  "easing",
];

const BEARISH_TERMS = [
  "plunge",
  "crash",
  "outflow",
  "outflows",
  "rate hike",
  "fewer rate cuts",
  "hawkish",
  "hot inflation",
  "higher for longer",
  "hack",
  "exploit",
  "lawsuit",
  "crackdown",
  "ban",
  "liquidation",
  "sell-off",
  "selloff",
  "bankruptcy",
  "recession fears",
];

const SPECULATION_TERMS = [
  "rumor",
  "rumour",
  "reportedly",
  "sources say",
  "could",
  "may",
  "might",
  "speculation",
  "unconfirmed",
  "considering",
  "allegedly",
];

export function extractNewsTags(text: string): NewsTag[] {
  const tags: NewsTag[] = [];
  for (const { tag, regex } of TAG_PATTERNS) {
    if (regex.test(text)) tags.push(tag);
  }
  return tags;
}

export function analyzeNewsArticle(raw: {
  title: string;
  summary: string;
  source: string;
  provider: string;
  url: string;
  publishedAt: string;
}): NewsArticle {
  const cleanSummary = raw.summary
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 420);

  const combinedText = `${raw.title}. ${cleanSummary}`;
  const lower = combinedText.toLowerCase();
  const tags = extractNewsTags(combinedText);

  let bullHits = 0;
  let bearHits = 0;
  for (const term of BULLISH_TERMS) {
    if (lower.includes(term)) bullHits++;
  }
  for (const term of BEARISH_TERMS) {
    if (lower.includes(term)) bearHits++;
  }

  const isSpeculation = SPECULATION_TERMS.some((t) => lower.includes(t));
  const verificationStatus: "CONFIRMED" | "SPECULATION" = isSpeculation
    ? "SPECULATION"
    : "CONFIRMED";

  // Macro nuanced directional mapping (Fed hawkish vs dovish, geopolitical safe-haven)
  const isHawkishFed =
    (tags.includes("FED") || tags.includes("interest rates") || tags.includes("inflation")) &&
    (lower.includes("fewer") ||
      lower.includes("hawkish") ||
      lower.includes("hot") ||
      lower.includes("higher") ||
      lower.includes("hike") ||
      lower.includes("pause"));

  const isDovishFed =
    (tags.includes("FED") || tags.includes("interest rates") || tags.includes("inflation")) &&
    (lower.includes("cut") ||
      lower.includes("dovish") ||
      lower.includes("cooling") ||
      lower.includes("slowing") ||
      lower.includes("easing"));

  const isGeopoliticalRisk = tags.includes("geopolitical");

  let sentiment: SentimentLabel = "NEUTRAL";
  if (isHawkishFed) {
    sentiment = "BEARISH";
  } else if (isDovishFed) {
    sentiment = "BULLISH";
  } else if (bullHits > bearHits) {
    sentiment = "BULLISH";
  } else if (bearHits > bullHits) {
    sentiment = "BEARISH";
  }

  // Importance scoring (0-100)
  let importance = 42;
  if (tags.includes("FED") || tags.includes("interest rates")) importance += 25;
  if (tags.includes("inflation") || tags.includes("ETF")) importance += 18;
  if (tags.includes("geopolitical")) importance += 15;
  if (tags.includes("BTC") || tags.includes("GOLD")) importance += 10;
  if (
    raw.source.toLowerCase().includes("federal reserve") ||
    raw.source.toLowerCase().includes("reuters") ||
    raw.source.toLowerCase().includes("coindesk") ||
    raw.source.toLowerCase().includes("bloomberg")
  ) {
    importance += 8;
  }
  importance += Math.min(12, (bullHits + bearHits) * 4);
  if (isSpeculation) importance -= 8;
  importance = Math.max(15, Math.min(98, importance));

  const assetImpacts: NewsAssetImpact[] = [];
  const assetsAffected: string[] = [];

  if (tags.includes("BTC") || tags.includes("ETF") || tags.includes("FED") || tags.includes("regulations")) {
    assetsAffected.push("BTC");
    const btcImp: NewsAssetImpact["impact"] = isHawkishFed
      ? "BEARISH"
      : isDovishFed
        ? "BULLISH"
        : isGeopoliticalRisk && sentiment === "NEUTRAL"
          ? "MIXED"
          : sentiment;
    assetImpacts.push({
      asset: "BTC",
      impact: btcImp,
      note: isHawkishFed
        ? "Tighter liquidity / higher yields generally pressure risk assets like Bitcoin."
        : isDovishFed
          ? "Lower rate expectations support liquidity-sensitive crypto assets."
          : `Headline tone leans ${btcImp.toLowerCase()} for Bitcoin risk appetite.`,
    });
  }

  if (tags.includes("ETH") || tags.includes("ETF") || tags.includes("regulations")) {
    assetsAffected.push("ETH");
    assetImpacts.push({
      asset: "ETH",
      impact: sentiment,
      note: `Ethereum sentiment aligned with ${sentiment.toLowerCase()} crypto & regulatory developments.`,
    });
  }

  if (tags.includes("GOLD") || tags.includes("FED") || tags.includes("inflation") || tags.includes("USD") || tags.includes("geopolitical")) {
    assetsAffected.push("GOLD");
    let goldImp: NewsAssetImpact["impact"] = sentiment;
    if (isHawkishFed) goldImp = "BEARISH";
    else if (isDovishFed || isGeopoliticalRisk) goldImp = "BULLISH";
    assetImpacts.push({
      asset: "GOLD",
      impact: goldImp,
      note: isHawkishFed
        ? "Higher real yields and stronger USD tend to weigh on non-yielding gold."
        : isGeopoliticalRisk
          ? "Safe-haven demand typically supports XAU/USD during geopolitical stress."
          : isDovishFed
            ? "Rate-cut expectations lower opportunity cost of holding gold."
            : `Macro context suggests ${goldImp.toLowerCase()} bias for gold.`,
    });
  }

  if (tags.includes("FED") || tags.includes("USD") || tags.includes("interest rates") || tags.includes("inflation")) {
    assetsAffected.push("USD");
    const usdImp: NewsAssetImpact["impact"] = isHawkishFed
      ? "BULLISH"
      : isDovishFed
        ? "BEARISH"
        : "NEUTRAL";
    assetImpacts.push({
      asset: "USD",
      impact: usdImp,
      note: isHawkishFed
        ? "Higher-for-longer policy stance supports US Dollar yield differential."
        : isDovishFed
          ? "Dovish policy repricing weakens US Dollar index."
          : "USD impact depends on follow-through in Treasury yields.",
    });
  }

  if (assetsAffected.length === 0) {
    assetsAffected.push("MULTI-ASSET");
  }

  const mainEvent = tags.length > 0
    ? `${tags.slice(0, 3).join(" / ")} market development`
    : "General financial market update";

  const expectedDuration =
    tags.includes("FED") || tags.includes("interest rates") || tags.includes("regulations")
      ? "Multi-day to Multi-week"
      : tags.includes("ETF") || tags.includes("geopolitical")
        ? "1–5 Days"
        : "Intraday (1–12 Hours)";

  const immediateReaction =
    importance >= 75
      ? "Elevated short-term volatility and stop-runs likely around headline digestion."
      : "Modest intraday repricing; watch 15m/1h volume confirmation.";

  const longerTermEffect =
    isHawkishFed || isDovishFed || tags.includes("regulations") || tags.includes("ETF")
      ? "Can reshape multi-day trend structure if confirmed by subsequent price action and follow-up data."
      : "Unlikely to alter higher-timeframe structure without broader macro/flow confirmation.";

  const whyItMatters =
    assetImpacts.length > 0
      ? assetImpacts.map((a) => `${a.asset}: ${a.note}`).join(" ")
      : "Contributes to overall cross-asset risk sentiment and liquidity conditions.";

  const canonicalKey = canonicalizeTitle(raw.title);
  const id = createArticleId(canonicalKey);

  const analysis: NewsAnalysis = {
    headline: raw.title,
    shortSummary: cleanSummary || raw.title,
    mainEvent,
    assetsAffected,
    assetImpacts,
    overallImpact: sentiment,
    impactStrength: importance,
    expectedDuration,
    verificationStatus,
    whyItMatters,
    immediateReaction,
    longerTermEffect,
  };

  const ageMs = Date.now() - new Date(raw.publishedAt).getTime();
  const isBreaking = ageMs >= 0 && ageMs <= 6 * 3600_000 && importance >= 72;

  return {
    id,
    title: raw.title,
    url: raw.url,
    source: raw.source,
    provider: raw.provider,
    publishedAt: raw.publishedAt,
    summary: cleanSummary || raw.title,
    tags,
    sentiment,
    importanceScore: importance,
    isBreaking,
    analysis,
  };
}
