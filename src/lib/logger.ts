import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { getDataDir, getLogsPath } from './paths';

export type LogLevel = 'info' | 'warn' | 'error' | 'debug';
export type LogCategory = 'system' | 'mediafire' | 'megaup' | 'download' | 'extract' | 'move' | 'sse' | 'auth';

export interface LogEntry {
  id: string;
  ts: number;
  level: LogLevel;
  category: LogCategory;
  message: string;
  detail?: string;
}

const LOG_PATH = getLogsPath();
const MAX_MEMORY = 500;
const MAX_FILE_BYTES = 5 * 1024 * 1024; // rota a logs.1.jsonl al superar 5 MB
const HYDRATE_LINES = 300;

const entries: LogEntry[] = [];
const listeners = new Set<(e: LogEntry) => void>();

let logFileReady = false;
let hydrated = false;

function ensureLogFile() {
  if (logFileReady) return;
  try {
    mkdirSync(getDataDir(), { recursive: true });
    // Rotación simple: si el log supera el tope, se archiva y se empieza de cero
    try {
      if (existsSync(LOG_PATH) && statSync(LOG_PATH).size > MAX_FILE_BYTES) {
        const rotated = LOG_PATH.replace(/\.jsonl$/, '.1.jsonl');
        try {
          if (existsSync(rotated)) unlinkSync(rotated);
        } catch { /* ignore */ }
        renameSync(LOG_PATH, rotated);
      }
    } catch { /* ignore */ }
    logFileReady = true;
  } catch { /* ignore */ }
}

/** Recupera las últimas líneas del archivo para no arrancar con el visor vacío. */
function hydrateFromFile(): void {
  if (hydrated) return;
  hydrated = true;
  try {
    if (!existsSync(LOG_PATH)) return;
    const content = readFileSync(LOG_PATH, 'utf-8');
    const lines = content.split('\n').filter((l) => l.trim());
    for (const line of lines.slice(-HYDRATE_LINES)) {
      try {
        const e = JSON.parse(line) as LogEntry;
        if (e && typeof e.id === 'string' && typeof e.ts === 'number') entries.push(e);
      } catch { /* línea corrupta — se ignora */ }
    }
    while (entries.length > MAX_MEMORY) entries.shift();
  } catch { /* ignore */ }
}

function shortId() {
  return Math.random().toString(36).slice(2, 10);
}

export function log(level: LogLevel, category: LogCategory, message: string, detail?: string) {
  const entry: LogEntry = { id: shortId(), ts: Date.now(), level, category, message, detail };

  entries.push(entry);
  if (entries.length > MAX_MEMORY) entries.shift();

  listeners.forEach((fn) => fn(entry));

  ensureLogFile();
  try {
    appendFileSync(LOG_PATH, JSON.stringify(entry) + '\n', 'utf-8');
  } catch { /* ignore */ }

  const prefix = `[${new Date(entry.ts).toISOString()}] [${level.toUpperCase()}] [${category}]`;
  if (level === 'error') console.error(prefix, message, detail ?? '');
  else console.log(prefix, message, detail ?? '');
}

export const logger = {
  info:  (cat: LogCategory, msg: string, detail?: string) => log('info',  cat, msg, detail),
  warn:  (cat: LogCategory, msg: string, detail?: string) => log('warn',  cat, msg, detail),
  error: (cat: LogCategory, msg: string, detail?: string) => log('error', cat, msg, detail),
  debug: (cat: LogCategory, msg: string, detail?: string) => log('debug', cat, msg, detail),
};

export function getEntries(limit = 200, level?: LogLevel, category?: LogCategory): LogEntry[] {
  hydrateFromFile();
  return entries
    .filter((e) => (!level || e.level === level) && (!category || e.category === category))
    .slice(-limit);
}

export function subscribeLogs(fn: (e: LogEntry) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
