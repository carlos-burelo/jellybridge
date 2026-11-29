import { mkdirSync, openSync, writeSync, closeSync, unlinkSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { updateDownload } from './store';
import { logger } from './logger';
import { freeBytesFor, formatBytesES, tempNameFor } from './paths';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36';
const PROGRESS_MS = 250; // throttle de progreso: 4 eventos/segundo como máximo

export interface DownloadOpts {
  signal?: AbortSignal;
  /** Multiplica el tamaño para reservar holgura (2 en archivos, ~1.2 en video). */
  spaceMultiplier?: number;
  /** Referer de navegador (algunos hostings lo exigen en la descarga). */
  referer?: string;
}

function envInt(name: string, def: number): number {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : def;
}

/** Reporta progreso throttled (siempre fuerza el 100% final). */
function createReporter(downloadId: string, totalBytes: number) {
  let last = 0;
  return (downloadedBytes: number, force = false) => {
    const now = Date.now();
    if (!force && now - last < PROGRESS_MS && downloadedBytes !== totalBytes) return;
    last = now;
    const progress = totalBytes > 0 ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)) : 0;
    updateDownload(downloadId, { downloadedBytes, progress });
  };
}

function checkSpace(tempDir: string, totalBytes: number, multiplier: number, filename: string): void {
  if (totalBytes <= 0) return;
  const free = freeBytesFor(tempDir);
  const need = Math.ceil(totalBytes * multiplier);
  if (free >= 0 && need > free) {
    const msg = `Espacio insuficiente en temporal: se necesitan ~${formatBytesES(need)} y hay ${formatBytesES(free)} libres`;
    logger.error('download', msg, filename);
    throw new Error(msg);
  }
}

interface Probe {
  size: number;
  ranges: boolean;
}

/** HEAD para saber tamaño + si acepta rangos. Null = no se pudo saber (fallback a 1 hilo). */
async function probeUrl(url: string, signal?: AbortSignal, referer?: string): Promise<Probe | null> {
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      headers: { 'User-Agent': UA, ...(referer ? { Referer: referer } : {}) },
      signal,
    });
    if (!res.ok) return null;
    const size = Number(res.headers.get('content-length') ?? 0);
    const ranges = (res.headers.get('accept-ranges') ?? '').toLowerCase().includes('bytes');
    await res.body?.cancel().catch(() => {});
    return { size, ranges };
  } catch {
    return null;
  }
}

export async function downloadFile(
  downloadId: string,
  directUrl: string,
  filename: string,
  tempDir: string,
  opts: DownloadOpts = {}
): Promise<string> {
  mkdirSync(tempDir, { recursive: true });
  const destPath = join(tempDir, tempNameFor(downloadId, filename));

  logger.info('download', `Starting download: ${filename}`, directUrl);

  const segments = envInt('DOWNLOAD_SEGMENTS', 4);
  const minSegment = envInt('DOWNLOAD_MIN_SEGMENT_MB', 10) * 1024 * 1024;

  if (segments > 1 && !opts.signal?.aborted) {
    const probe = await probeUrl(directUrl, opts.signal, opts.referer);
    if (probe && probe.size > 0 && probe.ranges) {
      const n = Math.max(1, Math.min(segments, Math.floor(probe.size / minSegment)));
      if (n > 1) {
        logger.info('download', `Descarga paralela: ${n} segmentos (${formatBytesES(probe.size)})`, filename);
        return downloadSegmented(downloadId, directUrl, filename, destPath, tempDir, probe.size, n, opts);
      }
    }
  }

  return downloadSingle(downloadId, directUrl, filename, destPath, tempDir, opts);
}

