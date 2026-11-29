import { join, basename } from 'path';
import { unlinkSync, renameSync, copyFileSync, mkdirSync, existsSync, readdirSync } from 'fs';
import { resolveMediafireUrl, isDirectMediafireUrl, filenameFromDirectUrl } from './mediafire';
import { resolve as resolveMegaupUrl } from './providers/megaup';
import { downloadFile } from './downloader';
import { extractWithPasswords, killExtraction } from './extractor';
import { detectContentType } from './detector';
import { createDownload, updateDownload, getDownload, removeDownload, referencedTempFiles, isOwnTempFile } from './store';
import { loadSettings } from './settings';
import { logger } from './logger';
import { libraryFolderFor } from './paths';
import { refreshJellyfinLibrary } from './jellyfin';
import type { Provider } from './store';
import type { DestinationKind } from './paths';

export type { Provider };

// Limpieza única al arrancar el proceso
try {
  cleanupOrphanTemps(loadSettings().tempDir);
} catch { /* ignore */ }

const controllers = new Map<string, AbortController>();

function controllerFor(id: string): AbortSignal {
  let ctrl = controllers.get(id);
  if (!ctrl) {
    ctrl = new AbortController();
    controllers.set(id, ctrl);
  }
  return ctrl.signal;
}

/** Cancela una descarga en curso: aborta fetch + mata extracción + limpia temporal. */
export async function cancelDownload(downloadId: string): Promise<void> {
  const d = getDownload(downloadId);
  if (!d) throw new Error('Download not found');
  if (d.status === 'done') throw new Error('La descarga ya terminó');
  if (d.status === 'error') throw new Error('La descarga ya falló — usa reintentar o elimínala');

  controllers.get(downloadId)?.abort();
  killExtraction(downloadId);

  if (d.tempFilePath && existsSync(d.tempFilePath)) {
    try {
      unlinkSync(d.tempFilePath);
    } catch { /* ignore */ }
  }
  logger.info('system', 'Descarga cancelada por el usuario', d.url);
  updateDownload(downloadId, {
    status: 'error',
    error: 'Cancelada por el usuario — puedes reintentar o eliminarla',
    tempFilePath: undefined,
    progress: 0,
  });
  controllers.delete(downloadId);
}

/** Elimina una descarga terminada (o cancelada) del historial. */
export async function deleteDownload(downloadId: string): Promise<void> {
  const d = getDownload(downloadId);
  if (!d) throw new Error('Download not found');
  if (d.status !== 'done' && d.status !== 'error') {
    throw new Error('Solo se pueden eliminar descargas terminadas (cancela primero las activas)');
  }
  removeDownload(downloadId);
  controllers.delete(downloadId);
}

export async function startDownload(
  url: string,
  destinationId: string,
  provider: Provider = 'mediafire'
): Promise<string> {
  const settings = loadSettings();
  const destination = settings.destinations.find((d) => d.id === destinationId);
  if (!destination) throw new Error('Destination not found');

  logger.info('system', `New download queued via ${provider}`, url);

  const download = createDownload({
    provider,
    url,
    filename: '',
    contentType: 'unknown',
    destinationId,
    destinationName: destination.name,
    status: 'pending',
    progress: 0,
    totalBytes: 0,
    downloadedBytes: 0,
  });

  runPipeline(download.id, url, provider, destination.path, destination.kind, settings.passwords, settings.tempDir);
  return download.id;
}

export async function retryDownload(downloadId: string): Promise<void> {
  const d = getDownload(downloadId);
  if (!d) throw new Error('Download not found');
  if (d.status !== 'error') throw new Error('Only failed downloads can be retried');

  const settings = loadSettings();
  const destination = settings.destinations.find((x) => x.id === d.destinationId);
  if (!destination) throw new Error('Destination no longer exists');

  const hasTempFile = !!d.tempFilePath && existsSync(d.tempFilePath);
  const mode = hasTempFile ? 'extraction-only' : 'full';

  logger.info('system', `Retry #${d.retryCount + 1} (${mode})`, d.url);

  updateDownload(downloadId, {
    status: 'pending',
    error: undefined,
    progress: 0,
    retryCount: d.retryCount + 1,
  });

  if (hasTempFile) {
    // Skip download — reuse existing temp file
    runExtractionOnly(downloadId, d.tempFilePath!, destination, settings.passwords);
  } else {
    runPipeline(downloadId, d.url, d.provider, destination.path, destination.kind, settings.passwords, settings.tempDir, downloadId);
  }
}

async function moveFile(src: string, destDir: string, finalName?: string): Promise<void> {
  mkdirSync(destDir, { recursive: true });
  const dest = join(destDir, finalName ?? basename(src));
  logger.info('move', `Moving to ${destDir}`, src);
  try {
    renameSync(src, dest);
    logger.info('move', `Move complete (rename)`, dest);
  } catch {
    logger.debug('move', `rename failed (cross-device), fallback to copy+delete`);
    copyFileSync(src, dest);
    unlinkSync(src);
    logger.info('move', `Move complete (copy+delete)`, dest);
  }
}

