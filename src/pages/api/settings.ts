import type { APIRoute } from 'astro';
import { loadSettings, saveSettings, validateSettings } from '../../lib/settings';
import { isRequestAuthenticated } from '../../lib/auth';

export const GET: APIRoute = () => {
  return new Response(JSON.stringify(loadSettings()), {
    headers: { 'Content-Type': 'application/json' },
  });
};

export const POST: APIRoute = async ({ request }) => {
  if (!isRequestAuthenticated(request)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }
  try {
    const body = await request.json();
    const problem = validateSettings(body);
    if (problem) {
      return new Response(JSON.stringify({ error: problem }), { status: 400 });
    }
    saveSettings(body);
    return new Response(JSON.stringify({ ok: true }), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};
