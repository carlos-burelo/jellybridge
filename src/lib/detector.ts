export type ContentType = 'archive' | 'video' | 'unknown';

/** Tipo de contenido Jellyfin: a qué biblioteca pertenece. */
export type MediaKind = 'series' | 'movies' | 'unknown';

const ARCHIVE_EXTS = new Set(['.zip', '.rar', '.7z', '.tar', '.gz', '.bz2', '.xz', '.cbz', '.cbr']);
const VIDEO_EXTS = new Set(['.mp4', '.mkv', '.avi', '.mov', '.wmv', '.m4v', '.flv', '.webm', '.ts', '.m2ts', '.mpg', '.mpeg']);

export function detectContentType(filename: string): ContentType {
  const ext = filename.slice(filename.lastIndexOf('.')).toLowerCase();
  if (ARCHIVE_EXTS.has(ext)) return 'archive';
  if (VIDEO_EXTS.has(ext)) return 'video';
  return 'unknown';
}

const SERIES_PATTERNS = [
  /s\d{1,2}e\d{1,3}/i,        // S01E01, s1e5
  /\b\d{1,2}x\d{1,3}\b/i,     // 1x02, 03x14
  /season[ ._\-]*\d+/i,       // Season 2, Season.3
  /temporada[ ._\-]*\d+/i,    // Temporada 1
  /\bep(isodio)?[ ._\-]*\d+/i,// Ep 4, Episodio 12
  /\bcap(itulo)?[ ._\-]*\d+/i,// Cap 7, Capitulo 3
  /serie[ ._\-]*completa/i,   // Serie completa
  /complete[ ._\-]*series/i,  // Complete series
  /s\d{1,2}[ ._\-]+complete/i,// S02 Complete
  /temporada/i,               // "temporada" suelto casi siempre es serie
  /temporadas?[ ._\-]*\d+[ ._\-]*-[ ._\-]*\d+/i, // Temporadas 1-3
];

/**
 * Adivina si un archivo es serie o película por su nombre.
 * Es una sugerencia (puede fallar) — nunca una decisión automática.
 */
export function detectMediaKind(filename: string): MediaKind {
  const base = filename.toLowerCase();
  if (SERIES_PATTERNS.some((re) => re.test(base))) return 'series';
  // Un año (1999, 2024) sin marcas de serie suele ser película
  if (/(19|20)\d{2}/.test(base)) return 'movies';
  return 'unknown';
}
