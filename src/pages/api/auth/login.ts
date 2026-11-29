import type { APIRoute } from 'astro';
import {
  checkLoginAllowed,
  getSessionCookieHeader,
  isAuthEnabled,
  recordLoginFailure,
  resetLoginAttempts,
  verifyCredentials,
} from '../../../lib/auth';

/**
 * Acepta JSON { username, password } o form-data (del <form> de /login).
 * En éxito: cookie httpOnly + redirect (form) o JSON (fetch).
 * Con rate-limit: 8 intentos / 5 min por IP+usuario.
 */
export const POST: APIRoute = async ({ request, url, clientAddress }) => {
  if (!isAuthEnabled()) {
    return new Response(JSON.stringify({ ok: true, authDisabled: true }), {
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let username = '';
  let password = '';
  const ct = request.headers.get('content-type') || '';
  const isJson = ct.includes('application/json');

  try {
    if (isJson) {
      const body = await request.json();
      username = String(body.username || '');
      password = String(body.password || '');
    } else {
      const form = await request.formData();
      username = String(form.get('username') || '');
      password = String(form.get('password') || '');
    }
  } catch {
    return new Response(JSON.stringify({ error: 'Bad request' }), { status: 400 });
  }

  const gate = checkLoginAllowed(clientAddress, username);
  if (!gate.allowed) {
    const msg = `Demasiados intentos — espera ${Math.ceil(gate.retryAfterSec / 60)} min`;
    if (!isJson) {
      const next = url.searchParams.get('next') || '/';
      return new Response(null, {
        status: 303,
        headers: { Location: `/login?error=rate&next=${encodeURIComponent(next)}` },
      });
    }
    return new Response(JSON.stringify({ error: msg }), {
      status: 429,
      headers: { 'Content-Type': 'application/json', 'Retry-After': String(gate.retryAfterSec) },
    });
  }

  if (!verifyCredentials(username, password)) {
    recordLoginFailure(clientAddress, username);
    // Form clásico → volver al login con error visible
    if (!isJson) {
      const next = url.searchParams.get('next') || '/';
      return new Response(null, {
        status: 303,
        headers: { Location: `/login?error=1&next=${encodeURIComponent(next)}` },
      });
    }
    return new Response(JSON.stringify({ error: 'Invalid credentials' }), { status: 401 });
  }

  resetLoginAttempts(clientAddress, username);
  const cookie = getSessionCookieHeader(username.trim());
  const next = url.searchParams.get('next') || '/';

  if (!isJson) {
    return new Response(null, {
      status: 303,
      headers: { Location: next, 'Set-Cookie': cookie },
    });
  }

  return new Response(JSON.stringify({ ok: true }), {
    headers: { 'Content-Type': 'application/json', 'Set-Cookie': cookie },
  });
};
