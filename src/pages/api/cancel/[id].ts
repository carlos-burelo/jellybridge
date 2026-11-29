import type { APIRoute } from 'astro';
import { cancelDownload } from '../../../lib/pipeline';
import { isRequestAuthenticated } from '../../../lib/auth';

export const POST: APIRoute = async ({ params, request }) => {
  if (!isRequestAuthenticated(request)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }
  try {
    await cancelDownload(params.id!);
    return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ error: message }), { status: 400, headers: { 'Content-Type': 'application/json' } });
  }
};
