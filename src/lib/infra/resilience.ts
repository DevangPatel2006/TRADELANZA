export interface LogEntry {
  level: "INFO" | "WARN" | "ERROR";
  module: string;
  message: string;
  meta?: Record<string, unknown>;
  timestamp: string;
}

export function logEvent(
  level: LogEntry["level"],
  module: string,
  message: string,
  meta?: Record<string, unknown>
): void {
  const entry: LogEntry = {
    level,
    module,
    message,
    meta,
    timestamp: new Date().toISOString(),
  };
  if (level === "ERROR") {
    console.error(JSON.stringify(entry));
  } else if (level === "WARN") {
    console.warn(JSON.stringify(entry));
  } else if (process.env.NODE_ENV !== "test") {
    console.info(JSON.stringify(entry));
  }
}

/**
 * Exponential backoff retry wrapper for external market & news APIs.
 */
export async function withExponentialBackoff<T>(
  fn: () => Promise<T>,
  options?: { retries?: number; baseDelayMs?: number; label?: string }
): Promise<T> {
  const retries = options?.retries ?? 2;
  const baseDelayMs = options?.baseDelayMs ?? 300;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        const delay = baseDelayMs * 2 ** attempt;
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }
  if (options?.label) {
    logEvent("WARN", "resilience", `Exhausted retries for ${options.label}`, {
      error: lastError instanceof Error ? lastError.message : String(lastError),
    });
  }
  throw lastError;
}

/**
 * Coalesces concurrent identical requests so external APIs aren't hammered.
 */
const inflightMap = new Map<string, Promise<unknown>>();

export async function coalesceRequest<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inflightMap.get(key) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = fn().finally(() => {
    inflightMap.delete(key);
  });
  inflightMap.set(key, promise);
  return promise;
}

/**
 * Sliding-window API route rate limiter (per IP/key).
 */
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(
  identifier: string,
  maxRequests = 90,
  windowMs = 60_000
): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const prev = rateBuckets.get(identifier) ?? [];
  const valid = prev.filter((ts) => now - ts < windowMs);
  if (valid.length >= maxRequests) {
    rateBuckets.set(identifier, valid);
    return { allowed: false, remaining: 0 };
  }
  valid.push(now);
  rateBuckets.set(identifier, valid);
  return { allowed: true, remaining: maxRequests - valid.length };
}
