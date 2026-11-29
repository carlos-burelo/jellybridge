import type { APIRoute } from 'astro';
import { readdirSync } from 'node:fs';
import { join, resolve, dirname, parse } from 'node:path';
import { isAbsolutePath, getBrowseRoots, getPlatform } from '../../lib/paths';

/**
 * GET /api/browse?path=<absoluta>
 * Sin `path`: devuelve las raíces (unidades en Windows, / en Linux).
 * Con `path`: lista subdirectorios + `parent` calculado en servidor
 * (así el cliente no lidia con separadores de cada plataforma).
 */
export const GET: APIRoute = async ({ url }) => {
  const raw = url.searchParams.get('path');

  if (!raw) {
    return new Response(
      JSON.stringify({ path: null, parent: null, entries: [], roots: await getBrowseRoots(), platform: getPlatform() }),
      { headers: { 'Content-Type': 'application/json' } }
    );
  }

  if (!isAbsolutePath(raw)) {
    return new Response(JSON.stringify({ error: 'Ruta absoluta inválida' }), { status: 400 });
  }

  const target = resolve(raw);

  try {
    const entries = readdirSync(target, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !e.name.startsWith('$'))
      .map((e) => ({ name: e.name, path: join(target, e.name) }))
      .sort((a, b) => a.name.localeCompare(b.name));

    // ¿Es raíz de filesystem? (C:\ o /) → sin padre
    const root = parse(target).root;
    const parent = target === root ? null : dirname(target);

    return new Response(
      JSON.stringify({ path: target, parent, entries, roots: await getBrowseRoots(), platform: getPlatform() }),
      { headers: { 'Content-Type': 'application/json' } }
    );
  } catch {
    return new Response(JSON.stringify({ error: 'No se puede leer el directorio' }), { status: 500 });
  }
};
