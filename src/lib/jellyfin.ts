import { logger } from './logger';

function config(): { url: string; apiKey: string } | null {
  const url = (process.env.JELLYFIN_URL || '').trim().replace(/\/+$/, '');
  const apiKey = (process.env.JELLYFIN_API_KEY || '').trim();
  if (!url || !apiKey) return null;
  return { url, apiKey };
}

export function isJellyfinRefreshEnabled(): boolean {
  return config() !== null;
}

/**
 * Dispara un escaneo de bibliotecas en Jellyfin. Nunca revienta la
 * descarga: si falla, solo deja un warning en logs.
 */
export async function refreshJellyfinLibrary(): Promise<void> {
  const cfg = config();
  if (!cfg) return;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15_000);
    try {
      const res = await fetch(`${cfg.url}/Library/Refresh?api_key=${encodeURIComponent(cfg.apiKey)}`, {
        method: 'POST',
        signal: ctrl.signal,
      });
      if (!res.ok) {
        logger.warn('system', `Jellyfin refresh devolvió HTTP ${res.status} — el contenido llegará en el próximo escaneo`);
      } else {
        logger.info('system', 'Jellyfin notificado: escaneando bibliotecas');
      }
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    logger.warn('system', `No se pudo avisar a Jellyfin: ${err instanceof Error ? err.message : String(err)}`);
  }
}
