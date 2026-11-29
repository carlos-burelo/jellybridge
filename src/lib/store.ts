import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { getDownloadsPath, TEMP_PREFIX } from './paths';
import { logger } from './logger';

export type DownloadStatus = 'pending' | 'downloading' | 'extracting' | 'moving' | 'done' | 'error';
export type Provider = 'mediafire' | 'megaup';
export type ContentType = 'archive' | 'video' | 'unknown';

export interface Download {
  id: string;
  provider: Provider;
  url: string;
  filename: string;
  contentType: ContentType;
  destinationId: string;
  destinationName: string;
  status: DownloadStatus;
  progress: number;
  totalBytes: number;
  downloadedBytes: number;
  error?: string;
  tempFilePath?: string;   // kept on extraction failure — enables retry without re-download
  retryCount: number;
  createdAt: number;
}

const downloads = new Map<string, Download>();
const listeners = new Set<(d: Download) => void>();

const DOWNLOADS_PATH = getDownloadsPath();
let lastPersist = 0;
const PERSIST_THROTTLE_MS = 2000;

function persist(force = false): void {
  const now = Date.now();
  if (!force && now - lastPersist < PERSIST_THROTTLE_MS) return;
  lastPersist = now;
  try {
    mkdirSync(dirname(DOWNLOADS_PATH), { recursive: true });
    writeFileSync(DOWNLOADS_PATH, JSON.stringify([...downloads.values()]), 'utf-8');
  } catch (err) {
    console.error('[store] persist failed:', err);
  }
}

export function createDownload(data: Omit<Download, 'id' | 'createdAt' | 'retryCount'>): Download {
  const id = crypto.randomUUID();
  const download: Download = { ...data, id, retryCount: 0, createdAt: Date.now() };
  downloads.set(id, download);
  persist(true);
  return download;
}

export function updateDownload(id: string, patch: Partial<Download>): Download | undefined {
  const d = downloads.get(id);
  if (!d) return undefined;
  const updated = { ...d, ...patch };
  downloads.set(id, updated);
  listeners.forEach((fn) => fn(updated));
  // Las transiciones de estado se persisten siempre; el progreso, throttled.
  persist(patch.status !== undefined);
  return updated;
}

export function getDownload(id: string): Download | undefined {
  return downloads.get(id);
}

export function getAllDownloads(): Download[] {
  return [...downloads.values()].sort((a, b) => b.createdAt - a.createdAt);
}

export function removeDownload(id: string): Download | undefined {
  const d = downloads.get(id);
  if (!d) return undefined;
  // Limpia su temporal si aún existe
  if (d.tempFilePath) {
    try {
      if (existsSync(d.tempFilePath)) unlinkSync(d.tempFilePath);
    } catch { /* ignore */ }
  }
  downloads.delete(id);
  persist(true);
  return d;
}

export function subscribe(fn: (d: Download) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const FINISHED: DownloadStatus[] = ['done', 'error'];

export function clearFinished(): number {
  let removed = 0;
  for (const [id, d] of downloads) {
    if (FINISHED.includes(d.status)) {
      removeDownload(id);
      removed++;
    }
  }
  return removed;
}

/**
 * Restaura el historial al arrancar y marca como reintentables las que
 * quedaron a medias por un reinicio. Solo conserva el temporal si el
 * archivo sigue existiendo; si no, retry = descarga completa.
 */
export function restoreOnBoot(): void {
  let saved: Download[] = [];
  try {
    if (!existsSync(DOWNLOADS_PATH)) return;
    const raw = JSON.parse(readFileSync(DOWNLOADS_PATH, 'utf-8'));
    if (!Array.isArray(raw)) return;
    saved = raw.filter((d) => d && typeof d.id === 'string');
  } catch {
    return;
  }

  for (const d of saved) {
    const interrupted = d.status === 'pending' || d.status === 'downloading' || d.status === 'extracting' || d.status === 'moving';
    const tempKept = d.tempFilePath && existsSync(d.tempFilePath) ? d.tempFilePath : undefined;
    downloads.set(d.id, {
      ...d,
      status: interrupted ? 'error' : d.status,
      error: interrupted ? 'Interrumpido por reinicio — puedes reintentar' : d.error,
      tempFilePath: tempKept,
      progress: interrupted ? 0 : d.progress,
    });
  }
  if (saved.length > 0) {
    try {
      logger.info('system', `Historial restaurado: ${saved.length} descarga(s)`);
    } catch { /* logger aún no listo — no pasa nada */ }
    persist(true);
  }
}

/** Referencias a temporales que aún sirven (para no borrarlos en la limpieza). */
export function referencedTempFiles(): Set<string> {
  const refs = new Set<string>();
  for (const d of downloads.values()) {
    if (d.tempFilePath) refs.add(d.tempFilePath);
  }
  return refs;
}

/** ¿Es un temporal nuestro (seguro de borrar si es huérfano)? */
export function isOwnTempFile(name: string): boolean {
  return name.startsWith(TEMP_PREFIX);
}

// Restaurar al cargar el módulo (el proceso es long-lived: una sola vez)
restoreOnBoot();
