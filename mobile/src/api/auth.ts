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
const listeners = new Set<(signedIn: boolean) => void>();

/** Called with whether there's a token whenever it changes (sign-in, sign-out, rejected). */
export function onTokenChange(listener: (signedIn: boolean) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function getToken(): Promise<string | null> {
  if (cached === undefined) {
    cached = Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) ?? null : await SecureStore.getItemAsync(KEY);
  }
  return cached;
}

async function setToken(token: string | null): Promise<void> {
  const changed = (cached ?? null) !== token;
  cached = token;
  if (Platform.OS === 'web') {
    if (token === null) globalThis.localStorage?.removeItem(KEY);
    else globalThis.localStorage?.setItem(KEY, token);
  } else if (token === null) {
    await SecureStore.deleteItemAsync(KEY);
  } else {
    await SecureStore.setItemAsync(KEY, token);
  }
  if (changed) listeners.forEach((listener) => listener(token !== null));
}

/**
 * Why it didn't work: wrong email/password (or an invalid email for a reset), Google refused,
 * too many new Google accounts from here today, too many attempts, or no connection.
 */
export class SignInError extends Error {
  constructor(readonly reason: 'credentials' | 'google' | 'google-limit' | 'too-many' | 'network') {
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
  const google = path.endsWith('google');
  if (response.status === 429) throw new SignInError(google ? 'google-limit' : 'too-many');
  if (!response.ok) throw new SignInError(google ? 'google' : 'credentials');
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

/**
 * "Continuar con Google" on the web goes through Google's pages: the server comes back to
 * /sign-in?google=CODE (or ?error=google / google-limit), and the code, good once for two minutes,
 * is traded here for the token.
 */
export function googleSignInUrl(locale: string): string {
  return `${API_URL}/api/auth/google?${new URLSearchParams({ app: '1', locale })}`;
}

export function signInWithGoogleCode(code: string): Promise<void> {
  return signIn('/api/app/google', { code });
}

/** Whether the server has Google sign-in set up (GOOGLE_CLIENT_ID and _SECRET). */
export async function googleOffered(): Promise<boolean> {
  try {
    const response = await fetch(`${API_URL}/api/auth/options`, { headers: { Accept: 'application/json' } });
    return response.ok && ((await response.json()) as { google?: boolean }).google === true;
  } catch {
    return false;
  }
}

/**
 * Why a new account from an invite didn't work: the email has an account already, a field is
 * wrong, the invite no longer works, too many tries from here, or no connection.
 */
export class SignUpError extends Error {
  constructor(
    readonly reason: 'email-taken' | 'invalid' | 'gone' | 'too-many' | 'network',
    readonly fields: string[] = [],
  ) {
    super(reason);
  }
}

/** A new account in the inviting household (POST /api/invites/{code}/sign-up); this phone is signed in. */
export async function signUpWithInvite(code: string, body: { displayName: string; email: string; password: string; locale: string }): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/invites/${encodeURIComponent(code)}/sign-up`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ ...body, device: Constants.deviceName ?? Platform.OS }),
    });
  } catch {
    throw new SignUpError('network');
  }
  if (response.status === 404) throw new SignUpError('gone');
  if (response.status === 429) throw new SignUpError('too-many');
  if (response.status === 422) {
    const error = (await response.json().catch(() => null)) as { violations?: { propertyPath: string; code?: string }[] } | null;
    const violations = error?.violations ?? [];
    throw new SignUpError(violations.some((v) => v.code === 'email-taken') ? 'email-taken' : 'invalid', violations.map((v) => v.propertyPath));
  }
  if (!response.ok) throw new SignUpError('network');
  const { token } = (await response.json()) as { token: string };
  await setToken(token);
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
  if ((await getToken()) !== null) await setToken(null);
}

/** Asks for a link to choose a new password; the API answers the same whether the account exists or not. */
export async function requestPasswordReset(email: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/password/forgot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email }),
    });
  } catch {
    throw new SignInError('network');
  }
  if (!response.ok) throw new SignInError(response.status === 429 ? 'too-many' : 'credentials');
}
