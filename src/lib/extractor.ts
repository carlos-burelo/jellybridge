import { spawn, type ChildProcess } from 'child_process';
import { mkdirSync } from 'fs';
import { extname } from 'path';
import { logger } from './logger';

type ProgressCallback = (pct: number) => void;

// Procesos de extracción en curso, para poder matarlos al cancelar
const runningProcs = new Map<string, ChildProcess>();

export function killExtraction(key: string): void {
  const proc = runningProcs.get(key);
  if (proc && !proc.killed) {
    try {
      proc.kill('SIGKILL');
    } catch { /* ignore */ }
  }
}

function runCommand(
  key: string,
  cmd: string,
  args: string[],
  onProgress?: ProgressCallback,
  signal?: AbortSignal
): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve({ ok: false, output: 'cancelled' });
      return;
    }
    const proc = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    runningProcs.set(key, proc);

    const onAbort = () => {
      try {
        proc.kill('SIGKILL');
      } catch { /* ignore */ }
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    let out = '';

    const onData = (chunk: Buffer) => {
      const text = chunk.toString();
      out += text;
      if (onProgress) {
        const matches = text.match(/(\d{1,3})%/g);
        if (matches) {
          const last = parseInt(matches[matches.length - 1]);
          if (!isNaN(last)) onProgress(last);
        }
      }
    };

    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
    proc.on('close', (code) => {
      runningProcs.delete(key);
      signal?.removeEventListener('abort', onAbort);
      resolve({ ok: code === 0, output: signal?.aborted ? 'cancelled' : out });
    });
    proc.on('error', (err) => {
      runningProcs.delete(key);
      signal?.removeEventListener('abort', onAbort);
      resolve({ ok: false, output: signal?.aborted ? 'cancelled' : err.message });
    });
  });
}

function is7zNative(archivePath: string): boolean {
  const ext = extname(archivePath).toLowerCase();
  return ['.zip', '.7z', '.tar', '.gz', '.bz2', '.xz'].includes(ext);
}

async function tryUnrar(
  key: string,
  archivePath: string,
  destDir: string,
  password?: string,
  onProgress?: ProgressCallback,
  signal?: AbortSignal
): Promise<{ ok: boolean; output: string }> {
  // unrar x -p<pwd> -y -inul <archive> <destdir>
  const args = ['x', '-y', '-inul'];
  if (password) args.push(`-p${password}`);
  else args.push('-p-'); // explicitly no password
  args.push(archivePath, destDir);
  return runCommand(key, 'unrar', args, onProgress, signal);
}

async function try7z(
  key: string,
  archivePath: string,
  destDir: string,
  password?: string,
  onProgress?: ProgressCallback,
  signal?: AbortSignal
): Promise<{ ok: boolean; output: string }> {
  const args = ['x', '-y', `-o${archivePath.includes(' ') ? `"${destDir}"` : destDir}`, archivePath, '-bsp1', '-bse1'];
  if (password) args.push(`-p${password}`);
  return runCommand(key, '7z', args, onProgress, signal);
}

export async function extractWithPasswords(
  key: string,
  archivePath: string,
  destDir: string,
  passwords: string[],
  onProgress?: ProgressCallback,
  signal?: AbortSignal
): Promise<void> {
  mkdirSync(destDir, { recursive: true });

  const throwIfCancelled = () => {
    if (signal?.aborted) throw new Error('Extracción cancelada por el usuario');
  };

  const useUnrar = !is7zNative(archivePath);
  const extractor = useUnrar ? 'unrar' : '7z';

  logger.info('extract', `Starting extraction with ${extractor}`, archivePath);

  // Try without password first
  const first = await (useUnrar
    ? tryUnrar(key, archivePath, destDir, undefined, onProgress, signal)
    : try7z(key, archivePath, destDir, undefined, onProgress, signal));
  throwIfCancelled();
  if (first.ok) {
    logger.info('extract', `Extracted successfully (no password)`, archivePath);
    return;
  }
  logger.debug('extract', `No-password attempt failed`, first.output.trim().slice(0, 300));

  // Try each password
  for (let i = 0; i < passwords.length; i++) {
    throwIfCancelled();
    onProgress?.(0);
    logger.debug('extract', `Trying password ${i + 1}/${passwords.length}`);
    const result = await (useUnrar
      ? tryUnrar(key, archivePath, destDir, passwords[i], onProgress, signal)
      : try7z(key, archivePath, destDir, passwords[i], onProgress, signal));
    if (result.ok) {
      logger.info('extract', `Extracted successfully with password ${i + 1}`, archivePath);
      return;
    }
    logger.debug('extract', `Password ${i + 1} failed`, result.output.trim().slice(0, 300));
  }
  throwIfCancelled();

  const msg = passwords.length > 0
    ? `Extraction failed: tried ${passwords.length} password(s) — all wrong or corrupt archive`
    : 'Extraction failed: archive requires a password — add one in Settings';

  logger.error('extract', msg, archivePath);
  throw new Error(msg);
}
