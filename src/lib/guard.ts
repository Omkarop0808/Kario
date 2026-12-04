import fs from "fs";
import path from "path";

// 1. Sliding-Window Rate Limiter (prevents API quota exhaustion & abuse)
const buckets = new Map<string, number[]>();

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number; remaining: number } {
  const now = Date.now();
  const timestamps = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    buckets.set(key, timestamps);
    return { allowed: false, retryAfterSec, remaining: 0 };
  }
  timestamps.push(now);
  buckets.set(key, timestamps);
  return { allowed: true, retryAfterSec: 0, remaining: maxRequests - timestamps.length };
}

// 2. Single-Flight In-Flight Deduplicator (prevents concurrent duplicate API calls)
const inflight = new Map<string, Promise<unknown>>();

export async function singleFlight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = fn().finally(() => {
    inflight.delete(key);
  });
  inflight.set(key, promise);
  return promise;
}

// 3. Persistent TTL Cache (prevents repeated Firecrawl calls for same job or recent scan)
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const memCache = new Map<string, CacheEntry<unknown>>();

function getCacheFile(namespace: string): string {
  const dir = path.join(process.cwd(), "data", "cache");
  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, `${namespace}.json`);
  } catch {
    const tmp = path.join("/tmp", "intern-radar-cache");
    if (!fs.existsSync(tmp)) fs.mkdirSync(tmp, { recursive: true });
    return path.join(tmp, `${namespace}.json`);
  }
}

export function getCached<T>(namespace: string, key: string): T | null {
  const fullKey = `${namespace}:${key}`;
  const now = Date.now();
  const mem = memCache.get(fullKey) as CacheEntry<T> | undefined;
  if (mem && mem.expiresAt > now) return mem.value;

  try {
    const file = getCacheFile(namespace);
    if (fs.existsSync(file)) {
      const store = JSON.parse(fs.readFileSync(file, "utf-8")) as Record<string, CacheEntry<T>>;
      const entry = store[key];
      if (entry && entry.expiresAt > now) {
        memCache.set(fullKey, entry);
        return entry.value;
      }
    }
  } catch {
    // ignore cache read errors
  }
  return null;
}

export function setCached<T>(namespace: string, key: string, value: T, ttlMs: number): void {
  const fullKey = `${namespace}:${key}`;
  const entry: CacheEntry<T> = { value, expiresAt: Date.now() + ttlMs };
  memCache.set(fullKey, entry);

  try {
    const file = getCacheFile(namespace);
    let store: Record<string, CacheEntry<T>> = {};
    if (fs.existsSync(file)) {
      store = JSON.parse(fs.readFileSync(file, "utf-8"));
    }
    store[key] = entry;
    fs.writeFileSync(file, JSON.stringify(store, null, 2), "utf-8");
  } catch {
    // ignore read-only fs errors
  }
}

export function getClientKey(headers: Headers): string {
  const fwd = headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return headers.get("x-real-ip") || "local-client";
}