async function runExtractionOnly(
  downloadId: string,
  filePath: string,
  destination: { path: string; kind: DestinationKind },
  passwords: string[]
): Promise<void> {
  const signal = controllerFor(downloadId);
  try {
    const destDir = destination.kind === 'custom' ? destination.path : libraryFolderFor(destination.path, basename(filePath));
    updateDownload(downloadId, { status: 'extracting', progress: 0, tempFilePath: filePath });
    await extractWithPasswords(downloadId, filePath, destDir, passwords, (pct) => {
      updateDownload(downloadId, { progress: pct });
    }, signal);
    unlinkSync(filePath);
    logger.info('system', `Extraction retry complete`, filePath);
    updateDownload(downloadId, { status: 'done', progress: 100, tempFilePath: undefined });
    controllers.delete(downloadId);
    await refreshJellyfinLibrary();
  } catch (err: unknown) {
    controllers.delete(downloadId);
    if (signal.aborted) {
      updateDownload(downloadId, { status: 'error', error: 'Cancelada por el usuario — puedes reintentar o eliminarla', tempFilePath: undefined });
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    logger.error('system', `Extraction retry failed: ${message}`);
    // Keep tempFilePath — user can retry again
    updateDownload(downloadId, { status: 'error', error: message });
  }
}

/** Referer de navegador: muchos hostings lo exigen en la descarga directa. */
function refererFor(provider: Provider, url: string): string | undefined {
  if (provider === 'mediafire') {
    return isDirectMediafireUrl(url) ? 'https://www.mediafire.com/' : url;
  }
  return url;
}

export async function runPipeline(
  downloadId: string,
  url: string,
  provider: Provider,
  destPath: string,
  destKind: DestinationKind,
  passwords: string[],
  tempDir: string,
  existingId?: string
): Promise<void> {
  const signal = controllerFor(downloadId);
  let filePath: string | null = null;
  try {
    // Enlace directo (download*.mediafire.com): salta la página bloqueada por anti-bots
    const { directUrl, filename } =
      provider === 'mediafire'
        ? isDirectMediafireUrl(url)
          ? { directUrl: url.trim(), filename: filenameFromDirectUrl(url) }
          : await resolveMediafireUrl(url)
        : provider === 'megaup'
          ? await resolveMegaupUrl(url)
          : (() => { throw new Error(`Unknown provider: ${provider}`); })();

    const contentType = detectContentType(filename);
    logger.info('system', `Detected content type: ${contentType}`, filename);
    updateDownload(downloadId, { filename, contentType });

    if (signal.aborted) throw new Error('Descarga cancelada por el usuario');
    filePath = await downloadFile(downloadId, directUrl, filename, tempDir, {
      signal,
      spaceMultiplier: contentType === 'archive' ? 2 : 1.2,
      referer: refererFor(provider, url),
    });

    if (signal.aborted) throw new Error('Descarga cancelada por el usuario');

    if (contentType === 'archive') {
      // Jellyfin quiere una carpeta por título; "custom" mantiene el volcado plano.
      const destDir = destKind === 'custom' ? destPath : libraryFolderFor(destPath, filename);
      updateDownload(downloadId, { status: 'extracting', progress: 0, tempFilePath: filePath });
      await extractWithPasswords(downloadId, filePath, destDir, passwords, (pct) => {
        updateDownload(downloadId, { progress: pct });
      }, signal);
      unlinkSync(filePath);
      filePath = null;
    } else {
      updateDownload(downloadId, { status: 'moving', progress: 100 });
      if (destKind === 'custom') {
        await moveFile(filePath, destPath, filename);
      } else {
        await moveFile(filePath, libraryFolderFor(destPath, filename), filename);
      }
      filePath = null;
    }

    logger.info('system', `Pipeline complete: ${filename}`, destPath);
    updateDownload(downloadId, { status: 'done', progress: 100, tempFilePath: undefined });
    controllers.delete(downloadId);
    await refreshJellyfinLibrary();
  } catch (err: unknown) {
    controllers.delete(downloadId);
    const message = err instanceof Error ? err.message : String(err);
    const cancelled = signal.aborted || message.includes('Cancelada') || message.includes('cancelada');
    logger.error('system', `Pipeline failed: ${message}`, url);
    // Si fue cancelación, el temporal ya se limpió en cancelDownload()
    const keepTemp = !cancelled && filePath ? filePath : undefined;
    updateDownload(downloadId, {
      status: 'error',
      error: cancelled ? 'Cancelada por el usuario — puedes reintentar o eliminarla' : message,
      tempFilePath: keepTemp ?? undefined,
    });
    filePath = null; // don't delete in finally — kept intentionally
  }
}

/** Limpieza de temporales huérfanos al arrancar (solo archivos nuestros no referenciados). */
export function cleanupOrphanTemps(tempDir: string): void {
  let entries: string[];
  try {
    mkdirSync(tempDir, { recursive: true });
    entries = readdirSync(tempDir);
  } catch {
    return;
  }
  const refs = referencedTempFiles();
  let removed = 0;
  for (const name of entries) {
    if (!isOwnTempFile(name)) continue;
    const full = join(tempDir, name);
    if (refs.has(full)) continue;
    try {
      unlinkSync(full);
      removed++;
    } catch { /* ignore */ }
  }
  if (removed > 0) logger.info('system', `Limpieza: ${removed} temporal(es) huérfano(s) eliminado(s)`);
}