/** Un hilo clásico (fallback y archivos pequeños). */
async function downloadSingle(
  downloadId: string,
  directUrl: string,
  filename: string,
  destPath: string,
  tempDir: string,
  opts: DownloadOpts
): Promise<string> {
  const res = await fetch(directUrl, {
    headers: { 'User-Agent': UA, ...(opts.referer ? { Referer: opts.referer } : {}) },
    signal: opts.signal,
  });

  if (!res.ok) {
    const msg = `Download failed: HTTP ${res.status}`;
    logger.error('download', msg, filename);
    throw new Error(msg);
  }

  const totalBytes = Number(res.headers.get('content-length') ?? 0);
  checkSpace(tempDir, totalBytes, opts.spaceMultiplier ?? 1.2, filename);

  logger.info('download', `File size: ${totalBytes > 0 ? (totalBytes / 1024 / 1024).toFixed(1) + ' MB' : 'unknown'}`, filename);
  updateDownload(downloadId, { status: 'downloading', totalBytes });
  const report = createReporter(downloadId, totalBytes);

  const { createWriteStream } = await import('node:fs');
  const writer = createWriteStream(destPath);
  let downloadedBytes = 0;

  if (!res.body) throw new Error('No response body');

  try {
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      writer.write(chunk);
      downloadedBytes += chunk.length;
      report(downloadedBytes);
    }
  } catch (err) {
    writer.destroy();
    if (opts.signal?.aborted) {
      try {
        if (existsSync(destPath)) unlinkSync(destPath);
      } catch { /* ignore */ }
      throw new Error('Descarga cancelada por el usuario');
    }
    throw err;
  }

  await new Promise<void>((resolve, reject) => {
    writer.end();
    writer.on('finish', resolve);
    writer.on('error', reject);
  });

  report(downloadedBytes, true);
  logger.info('download', `Download complete: ${filename}`, destPath);
  return destPath;
}

/** N conexiones Range en paralelo, escritura posicional en el mismo archivo. */
async function downloadSegmented(
  downloadId: string,
  directUrl: string,
  filename: string,
  destPath: string,
  tempDir: string,
  totalBytes: number,
  n: number,
  opts: DownloadOpts
): Promise<string> {
  checkSpace(tempDir, totalBytes, opts.spaceMultiplier ?? 2, filename);
  updateDownload(downloadId, { status: 'downloading', totalBytes });
  const report = createReporter(downloadId, totalBytes);

  const fd = openSync(destPath, 'w');
  let downloaded = 0;
  const onBytes = (len: number) => {
    downloaded += len;
    report(downloaded);
  };

  const segSize = Math.ceil(totalBytes / n);
  const jobs: Promise<void>[] = [];
  for (let i = 0; i < n; i++) {
    const start = i * segSize;
    const end = Math.min(start + segSize - 1, totalBytes - 1);
    if (start > end) break;
    jobs.push(fetchSegment(directUrl, fd, start, end, onBytes, opts.signal, opts.referer));
  }

  try {
    await Promise.all(jobs);
  } catch (err) {
    try {
      closeSync(fd);
    } catch { /* ignore */ }
    try {
      if (existsSync(destPath)) unlinkSync(destPath);
    } catch { /* ignore */ }
    if (opts.signal?.aborted) throw new Error('Descarga cancelada por el usuario');
    throw err;
  }
  closeSync(fd);

  report(downloaded, true);
  logger.info('download', `Download complete (${n} segmentos): ${filename}`, destPath);
  return destPath;
}

/** Descarga un rango [start, end] con hasta 3 intentos. */
async function fetchSegment(
  url: string,
  fd: number,
  start: number,
  end: number,
  onBytes: (len: number) => void,
  signal?: AbortSignal,
  referer?: string
): Promise<void> {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (signal?.aborted) throw new Error('Descarga cancelada por el usuario');
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, Range: `bytes=${start}-${end}`, ...(referer ? { Referer: referer } : {}) },
        signal,
      });
      if (res.status !== 206 || !res.body) {
        throw new Error(`Segmento rechazado (HTTP ${res.status}) — el servidor no acepta rangos`);
      }
      let pos = start;
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        writeSync(fd, chunk, 0, chunk.length, pos);
        pos += chunk.length;
        onBytes(chunk.length);
      }
      return; // segmento completo
    } catch (err) {
      lastErr = err;
      if (signal?.aborted) throw err;
      // Reintenta el segmento entero (la escritura es posicional, no hay duplicados)
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Segmento fallido tras 3 intentos');
}
