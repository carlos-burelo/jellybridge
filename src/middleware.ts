import type { MiddlewareHandler } from 'astro';
import { isAuthEnabled, isRequestAuthenticated } from './lib/auth';

// Rutas públicas: login, health (para healthchecks de Openship/Docker) y assets.
const PUBLIC_PREFIXES = ['/login', '/api/auth/login', '/api/health', '/favicon', '/icon.svg', '/icon.jpg'];

function isPublic(pathname: string): boolean {
  if (pathname === '/favicon.ico') return true;
  return PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + '/') || pathname === p);
}

export const onRequest: MiddlewareHandler = async (context, next) => {
  const { pathname } = context.url;

  // Assets de Astro/_astro y métodos preflight siempre pasan
  if (
    pathname.startsWith('/_astro/') ||
    pathname.startsWith('/_image') ||
    context.request.method === 'OPTIONS'
  ) {
    return next();
  }

  context.locals.authEnabled = isAuthEnabled();

  if (isPublic(pathname)) return next();
  if (isRequestAuthenticated(context.request)) return next();

  // API → 401 JSON (no redirect, para que fetch/SSE lo manejen)
  if (pathname.startsWith('/api/')) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Páginas → login con retorno
  const nextParam = encodeURIComponent(context.url.pathname + context.url.search);
  return context.redirect(`/login?next=${nextParam}`);
};
