import fs from "fs";
import { createRequire } from "module";
import os from "os";
import path from "path";

export interface StatementLike {
  run(...params: unknown[]): { changes: number | bigint };
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

export interface DbLike {
  exec(sql: string): void;
  prepare(sql: string): StatementLike;
}

class MemoryDbFallback implements DbLike {
  private ohlcv = new Map<string, Record<string, unknown>>();
  private tickers = new Map<string, Record<string, unknown>>();
  private news = new Map<string, Record<string, unknown>>();
  private watchlist = new Map<string, Record<string, unknown>>();
  private alerts = new Map<string, Record<string, unknown>>();
  private journal = new Map<string, Record<string, unknown>>();
  private settings = new Map<string, Record<string, unknown>>();
  private providerHealth = new Map<string, Record<string, unknown>>();
  private auditLogs: Record<string, unknown>[] = [];
  private users = new Map<string, Record<string, unknown>>();

  constructor() {
    const now = Date.now();
    const defaults: [string, string, string][] = [
      ["BTC/USDT", "Bitcoin", "CRYPTO"],
      ["ETH/USDT", "Ethereum", "CRYPTO"],
      ["XAU/USD", "Gold Spot", "GOLD"],
      ["SOL/USDT", "Solana", "CRYPTO"],
      ["BNB/USDT", "BNB", "CRYPTO"],
      ["XRP/USDT", "XRP", "CRYPTO"],
    ];
    for (const [symbol, display_name, category] of defaults) {
      this.watchlist.set(symbol, { symbol, display_name, category, created_at: now });
    }
    this.settings.set("notification_prefs", {
      key: "notification_prefs",
      value_json: JSON.stringify({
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
      }),
      updated_at: now,
    });
  }

  exec(_sql: string): void {
    // No-op for BEGIN/COMMIT/ROLLBACK/CREATE TABLE in memory fallback
  }

