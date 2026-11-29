import type { APIRoute } from 'astro';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { isRequestAuthenticated } from '../../lib/auth';
import { getBrowseRoots, getPlatform, getWindowsUserMediaDirs, isWindows } from '../../lib/paths';
import type { DestinationKind } from '../../lib/settings';

interface Suggestion {
  path: string;
  label: string;
  kind: DestinationKind;
}

/** Raíces típicas donde la gente guarda sus medios (Jellyfin, NAS, etc.). */
const LINUX_ROOTS = ['/media', '/mnt', '/data', '/movies', '/peliculas', '/series', '/shows', '/tvshows'];

const HINTS: { match: RegExp; kind: DestinationKind; label: string }[] = [
  { match: /pel[ií]culas?|movies?|cine/i, kind: 'movies', label: 'Parece tu carpeta de películas' },
  { match: /series|shows?|tvshows?|\btv\b|temporadas/i, kind: 'series', label: 'Parece tu carpeta de series' },
  { match: /anime/i, kind: 'series', label: 'Anime (biblioteca tipo series)' },
  { match: /media|multimedia|jellyfin|videos?|descargas/i, kind: 'custom', label: 'Carpeta de medios' },
];

/**
 * GET /api/suggest-paths
 * Escanea (solo 1 nivel, sin recursión) raíces típicas y sugiere
 * carpetas que parecen bibliotecas de Jellyfin.
 */
export const GET: APIRoute = async ({ request }) => {
  if (!isRequestAuthenticated(request)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  // En Windows se escanean las unidades + carpetas del usuario;
  // en Linux/Docker las rutas típicas de montaje.
  const scanRoots = isWindows()
    ? [...(await getBrowseRoots()).map((r) => r.path), ...getWindowsUserMediaDirs()]
    : LINUX_ROOTS;

  const suggestions: Suggestion[] = [];
  const seen = new Set<string>();

  for (const root of scanRoots) {
    if (suggestions.length >= 12) break;
    let entries: { name: string; path: string }[];
    try {
      if (!existsSync(root)) continue;
      entries = readdirSync(root, { withFileTypes: true })
        .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !e.name.startsWith('$'))
        .map((e) => ({ name: e.name, path: join(root, e.name) }));
    } catch {
      continue;
    }

    for (const { name, path } of entries) {
      if (suggestions.length >= 12 || seen.has(path)) continue;
      seen.add(path);
      const hint = HINTS.find((h) => h.match.test(name));
      if (hint) {
        suggestions.push({ path, label: hint.label, kind: hint.kind });
      }
    }
  }

  return new Response(JSON.stringify({ suggestions, platform: getPlatform() }), {
    headers: { 'Content-Type': 'application/json' },
  });
};
