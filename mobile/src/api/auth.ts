import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { API_URL } from './client-config';

/**
 * Sign-in for the app. The API answers a sign-in with a personal token (App\Entity\AppSession
 * in the backend) that the app sends as "Authorization: Bearer tba_…" from then on. It lives in
 * the Keychain / Keystore; on web, where there's no secure store, in localStorage.
 */
const KEY = 'tabooki.token';

let cached: string | null | undefined;

export async function getToken(): Promise<string | null> {
  if (cached === undefined) {
    cached = Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) ?? null : await SecureStore.getItemAsync(KEY);
  }
  return cached;
}

async function setToken(token: string | null): Promise<void> {
  cached = token;
  if (Platform.OS === 'web') {
    if (token === null) globalThis.localStorage?.removeItem(KEY);
    else globalThis.localStorage?.setItem(KEY, token);
  } else if (token === null) {
    await SecureStore.deleteItemAsync(KEY);
  } else {
    await SecureStore.setItemAsync(KEY, token);
  }
}

/** Why a sign-in didn't work: wrong email/password, Google refused, or too many new accounts. */
export class SignInError extends Error {
  constructor(readonly reason: 'credentials' | 'google' | 'google-limit' | 'network') {
    super(reason);
  }
}

async function signIn(path: string, body: Record<string, string>): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ ...body, device: Constants.deviceName ?? Platform.OS }),
    });
  } catch {
    throw new SignInError('network');
  }
  if (response.status === 429) throw new SignInError('google-limit');
  if (!response.ok) throw new SignInError(path.endsWith('google') ? 'google' : 'credentials');
  const { token } = (await response.json()) as { token: string };
  await setToken(token);
}

export function signInWithPassword(email: string, password: string): Promise<void> {
  return signIn('/api/app/login', { email, password });
}

/** `idToken` from native Google sign-in, configured with the backend's GOOGLE_CLIENT_ID as web client id. */
export function signInWithGoogle(idToken: string, locale: string): Promise<void> {
  return signIn('/api/app/google', { idToken, locale });
}

/** Revokes this phone's token on the server (best effort) and forgets it. */
export async function signOut(): Promise<void> {
  const token = await getToken();
  if (token !== null) {
    await fetch(`${API_URL}/api/app/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
  }
  await setToken(null);
}

/** The server said the token is no longer good (revoked from Settings, or a year unused). */
export async function forgetToken(): Promise<void> {
  await setToken(null);
}
