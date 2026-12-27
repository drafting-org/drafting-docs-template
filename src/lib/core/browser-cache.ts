export interface CacheEntry<T> {
  value: T;
  timestamp: number;
  ttlMs: number;
}

export interface CachedFetchOptions {
  ttlMs?: number;
  staleGraceMs?: number;
  signal?: AbortSignal;
  forceRefresh?: boolean;
  onRevalidate?: (fresh: unknown) => void;
}

const STORAGE_PREFIX = 'drafting_cache_v1:';
const DEFAULT_TTL_MS = 60_000;
const DEFAULT_STALE_GRACE_MS = 5 * 60_000;
const MAX_MEMORY_ENTRIES = 120;

const memoryCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

function hasBrowserStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined';
  } catch {
    return false;
  }
}

function pruneMemoryCache(): void {
  if (memoryCache.size <= MAX_MEMORY_ENTRIES) return;
  const oldestKey = memoryCache.keys().next().value;
  if (typeof oldestKey === 'string') {
    memoryCache.delete(oldestKey);
  }
}

function readStorageEntry<T>(key: string): CacheEntry<T> | null {
  if (!hasBrowserStorage()) return null;
  try {
    const raw = window.sessionStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (
      !parsed ||
      typeof parsed.timestamp !== 'number' ||
      typeof parsed.ttlMs !== 'number'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeStorageEntry<T>(key: string, entry: CacheEntry<T>): void {
  if (!hasBrowserStorage()) return;
  try {
    window.sessionStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(entry));
  } catch {
    // Ignore storage quota or restricted browsing context errors.
  }
}

function readEntry<T>(key: string): CacheEntry<T> | null {
  const mem = memoryCache.get(key) as CacheEntry<T> | undefined;
  if (mem) return mem;
  const persisted = readStorageEntry<T>(key);
  if (persisted) {
    memoryCache.set(key, persisted);
    pruneMemoryCache();
    return persisted;
  }
  return null;
}

export function getCachedValue<T>(key: string): T | null {
  const entry = readEntry<T>(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > entry.ttlMs) {
    return null;
  }
  return entry.value;
}

export function setCachedValue<T>(key: string, value: T, ttlMs = DEFAULT_TTL_MS): void {
  const entry: CacheEntry<T> = {
    value,
    timestamp: Date.now(),
    ttlMs,
  };
  memoryCache.set(key, entry);
  pruneMemoryCache();
  writeStorageEntry(key, entry);
}

export function invalidateCachePrefix(prefix: string): void {
  for (const key of Array.from(memoryCache.keys())) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
  if (!hasBrowserStorage()) return;
  try {
    const fullPrefix = `${STORAGE_PREFIX}${prefix}`;
    const toRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith(fullPrefix)) {
        toRemove.push(k);
      }
    }
    toRemove.forEach((k) => window.sessionStorage.removeItem(k));
  } catch {
    // Ignore storage access errors.
  }
}

export function clearAllCache(): void {
  memoryCache.clear();
  if (!hasBrowserStorage()) return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) {
        toRemove.push(k);
      }
    }
    toRemove.forEach((k) => window.sessionStorage.removeItem(k));
  } catch {
    // Ignore storage access errors.
  }
}

async function fetchAndStore<T>(
  url: string,
  cacheKey: string,
  ttlMs: number,
  signal?: AbortSignal
): Promise<T> {
  const existing = inFlightRequests.get(cacheKey);
  if (existing && !signal) {
    return existing as Promise<T>;
  }

  const requestPromise = fetch(url, { signal })
    .then(async (res) => {
      if (!res.ok) {
        throw new Error(`Request failed (${res.status})`);
      }
      const data = (await res.json()) as T;
      setCachedValue(cacheKey, data, ttlMs);
      return data;
    })
    .finally(() => {
      inFlightRequests.delete(cacheKey);
    });

  if (!signal) {
    inFlightRequests.set(cacheKey, requestPromise);
  }
  return requestPromise;
}

/**
 * Pure browser stale-while-revalidate JSON fetcher.
 * - Returns cached response immediately when fresh.
 * - Returns stale value immediately within staleGraceMs and refreshes in the background.
 * - Deduplicates concurrent identical requests automatically.
 */
export async function cachedFetchJson<T>(
  url: string,
  options: CachedFetchOptions = {}
): Promise<T> {
  const {
    ttlMs = DEFAULT_TTL_MS,
    staleGraceMs = DEFAULT_STALE_GRACE_MS,
    signal,
    forceRefresh = false,
    onRevalidate,
  } = options;
  const cacheKey = `fetch:${url}`;

  if (!forceRefresh) {
    const entry = readEntry<T>(cacheKey);
    if (entry) {
      const age = Date.now() - entry.timestamp;
      if (age <= entry.ttlMs) {
        return entry.value;
      }
      if (age <= entry.ttlMs + staleGraceMs) {
        // Trigger background refresh without blocking UI.
        void fetchAndStore<T>(url, cacheKey, ttlMs)
          .then((fresh) => {
            if (onRevalidate) onRevalidate(fresh);
          })
          .catch(() => {
            // Keep stale value silently on transient refresh failure.
          });
        return entry.value;
      }
    }
  }

  return fetchAndStore<T>(url, cacheKey, ttlMs, signal);
}
