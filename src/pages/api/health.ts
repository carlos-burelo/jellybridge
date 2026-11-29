import type { APIRoute } from 'astro';
import { getAuthConfig } from '../../lib/auth';
import { getAllDownloads } from '../../lib/store';

/** Healthcheck público para Openship/Docker. No requiere auth. */
export const GET: APIRoute = () => {
  const auth = getAuthConfig();
  const downloads = getAllDownloads();
  const active = downloads.filter((d) =>
    ['pending', 'downloading', 'extracting', 'moving'].includes(d.status)
  ).length;

  return new Response(
    JSON.stringify({ ok: true, active, total: downloads.length, authEnabled: auth.enabled }),
    { headers: { 'Content-Type': 'application/json' } }
  );
};
