import { createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE_NAME = 'jb_session';
const SESSION_DAYS = 30;

export interface AuthConfig {
  enabled: boolean;
  username: string;
  /** Razón por la que auth está desactivado (para mostrar banner en dev). */
  disabledReason: string | null;
}

function getSecret(): string {
  return process.env.AUTH_SECRET || process.env.AUTH_PASSWORD || 'jellybridge-dev-secret';
}

export function getAuthConfig(): AuthConfig {
  const password = (process.env.AUTH_PASSWORD || '').trim();
  const disabled = (process.env.AUTH_DISABLED || '').toLowerCase() === 'true';

  if (disabled) {
    return { enabled: false, username: '', disabledReason: 'AUTH_DISABLED=true' };
  }
  if (!password) {
    return { enabled: false, username: '', disabledReason: 'Sin AUTH_PASSWORD — configura auth antes de exponer a internet' };
  }
  return {
    enabled: true,
    username: (process.env.AUTH_USERNAME || 'admin').trim() || 'admin',
    disabledReason: null,
  };
}

export function isAuthEnabled(): boolean {
  return getAuthConfig().enabled;
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) return false;
  try {
    return timingSafeEqual(ab, bb);
  } catch {
    return false;
  }
}

export function verifyCredentials(username: string, password: string): boolean {
  const cfg = getAuthConfig();
  if (!cfg.enabled) return true;
  const expectedUser = cfg.username;
  const expectedPass = (process.env.AUTH_PASSWORD || '').trim();
  return safeEqual(username.trim(), expectedUser) && safeEqual(password, expectedPass);
}

/** Crea un token de sesión firmado: user.expiry.signature */
export function signSession(username: string): string {
  const expiry = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
  const payload = `${username}.${expiry}`;
  const sig = createHmac('sha256', getSecret()).update(payload).digest('hex');
  return Buffer.from(`${payload}.${sig}`).toString('base64url');
}

export function verifySessionToken(token: string): string | null {
  try {
    const decoded = Buffer.from(token, 'base64url').toString('utf8');
    const [username, expiryStr, sig] = decoded.split('.');
    if (!username || !expiryStr || !sig) return null;
    const expiry = Number(expiryStr);
    if (!Number.isFinite(expiry) || expiry < Date.now()) return null;

    const cfg = getAuthConfig();
    if (cfg.enabled && username !== cfg.username) return null;

    const expected = createHmac('sha256', getSecret()).update(`${username}.${expiry}`).digest('hex');
    if (!safeEqual(sig, expected)) return null;
    return username;
  } catch {
    return null;
  }
}

export function getSessionCookieHeader(username: string): string {
  const token = signSession(username);
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

export function clearSessionCookieHeader(): string {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export function getCookieToken(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === COOKIE_NAME) return rest.join('=');
  }
  return null;
}

/**
 * Verifica auth para un request (página o API).
 * Acepta: cookie de sesión, Basic Auth (user:pass) o Bearer <AUTH_PASSWORD>.
 */
export function isRequestAuthenticated(request: Request): boolean {
  if (!isAuthEnabled()) return true;

  const token = getCookieToken(request.headers.get('cookie'));
  if (token && verifySessionToken(token)) return true;

  const auth = request.headers.get('authorization');
  if (!auth) return false;

  if (auth.startsWith('Basic ')) {
    try {
      const decoded = Buffer.from(auth.slice(6), 'base64').toString('utf8');
      const idx = decoded.indexOf(':');
      if (idx === -1) return false;
      return verifyCredentials(decoded.slice(0, idx), decoded.slice(idx + 1));
    } catch {
      return false;
    }
  }

  if (auth.startsWith('Bearer ')) {
    const bearer = auth.slice(7).trim();
    const expected = (process.env.AUTH_PASSWORD || '').trim();
    if (expected && safeEqual(bearer, expected)) return true;
    // También acepta una sesión válida como bearer (útil para scripts/SSE)
    if (verifySessionToken(bearer)) return true;
  }

  return false;
}

export const SESSION_COOKIE = COOKIE_NAME;

// --- Rate limiting del login (anti fuerza bruta) ---
const LOGIN_MAX_ATTEMPTS = 8;
const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function loginKey(ip: string | null, username: string): string {
  return `${ip ?? 'unknown'}:${username.trim().toLowerCase() || '-'}`;
}

export function checkLoginAllowed(ip: string | null, username: string): { allowed: boolean; retryAfterSec: number } {
  const key = loginKey(ip, username);
  const now = Date.now();
  const rec = loginAttempts.get(key);
  if (!rec || now >= rec.resetAt) {
    return { allowed: true, retryAfterSec: 0 };
  }
  if (rec.count >= LOGIN_MAX_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((rec.resetAt - now) / 1000) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordLoginFailure(ip: string | null, username: string): void {
  const key = loginKey(ip, username);
  const now = Date.now();
  const rec = loginAttempts.get(key);
  if (!rec || now >= rec.resetAt) {
    loginAttempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    rec.count++;
  }
  // Limpieza oportunista
  if (loginAttempts.size > 1000) {
    for (const [k, v] of loginAttempts) {
      if (now >= v.resetAt) loginAttempts.delete(k);
    }
  }
}

export function resetLoginAttempts(ip: string | null, username: string): void {
  loginAttempts.delete(loginKey(ip, username));
}
