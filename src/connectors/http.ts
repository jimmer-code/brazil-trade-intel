import { createHash } from 'node:crypto';

export const DEFAULT_USER_AGENT = 'BrazilTradeIntel/1.0';
const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_MAX_RETRIES = 1;
const DEFAULT_BACKOFF_MS = 300;
const DEFAULT_MAX_CACHE_ENTRIES = 256;

export type FetchFn = typeof globalThis.fetch;

export interface HttpRequestOptions {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  maxRetries?: number;
  backoffMs?: number;
  cacheTtlMs?: number;
}

export interface HttpResponse {
  ok: boolean;
  status: number;
  headers: Headers;
  bytes: Uint8Array;
  text: string;
  fromCache: boolean;
  url: string;
}

export interface HttpJsonResponse<T> extends HttpResponse {
  data: T | null;
}

export interface HttpClient {
  request(url: string, options?: HttpRequestOptions): Promise<HttpResponse>;
  getJson<T>(url: string, options?: HttpRequestOptions): Promise<HttpJsonResponse<T>>;
  clearCache(): void;
}

export interface HttpClientConfig {
  fetchImpl?: FetchFn;
  userAgent?: string;
  now?: () => number;
  defaultTimeoutMs?: number;
  maxCacheEntries?: number;
}

interface CacheEntry {
  expiresAt: number;
  response: Omit<HttpResponse, 'fromCache'>;
}

export function detectBlock(
  status: number,
  text: string,
  headers: Headers,
): { blocked: boolean; reason?: string } {
  if (status === 429) return { blocked: true, reason: 'http_429_rate_limited' };
  if (status === 403 || status === 503) {
    const cfMitigated = headers.get('cf-mitigated')?.toLowerCase() ?? '';
    const sample = text.slice(0, 2000).toLowerCase();
    if (
      cfMitigated.includes('challenge') ||
      sample.includes('just a moment') ||
      sample.includes('cf-browser-verification') ||
      sample.includes('attention required! | cloudflare') ||
      sample.includes('captcha')
    ) {
      return { blocked: true, reason: `challenge_http_${status}` };
    }
    if (status === 403) return { blocked: true, reason: 'http_403_forbidden' };
  }
  return { blocked: false };
}

function buildCacheKey(method: string, url: string, range: string | undefined, body: string | undefined): string {
  const hash = createHash('sha256');
  hash.update(method);
  hash.update('\0');
  hash.update(url);
  hash.update('\0');
  hash.update(range ?? '');
  hash.update('\0');
  hash.update(body ?? '');
  return hash.digest('hex');
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function createHttpClient(config: HttpClientConfig = {}): HttpClient {
  const fetchImpl = config.fetchImpl ?? globalThis.fetch;
  const userAgent = config.userAgent ?? DEFAULT_USER_AGENT;
  const now = config.now ?? (() => Date.now());
  const defaultTimeoutMs = config.defaultTimeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxCacheEntries = config.maxCacheEntries ?? DEFAULT_MAX_CACHE_ENTRIES;
  const cache = new Map<string, CacheEntry>();

  function setCache(key: string, entry: CacheEntry): void {
    if (cache.size >= maxCacheEntries && !cache.has(key)) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
    cache.set(key, entry);
  }

  async function request(url: string, options: HttpRequestOptions = {}): Promise<HttpResponse> {
    const method = options.method ?? 'GET';
    const timeoutMs = options.timeoutMs ?? defaultTimeoutMs;
    const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    const backoffMs = options.backoffMs ?? DEFAULT_BACKOFF_MS;
    const cacheTtlMs = options.cacheTtlMs ?? 0;

    const headers = new Headers(options.headers);
    if (!headers.has('user-agent')) {
      headers.set('user-agent', userAgent);
    }
    const rangeHeader = headers.get('range') ?? undefined;
    const cacheKey = cacheTtlMs > 0 ? buildCacheKey(method, url, rangeHeader, options.body) : null;

    if (cacheKey) {
      const cached = cache.get(cacheKey);
      if (cached && cached.expiresAt > now()) {
        return { ...cached.response, fromCache: true };
      }
      if (cached) cache.delete(cacheKey);
    }

    let lastError: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(new Error(`timeout_${timeoutMs}ms`)), timeoutMs);
      try {
        const res = await fetchImpl(url, {
          method,
          headers,
          body: options.body,
          signal: controller.signal,
        });
        const buffer = new Uint8Array(await res.arrayBuffer());
        const text = new TextDecoder('utf-8').decode(buffer);
        const rawResponse: Omit<HttpResponse, 'fromCache'> = {
          ok: res.ok,
          status: res.status,
          headers: new Headers(res.headers),
          bytes: buffer,
          text,
          url: res.url || url,
        };

        if (isRetryableStatus(res.status) && attempt < maxRetries) {
          await sleep(backoffMs * 2 ** attempt);
          continue;
        }

        if (cacheKey && res.ok) {
          setCache(cacheKey, {
            expiresAt: now() + cacheTtlMs,
            response: rawResponse,
          });
        }
        return { ...rawResponse, fromCache: false };
      } catch (err) {
        lastError = err;
        if (attempt < maxRetries) {
          await sleep(backoffMs * 2 ** attempt);
          continue;
        }
      } finally {
        clearTimeout(timer);
      }
    }

    throw lastError instanceof Error ? lastError : new Error('http_request_failed');
  }

  async function getJson<T>(url: string, options: HttpRequestOptions = {}): Promise<HttpJsonResponse<T>> {
    const res = await request(url, options);
    let data: T | null = null;
    if (res.text.trim().length > 0) {
      try {
        data = JSON.parse(res.text) as T;
      } catch {
        data = null;
      }
    }
    return { ...res, data };
  }

  return {
    request,
    getJson,
    clearCache() {
      cache.clear();
    },
  };
}
