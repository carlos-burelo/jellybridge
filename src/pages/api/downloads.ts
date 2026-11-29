import type { APIRoute } from 'astro';
import { clearFinished, getAllDownloads } from '../../lib/store';
import { isRequestAuthenticated } from '../../lib/auth';

export const GET: APIRoute = () => {
  return new Response(JSON.stringify(getAllDownloads()), {
    headers: { 'Content-Type': 'application/json' },
  });
};

/** DELETE /api/downloads?finished=1 → elimina descargas terminadas (done/error) de la vista. */
export const DELETE: APIRoute = async ({ request, url }) => {
  if (!isRequestAuthenticated(request)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }
  if (url.searchParams.get('finished') !== '1') {
    return new Response(JSON.stringify({ error: 'Use ?finished=1' }), { status: 400 });
  }
  const removed = clearFinished();
  return new Response(JSON.stringify({ ok: true, removed }), {
    headers: { 'Content-Type': 'application/json' },
  });
};
