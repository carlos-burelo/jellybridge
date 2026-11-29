import type { APIRoute } from 'astro';
import { clearSessionCookieHeader } from '../../../lib/auth';

export const POST: APIRoute = async () => {
  return new Response(JSON.stringify({ ok: true }), {
    headers: {
      'Content-Type': 'application/json',
      'Set-Cookie': clearSessionCookieHeader(),
    },
  });
};

export const GET: APIRoute = async () => {
  return new Response(null, {
    status: 303,
    headers: { Location: '/login', 'Set-Cookie': clearSessionCookieHeader() },
  });
};
