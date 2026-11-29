import { join } from 'node:path';
import { existsSync, promises as fsp, constants as fsConstants, statfsSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';

export function isWindows(): boolean {
  return process.platform === 'win32';
}

export function getPlatform(): 'windows' | 'linux' {
  return isWindows() ? 'windows' : 'linux';
}

export function getDataDir(): string {
  return process.env.DATA_DIR || join(process.cwd(), 'data');
}

export function getSettingsPath(): string {
  return join(getDataDir(), 'settings.json');
}

export function getLogsPath(): string {
  return join(getDataDir(), 'logs.jsonl');
}

export function getDownloadsPath(): string {
  return join(getDataDir(), 'downloads.json');
}

export function getDefaultTempDir(): string {
  if (process.env.TEMP_DIR) return process.env.TEMP_DIR;
  // En dev (Windows) dentro de data/ para no ensuciar el sistema;
  // en prod (Linux/Docker) el temporal clásico (sobrescrito por compose).
  return isWindows() ? join(getDataDir(), 'tmp') : '/tmp/jellybridge';
}

/** A qué biblioteca de Jellyfin apunta el destino. */
export type DestinationKind = 'movies' | 'series' | 'custom';

export function isKind(v: unknown): v is DestinationKind {
  return v === 'movies' || v === 'series' || v === 'custom';
}

/** ¿Es una ruta absoluta válida para la plataforma donde corre el servidor? */
export function isAbsolutePath(p: string): boolean {
  if (!p || typeof p !== 'string') return false;
  const v = p.trim();
  if (isWindows()) return /^[a-zA-Z]:[\\/]/.test(v) || v.startsWith('\\\\');
  return v.startsWith('/');
}

export interface BrowseRoot {
  name: string;
  path: string;
}

/** Puntos de partida del explorador según plataforma. */
export function getBrowseRootsSync(): BrowseRoot[] {
  if (!isWindows()) return [{ name: 'Sistema (/)', path: '/' }];
  return [{ name: 'Unidad C:', path: 'C:\\' }];
}

// El sondeo de unidades en Windows DEBE ser asíncrono: existsSync() bloquea
// el event loop y una unidad de red inalcanzable puede tardar 60s+ en fallar,
// dejando colgada toda la app (el picker se queda girando eternamente).
const ROOTS_TTL_MS = 5 * 60 * 1000;
const DRIVE_TIMEOUT_MS = 1500;
let rootsCache: { at: number; roots: BrowseRoot[] } | null = null;
let rootsInflight: Promise<BrowseRoot[]> | null = null;

function after(ms: number): Promise<null> {
  return new Promise((resolve) => setTimeout(() => resolve(null), ms));
}

async function driveReadable(drive: string): Promise<boolean> {
  try {
    // fsp.access corre en el threadpool (no bloquea el event loop);
    // la carrera con timeout evita esperar a unidades muertas.
    await Promise.race([
      fsp.access(drive, fsConstants.R_OK),
      after(DRIVE_TIMEOUT_MS).then(() => Promise.reject(new Error('drive-timeout'))),
    ]);
    return true;
  } catch {
    return false;
  }
}

export async function getBrowseRoots(): Promise<BrowseRoot[]> {
  if (!isWindows()) return [{ name: 'Sistema (/)', path: '/' }];
  if (rootsCache && Date.now() - rootsCache.at < ROOTS_TTL_MS) return rootsCache.roots;
  if (rootsInflight) return rootsInflight;
  rootsInflight = (async () => {
    const letters = Array.from({ length: 24 }, (_, i) => String.fromCharCode(67 + i)); // C-Z
    const found = (
      await Promise.all(
        letters.map(async (l) => ((await driveReadable(`${l}:\\`)) ? { name: `Unidad ${l}:`, path: `${l}:\\` } : null))
      )
    ).filter((r): r is BrowseRoot => r !== null);
    const roots = found.length > 0 ? found : [{ name: 'Unidad C:', path: 'C:\\' }];
    rootsCache = { at: Date.now(), roots };
    rootsInflight = null;
    return roots;
  })();
  return rootsInflight;
}

/** Carpetas personales típicas donde la gente guarda medios (solo Windows). */
export function getWindowsUserMediaDirs(): string[] {
  try {
    const home = homedir();
    return [join(home, 'Videos'), join(home, 'Descargas'), join(home, 'Downloads')].filter((d) => existsSync(d));
  } catch {
    return [];
  }
}

export function getSystemTempFallback(): string {
  return join(tmpdir(), 'jellybridge');
}

/** Prefijo de nuestros archivos temporales: permite identificar huérfanos. */
export const TEMP_PREFIX = 'jb-';

/** Nombre temporal único que conserva la extensión (las herramientas lo necesitan). */
export function tempNameFor(downloadId: string, filename: string): string {
  const safe = filename.split(/[/\\]/).pop() || 'download';
  const short = downloadId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8);
  const dot = safe.lastIndexOf('.');
  if (dot <= 0) return `${TEMP_PREFIX}${short}-${safe}`;
  return `${TEMP_PREFIX}${short}-${safe.slice(0, dot).slice(0, 80)}${safe.slice(dot)}`;
}

/** Carpeta de biblioteca para una descarga (Jellyfin quiere una carpeta por título). */
export function libraryFolderFor(destPath: string, filename: string): string {
  const base = (filename.split(/[/\\]/).pop() || 'download').replace(/\.[^.]+$/, '').trim() || 'download';
  const folder = base.slice(0, 100).replace(/[<>:"|?*\x00-\x1F]/g, '_');
  return join(destPath, folder);
}

/** Bytes libres en el filesystem que contiene `dir`. -1 si no se puede saber. */
export function freeBytesFor(dir: string): number {
  try {
    const st = statfsSync(dir);
    return st.bavail * st.bsize;
  } catch {
    return -1;
  }
}

export function formatBytesES(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** i).toFixed(1)} ${units[i]}`;
}
