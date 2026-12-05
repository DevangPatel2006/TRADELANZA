import fs from "fs";
import os from "os";
import path from "path";
import { DatabaseSync } from "node:sqlite";

let dbInstance: DatabaseSync | null = null;

export function initDbSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ohlcv_cache (
      symbol TEXT NOT NULL,
      timeframe TEXT NOT NULL,
      time INTEGER NOT NULL,
      open REAL NOT NULL,
      high REAL NOT NULL,
      low REAL NOT NULL,
      close REAL NOT NULL,
      volume REAL NOT NULL,
      source TEXT NOT NULL,
      fetched_at INTEGER NOT NULL,
      PRIMARY KEY (symbol, timeframe, time)
    );

    CREATE INDEX IF NOT EXISTS idx_ohlcv_lookup
      ON ohlcv_cache(symbol, timeframe, time DESC);

    CREATE TABLE IF NOT EXISTS ticker_cache (
      symbol TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS news_articles (
      id TEXT PRIMARY KEY,
      canonical_key TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      url TEXT NOT NULL,
      source TEXT NOT NULL,
      provider TEXT NOT NULL,
      published_at TEXT NOT NULL,
      published_ts INTEGER NOT NULL,
      summary TEXT NOT NULL,
      tags_json TEXT NOT NULL,
      sentiment TEXT NOT NULL,
      importance_score INTEGER NOT NULL,
      is_breaking INTEGER NOT NULL DEFAULT 0,
      analysis_json TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_news_published
      ON news_articles(published_ts DESC);

    CREATE TABLE IF NOT EXISTS watchlist (
      symbol TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      category TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id TEXT PRIMARY KEY,
      dedup_key TEXT UNIQUE NOT NULL,
      type TEXT NOT NULL,
      severity TEXT NOT NULL,
      symbol TEXT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL,
      created_ts INTEGER NOT NULL,
      read INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_alerts_ts
      ON alerts(created_ts DESC);

    CREATE TABLE IF NOT EXISTS journal_entries (
      id TEXT PRIMARY KEY,
      setup_id TEXT,
      symbol TEXT NOT NULL,
      direction TEXT NOT NULL,
      source TEXT NOT NULL,
      status TEXT NOT NULL,
      timeframe TEXT NOT NULL,
      strategy TEXT NOT NULL,
      market_condition TEXT NOT NULL,
      entry_price REAL NOT NULL,
      exit_price REAL,
      stop_loss REAL,
      take_profit REAL,
      position_size_usd REAL NOT NULL,
      pnl_usd REAL,
      pnl_pct REAL,
      r_multiple REAL,
      notes TEXT NOT NULL,
      screenshot_data_url TEXT,
      opened_at TEXT NOT NULL,
      closed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS provider_health (
      provider TEXT PRIMARY KEY,
      status TEXT NOT NULL,
      last_success_at INTEGER,
      last_error TEXT
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      action TEXT NOT NULL,
      actor TEXT NOT NULL,
      detail TEXT NOT NULL,
      created_at TEXT NOT NULL,
      created_ts INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  // Seed default watchlist if empty
  const countRow = db.prepare("SELECT COUNT(*) as cnt FROM watchlist").get() as { cnt: number };
  if (countRow.cnt === 0) {
    const insertWatch = db.prepare(
      "INSERT OR IGNORE INTO watchlist (symbol, display_name, category, created_at) VALUES (?, ?, ?, ?)"
    );
    const now = Date.now();
    const defaults: [string, string, string][] = [
      ["BTC/USDT", "Bitcoin", "CRYPTO"],
      ["ETH/USDT", "Ethereum", "CRYPTO"],
      ["XAU/USD", "Gold Spot", "GOLD"],
      ["SOL/USDT", "Solana", "CRYPTO"],
      ["BNB/USDT", "BNB", "CRYPTO"],
      ["XRP/USDT", "XRP", "CRYPTO"],
    ];
    for (const [sym, name, cat] of defaults) {
      insertWatch.run(sym, name, cat, now);
    }
  }

  // Seed default notification preferences if missing
  const prefRow = db.prepare("SELECT key FROM app_settings WHERE key = ?").get("notification_prefs");
  if (!prefRow) {
    const defaultPrefs = {
      inAppEnabled: true,
      browserEnabled: false,
      telegramEnabled: false,
      emailEnabled: false,
      telegramChatId: "",
      emailAddress: "",
      enabledTypes: [
        "CONFIRMED_TRADE",
        "DEVELOPING_TRADE",
        "TRADE_INVALIDATED",
        "BREAKING_NEWS",
        "BIAS_REVERSAL",
        "UPCOMING_MACRO_EVENT",
        "ABNORMAL_VOLATILITY",
      ],
    };
    db.prepare(
      "INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)"
    ).run("notification_prefs", JSON.stringify(defaultPrefs), Date.now());
  }
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  let dataDir = process.env.DATA_DIR || path.join(process.cwd(), "data");
  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.accessSync(dataDir, fs.constants.W_OK);
  } catch {
    dataDir = path.join(os.tmpdir(), "traderlanza-data");
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
  }
  const dbPath = path.join(dataDir, "traderlanza.db");
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA synchronous = NORMAL;");

  initDbSchema(db);

  dbInstance = db;
  return db;
}

export function resetDbForTest(testDb: DatabaseSync): void {
  dbInstance = testDb;
}
