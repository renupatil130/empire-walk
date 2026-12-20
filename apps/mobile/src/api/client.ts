import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

export const API_URL: string = (Constants.expoConfig?.extra as any)?.apiUrl ?? 'http://localhost:4000';

const ACCESS = 'ew.access';
const REFRESH = 'ew.refresh';

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onSignedOut: (() => void) | null = null;

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export async function loadTokens() {
  accessToken = await SecureStore.getItemAsync(ACCESS);
  return !!(accessToken || (await SecureStore.getItemAsync(REFRESH)));
}

export async function saveTokens(t: { accessToken: string; refreshToken: string }) {
  accessToken = t.accessToken;
  await SecureStore.setItemAsync(ACCESS, t.accessToken);
  await SecureStore.setItemAsync(REFRESH, t.refreshToken);
}

export async function clearTokens() {
  const refresh = await SecureStore.getItemAsync(REFRESH);
  accessToken = null;
  await SecureStore.deleteItemAsync(ACCESS);
  await SecureStore.deleteItemAsync(REFRESH);
  if (refresh) fetch(`${API_URL}/auth/logout`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: refresh }) }).catch(() => {});
}

export function setSignedOutHandler(fn: () => void) {
  onSignedOut = fn;
}

export function getAccessToken() {
  return accessToken;
}

async function refresh(): Promise<boolean> {
  const rt = await SecureStore.getItemAsync(REFRESH);
  if (!rt) return false;
  const res = await fetch(`${API_URL}/auth/refresh`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: rt }),
  }).catch(() => null);
  if (!res?.ok) return false;
  await saveTokens(await res.json());
  return true;
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData; auth?: boolean } = {}): Promise<T> {
  const doFetch = () =>
    fetch(`${API_URL}${path}`, {
      method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'),
      headers: {
        ...(opts.form ? {} : { 'Content-Type': 'application/json' }),
        ...(accessToken && opts.auth !== false ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    });

  let res = await doFetch();
  if (res.status === 401 && opts.auth !== false) {
    refreshing ??= refresh().finally(() => (refreshing = null));
    if (await refreshing) res = await doFetch();
    else {
      await clearTokens();
      onSignedOut?.();
    }
  }
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, json?.error ?? 'error', json?.message ?? 'Request failed');
  return json as T;
}

export async function uploadImage(path: string, uri: string) {
  const form = new FormData();
  const ext = uri.split('.').pop()?.toLowerCase() === 'png' ? 'png' : 'jpeg';
  form.append('file', { uri, name: `upload.${ext === 'png' ? 'png' : 'jpg'}`, type: `image/${ext}` } as any);
  return api(path, { form, method: 'POST' });
}