  prepare(sql: string): StatementLike {
    const norm = sql.replace(/\s+/g, " ").trim();
    const upper = norm.toUpperCase();

    return {
      run: (...params: unknown[]) => {
        if (upper.startsWith("INSERT") && upper.includes("INTO OHLCV_CACHE")) {
          const [symbol, timeframe, time, open, high, low, close, volume, source, fetched_at] = params;
          this.ohlcv.set(`${symbol}|${timeframe}|${time}`, {
            symbol, timeframe, time, open, high, low, close, volume, source, fetched_at,
          });
          return { changes: 1 };
        }
        if (upper.startsWith("INSERT") && upper.includes("INTO TICKER_CACHE")) {
          const [symbol, payload_json, updated_at] = params;
          this.tickers.set(String(symbol), { symbol, payload_json, updated_at });
          return { changes: 1 };
        }
        if (upper.startsWith("INSERT") && upper.includes("INTO NEWS_ARTICLES")) {
          const [
            id, canonical_key, title, url, source, provider, published_at, published_ts,
            summary, tags_json, sentiment, importance_score, is_breaking, analysis_json, created_at,
          ] = params;
          const k = String(canonical_key);
          if (this.news.has(k)) return { changes: 0 };
          this.news.set(k, {
            id, canonical_key, title, url, source, provider, published_at, published_ts,
            summary, tags_json, sentiment, importance_score, is_breaking, analysis_json, created_at,
          });
          return { changes: 1 };
        }
        if (upper.startsWith("DELETE FROM NEWS_ARTICLES")) {
          for (const [k, v] of this.news.entries()) {
            if (v.provider === "NewsData.io" || v.source === "Investing Commodities" || v.source === "MarketWatch") {
              this.news.delete(k);
            }
          }
          return { changes: 1 };
        }
        if (upper.startsWith("INSERT") && upper.includes("INTO WATCHLIST")) {
          const [symbol, display_name, category, created_at] = params;
          const s = String(symbol);
          if (this.watchlist.has(s)) return { changes: 0 };
          this.watchlist.set(s, { symbol, display_name, category, created_at });
          return { changes: 1 };
        }
        if (upper.startsWith("DELETE FROM WATCHLIST")) {
          const existed = this.watchlist.delete(String(params[0]));
          return { changes: existed ? 1 : 0 };
        }
        if (upper.startsWith("INSERT") && upper.includes("INTO ALERTS")) {
          const [id, dedup_key, type, severity, symbol, title, message, created_at, created_ts] = params;
          const dk = String(dedup_key);
          if (this.alerts.has(dk)) return { changes: 0 };
          this.alerts.set(dk, { id, dedup_key, type, severity, symbol, title, message, created_at, created_ts, read: 0 });
          return { changes: 1 };
        }
        if (upper.startsWith("UPDATE ALERTS SET READ = 1")) {
          for (const a of this.alerts.values()) {
            if (params.length === 0 || a.id === params[0]) a.read = 1;
          }
          return { changes: 1 };
        }
        if (upper.startsWith("INSERT") && upper.includes("INTO APP_SETTINGS")) {
          const [key, value_json, updated_at] = params;
          this.settings.set(String(key), { key, value_json, updated_at });
          return { changes: 1 };
        }
        if (upper.startsWith("INSERT") && upper.includes("INTO PROVIDER_HEALTH")) {
          const [provider, status, last_success_at, last_error] = params;
          const prev = this.providerHealth.get(String(provider));
          this.providerHealth.set(String(provider), {
            provider,
            status,
            last_success_at: last_success_at ?? prev?.last_success_at ?? null,
            last_error,
          });
          return { changes: 1 };
        }
        if (upper.startsWith("INSERT") && upper.includes("INTO AUDIT_LOGS")) {
          const [id, action, actor, detail, created_at, created_ts] = params;
          this.auditLogs.unshift({ id, action, actor, detail, created_at, created_ts });
          this.auditLogs = this.auditLogs.slice(0, 100);
          return { changes: 1 };
        }
        if (upper.startsWith("INSERT") && upper.includes("INTO USERS")) {
          const [id, username, password_hash, created_at] = params;
          this.users.set(String(username), { id, username, password_hash, created_at });
          return { changes: 1 };
        }
        if (upper.startsWith("INSERT") && upper.includes("INTO JOURNAL_ENTRIES")) {
          const [
            id, setup_id, symbol, direction, source, status, timeframe, strategy, market_condition,
            entry_price, exit_price, stop_loss, take_profit, position_size_usd, pnl_usd, pnl_pct,
            r_multiple, notes, screenshot_data_url, opened_at, closed_at,
          ] = params;
          this.journal.set(String(id), {
            id, setup_id, symbol, direction, source, status, timeframe, strategy, market_condition,
            entry_price, exit_price, stop_loss, take_profit, position_size_usd, pnl_usd, pnl_pct,
            r_multiple, notes, screenshot_data_url, opened_at, closed_at,
          });
          return { changes: 1 };
        }
        if (upper.startsWith("UPDATE JOURNAL_ENTRIES")) {
          const [exit_price, pnl_usd, pnl_pct, r_multiple, notes, closed_at, id] = params;
          const row = this.journal.get(String(id));
          if (!row) return { changes: 0 };
          Object.assign(row, { status: "CLOSED", exit_price, pnl_usd, pnl_pct, r_multiple, notes, closed_at });
          return { changes: 1 };
        }
        if (upper.startsWith("DELETE FROM JOURNAL_ENTRIES")) {
          const ok = this.journal.delete(String(params[0]));
          return { changes: ok ? 1 : 0 };
        }
        return { changes: 0 };
      },

      get: (...params: unknown[]) => {
        if (upper.includes("FROM WATCHLIST") && upper.includes("COUNT(*)")) {
          return { cnt: this.watchlist.size };
        }
        if (upper.includes("FROM USERS") && upper.includes("COUNT(*)")) {
          return { cnt: this.users.size };
        }
        if (upper.includes("FROM USERS") && upper.includes("WHERE USERNAME =")) {
          return this.users.get(String(params[0]));
        }
        if (upper.includes("FROM APP_SETTINGS")) {
          return this.settings.get(String(params[0]));
        }
        return undefined;
      },

      all: (...params: unknown[]) => {
        if (upper.includes("FROM OHLCV_CACHE")) {
          const [symbol, timeframe, limit] = params;
          return Array.from(this.ohlcv.values())
            .filter((r) => r.symbol === symbol && r.timeframe === timeframe)
            .sort((a, b) => Number(b.time) - Number(a.time))
            .slice(0, Number(limit || 1000));
        }
        if (upper.includes("FROM NEWS_ARTICLES")) {
          const arr = Array.from(this.news.values());
          if (upper.includes("IMPORTANCE_SCORE DESC")) {
            arr.sort((a, b) => Number(b.importance_score) - Number(a.importance_score) || Number(b.published_ts) - Number(a.published_ts));
          } else {
            arr.sort((a, b) => Number(b.published_ts) - Number(a.published_ts));
          }
          return arr.slice(0, 300);
        }
        if (upper.includes("FROM WATCHLIST")) {
          return Array.from(this.watchlist.values()).sort((a, b) => Number(a.created_at) - Number(b.created_at));
        }
        if (upper.includes("FROM ALERTS")) {
          const limit = Number(params[0] || 60);
          return Array.from(this.alerts.values())
            .sort((a, b) => Number(b.created_ts) - Number(a.created_ts))
            .slice(0, limit);
        }
        if (upper.includes("FROM PROVIDER_HEALTH")) {
          return Array.from(this.providerHealth.values());
        }
        if (upper.includes("FROM AUDIT_LOGS")) {
          return this.auditLogs.slice(0, Number(params[0] || 50));
        }
        if (upper.includes("FROM JOURNAL_ENTRIES")) {
          return Array.from(this.journal.values()).sort((a, b) =>
            String(b.opened_at).localeCompare(String(a.opened_at))
          );
        }
        return [];
      },
    };
  }
}

let dbInstance: DbLike | null = null;

export function initDbSchema(db: DbLike): void {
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

export function getDb(): DbLike {
  if (dbInstance) return dbInstance;

  try {
    const req = createRequire(import.meta.url);
    const sqlite = req("node:sqlite") as {
      DatabaseSync: new (path: string) => DbLike;
    };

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
    const db = new sqlite.DatabaseSync(dbPath);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA synchronous = NORMAL;");
    initDbSchema(db);
    dbInstance = db;
    return db;
  } catch {
    // Fallback for serverless environments (e.g. Vercel Node 20 or restricted Lambda without node:sqlite)
    const mem = new MemoryDbFallback();
    dbInstance = mem;
    return mem;
  }
}

export function resetDbForTest(testDb: DbLike): void {
  dbInstance = testDb;
}
