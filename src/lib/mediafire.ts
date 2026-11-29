import { logger } from './logger';

const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
  'Upgrade-Insecure-Requests': '1',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-User': '?1',
};

export async function resolveMediafireUrl(pageUrl: string): Promise<{ directUrl: string; filename: string }> {
  logger.info('mediafire', `Resolving URL`, pageUrl);

  // Reintento con backoff para fallos transitorios (red, 5xx). El 403 es
  // bloqueo deliberado: falla rápido con mensaje claro, reintentar no ayuda.
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 1000 * attempt));
    try {
      return await fetchMediafirePage(pageUrl);
    } catch (err) {
      lastErr = err;
      if (err instanceof Error && err.message.includes('HTTP 403')) throw err;
      logger.debug('mediafire', `Intento ${attempt + 1} fallido, reintentando…`);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('No se pudo resolver el enlace');
}

/** ¿Es ya un enlace directo de descarga? (obtenido en el navegador, salta el anti-bots) */
export function isDirectMediafireUrl(url: string): boolean {
  return /https?:\/\/download\d*\.mediafire\.com\//i.test(url.trim());
}

/** Nombre de archivo desde un enlace directo (último segmento de la URL). */
export function filenameFromDirectUrl(url: string): string {
  try {
    const clean = url.trim().split('?')[0];
    const last = decodeURIComponent(clean.split('/').pop() || '');
    const safe = last.replace(/[<>:"|?*\x00-\x1F]/g, '_').trim();
    return safe || 'download';
  } catch {
    return 'download';
  }
}

async function fetchMediafirePage(pageUrl: string): Promise<{ directUrl: string; filename: string }> {

  const res = await fetch(pageUrl, { headers: BROWSER_HEADERS, redirect: 'follow' });

  if (res.status === 403 || res.status === 401) {
    const msg = `MediaFire bloqueó la petición (HTTP ${res.status}). Pega el enlace directo (download*.mediafire.com) desde tu navegador para saltar el bloqueo`;
    logger.error('mediafire', msg, pageUrl);
    throw new Error(msg);
  }

  if (!res.ok) {
    const msg = `Failed to fetch MediaFire page: ${res.status}`;
    logger.error('mediafire', msg, pageUrl);
    throw new Error(msg);
  }

  const html = await res.text();

  const directMatch =
    html.match(/href="(https:\/\/download\d+\.mediafire\.com\/[^"]+)"/) ||
    html.match(/id="downloadButton"[^>]*href="([^"]+)"/) ||
    html.match(/"(https:\/\/download[^"]+mediafire\.com[^"]+)"/);

  if (!directMatch) {
    const msg = 'Could not find direct download URL in MediaFire page';
    logger.error('mediafire', msg, pageUrl);
    throw new Error(msg);
  }

  const directUrl = directMatch[1];

  const filenameMatch =
    html.match(/<div class="filename">([^<]+)<\/div>/) ||
    html.match(/class="dl-btn-label"[^>]*>([^<]+)</) ||
    html.match(/"filename":"([^"]+)"/) ||
    directUrl.match(/\/([^/?]+)\?/);

  const filename = filenameMatch ? filenameMatch[1].trim() : 'download';

  logger.info('mediafire', `Resolved: ${filename}`, directUrl);
  return { directUrl, filename };
}
