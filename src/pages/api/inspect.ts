import type { APIRoute } from 'astro';
import { isRequestAuthenticated } from '../../lib/auth';
import { detectContentType, detectMediaKind } from '../../lib/detector';
import { loadSettings, suggestDestination } from '../../lib/settings';
import { resolveMediafireUrl, isDirectMediafireUrl, filenameFromDirectUrl } from '../../lib/mediafire';
import { resolve as resolveMegaupUrl } from '../../lib/providers/megaup';

/**
 * POST /api/inspect { url, provider }
 * Resuelve la URL sin descargar y devuelve el nombre real del archivo,
 * qué tipo de contenido es y qué destino conviene (si hay uno del tipo).
 * Se usa para preseleccionar el destino en el formulario — es solo sugerencia.
 */
export const POST: APIRoute = async ({ request }) => {
  if (!isRequestAuthenticated(request)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  let url = '';
  let provider = 'mediafire';
  try {
    const body = await request.json();
    url = String(body.url || '').trim();
    provider = String(body.provider || 'mediafire');
  } catch {
    return new Response(JSON.stringify({ error: 'Bad request' }), { status: 400 });
  }

  if (!url || !/^https?:\/\//i.test(url)) {
    return new Response(JSON.stringify({ error: 'URL inválida' }), { status: 400 });
  }

  try {
    // Enlace directo: sin fetch, instantáneo (además salta el anti-bots)
    const filename =
      provider === 'megaup'
        ? (await resolveMegaupUrl(url)).filename
        : isDirectMediafireUrl(url)
          ? filenameFromDirectUrl(url)
          : (await resolveMediafireUrl(url)).filename;

    const mediaKind = detectMediaKind(filename);
    const settings = loadSettings();
    const suggested =
      mediaKind === 'series' || mediaKind === 'movies'
        ? suggestDestination(settings, mediaKind)
        : null;

    return new Response(
      JSON.stringify({
        filename,
        contentType: detectContentType(filename),
        mediaKind,
        suggestedDestinationId: suggested?.id ?? null,
        suggestedDestinationName: suggested?.name ?? null,
      }),
      { headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ error: message }), { status: 422 });
  }
};
