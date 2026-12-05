import crypto from "crypto";
import { getDb } from "@/lib/db";
import type { AuditLogEntry } from "@/types/trading";

const SECRET = process.env.SESSION_SECRET || "traderlanza-local-dev-secret-change-in-prod";

export function hashPassword(password: string, salt?: string): string {
  const s = salt ?? crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, s, 64).toString("hex");
  return `${s}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function createSessionToken(username: string): string {
  const payload = Buffer.from(
    JSON.stringify({ sub: username, iat: Date.now(), exp: Date.now() + 7 * 86400_000 })
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): { username: string } | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      sub?: string;
      exp?: number;
    };
    if (!parsed.sub || !parsed.exp || Date.now() > parsed.exp) return null;
    return { username: parsed.sub };
  } catch {
    return null;
  }
}

export function recordAuditLog(action: string, actor: string, detail: string): void {
  try {
    const db = getDb();
    db.prepare(
      "INSERT INTO audit_logs (id, action, actor, detail, created_at, created_ts) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(crypto.randomUUID(), action, actor, detail, new Date().toISOString(), Date.now());
  } catch {
    // Non-fatal
  }
}

export function listAuditLogs(limit = 50): AuditLogEntry[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT id, action, actor, detail, created_at FROM audit_logs ORDER BY created_ts DESC LIMIT ?"
    )
    .all(limit) as Array<{
    id: string;
    action: string;
    actor: string;
    detail: string;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    action: r.action,
    actor: r.actor,
    detail: r.detail,
    createdAt: r.created_at,
  }));
}

export function hasRegisteredUsers(): boolean {
  const db = getDb();
  const row = db.prepare("SELECT COUNT(*) as cnt FROM users").get() as { cnt: number };
  return row.cnt > 0;
}

export function registerUser(username: string, password: string): { ok: boolean; error?: string } {
  const cleanUser = username.trim().toLowerCase();
  if (cleanUser.length < 3 || password.length < 8) {
    return { ok: false, error: "Username (>=3 chars) and password (>=8 chars) required." };
  }
  const db = getDb();
  const existing = db.prepare("SELECT id FROM users WHERE username = ?").get(cleanUser);
  if (existing) return { ok: false, error: "Username already exists." };
  db.prepare(
    "INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)"
  ).run(crypto.randomUUID(), cleanUser, hashPassword(password), new Date().toISOString());
  recordAuditLog("USER_REGISTERED", cleanUser, "Created terminal account");
  return { ok: true };
}

export function authenticateUser(username: string, password: string): boolean {
  const cleanUser = username.trim().toLowerCase();
  const db = getDb();
  const row = db
    .prepare("SELECT password_hash FROM users WHERE username = ?")
    .get(cleanUser) as { password_hash: string } | undefined;
  if (!row) return false;
  const ok = verifyPassword(password, row.password_hash);
  if (ok) recordAuditLog("USER_LOGIN", cleanUser, "Authenticated session issued");
  return ok;
}

export function getCookieFromHeader(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

/**
 * Enforces session authentication on protected mutation routes whenever at least one
 * user account has been registered (zero-friction local mode when no user is configured).
 */
export function requireAuthIfEnabled(req: Request): { authorized: boolean; actor: string } {
  if (!hasRegisteredUsers()) {
    return { authorized: true, actor: "local-operator" };
  }
  const token = getCookieFromHeader(req.headers.get("cookie"), "tl_session");
  const session = verifySessionToken(token);
  if (!session) return { authorized: false, actor: "anonymous" };
  return { authorized: true, actor: session.username };
}
