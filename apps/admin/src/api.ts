const API = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';
const KEY = 'ew.admin.tokens';

type Tokens = { accessToken: string; refreshToken: string };
let tokens: Tokens | null = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');

export const isSignedIn = () => !!tokens;

export function signOut() {
  tokens = null;
  sessionStorage.removeItem(KEY);
}

export async function login(email: string, password: string) {
  const res = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message ?? 'Login failed');
  tokens = json;
  sessionStorage.setItem(KEY, JSON.stringify(json));
  // Verify admin role.
  const me = await api<{ role: string }>('/me');
  if (me.role !== 'admin') {
    signOut();
    throw new Error('This account is not an admin');
  }
}

async function refresh() {
  if (!tokens) return false;
  const res = await fetch(`${API}/auth/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: tokens.refreshToken }) });
  if (!res.ok) return false;
  tokens = await res.json();
  sessionStorage.setItem(KEY, JSON.stringify(tokens));
  return true;
}

export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const go = () => fetch(`${API}${path}`, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(tokens ? { Authorization: `Bearer ${tokens.accessToken}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let res = await go();
  if (res.status === 401 && (await refresh())) res = await go();
  if (res.status === 401) {
    signOut();
    location.reload();
  }
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(json?.message ?? `Request failed (${res.status})`);
  return json as T;
}
