// The shared API client. Every screen calls the backend through here (copy this pattern).
// GETs listed in CACHEABLE are saved on the device, so the plan and list still open offline (D5).
import { Platform } from 'react-native';
import { storage } from './storage';

const BASE = process.env.EXPO_PUBLIC_API_URL ?? (Platform.OS === 'web' ? '' : 'http://localhost:4000');

let token: string | null = null;
let onUnauthorised: (() => void) | null = null;

export function setToken(t: string | null) {
  token = t;
}
export function setUnauthorisedHandler(fn: () => void) {
  onUnauthorised = fn;
}

export class ApiError extends Error {
  status: number;
  fields?: Record<string, string>;
  constructor(status: number, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

const CACHEABLE: Record<string, string> = {
  '/api/dashboard': 'dashboard',
  '/api/plan': 'plan',
  '/api/shopping-list': 'list',
  '/api/inventory': 'inventory',
  '/api/budget': 'budget',
};

export type Fetched<T> = T & { offline?: boolean };

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<Fetched<T>> {
  const method = opts.method ?? 'GET';
  const cacheKey = method === 'GET' ? CACHEABLE[path.split('?')[0]] : undefined;
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    if (cacheKey) {
      const saved = await storage.get(`scran.cache.${cacheKey}`);
      if (saved) return { ...JSON.parse(saved), offline: true };
    }
    throw new ApiError(0, "You're offline. Connect to the internet and try again.");
  }
  if (res.status === 204) return {} as Fetched<T>;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorised?.();
    throw new ApiError(res.status, json.error ?? 'Something went wrong', json.fields);
  }
  if (cacheKey && path === path.split('?')[0]) storage.set(`scran.cache.${cacheKey}`, JSON.stringify(json)).catch(() => {});
  return json;
}

export const API_BASE = BASE;
