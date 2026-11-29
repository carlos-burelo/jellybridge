import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import { getDefaultTempDir, getSettingsPath, isAbsolutePath, isKind } from './paths';
import type { DestinationKind } from './paths';

/** A qué biblioteca de Jellyfin apunta el destino. */
export type { DestinationKind };

export interface Destination {
  id: string;
  name: string;
  path: string;
  kind: DestinationKind;
}

export interface Settings {
  passwords: string[];
  destinations: Destination[];
  tempDir: string;
}

const SETTINGS_PATH = getSettingsPath();

const DEFAULT_SETTINGS: Settings = {
  passwords: [],
  destinations: [],
  tempDir: getDefaultTempDir(),
};

/** Normaliza settings antiguos (sin `kind`) a `custom` sin romper nada. */
function migrate(raw: unknown): Settings {
  if (!raw || typeof raw !== 'object') return DEFAULT_SETTINGS;
  const r = raw as Partial<Settings>;
  return {
    passwords: Array.isArray(r.passwords) ? r.passwords.filter((p) => typeof p === 'string') : [],
    destinations: Array.isArray(r.destinations)
      ? r.destinations
          .filter((d) => d && typeof d === 'object' && typeof (d as Destination).path === 'string')
          .map((d) => {
            const dest = d as Partial<Destination>;
            return {
              id: typeof dest.id === 'string' ? dest.id : Math.random().toString(36).slice(2),
              name: typeof dest.name === 'string' && dest.name ? dest.name : 'Destino',
              path: String(dest.path),
              kind: isKind(dest.kind) ? dest.kind : 'custom',
            };
          })
      : [],
    tempDir: typeof r.tempDir === 'string' && r.tempDir ? r.tempDir : getDefaultTempDir(),
  };
}

export function loadSettings(): Settings {
  if (!existsSync(SETTINGS_PATH)) return DEFAULT_SETTINGS;
  try {
    return migrate(JSON.parse(readFileSync(SETTINGS_PATH, 'utf-8')));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: Settings): void {
  mkdirSync(dirname(SETTINGS_PATH), { recursive: true });
  writeFileSync(SETTINGS_PATH, JSON.stringify(migrate(settings), null, 2), 'utf-8');
}

/** Primer destino que coincide con el tipo detectado (para sugerir al descargar). */
export function suggestDestination(settings: Settings, kind: 'series' | 'movies'): Destination | null {
  return settings.destinations.find((d) => d.kind === kind) ?? null;
}

/**
 * Valida settings antes de guardar. Devuelve el error en lenguaje humano
 * o null si todo está bien. No normaliza: lo inválido se rechaza.
 */
export function validateSettings(s: unknown): string | null {
  if (!s || typeof s !== 'object') return 'Ajustes inválidos';
  const r = s as Partial<Settings>;
  if (!Array.isArray(r.passwords) || r.passwords.some((p) => typeof p !== 'string')) {
    return 'Las contraseñas deben ser una lista de textos';
  }
  if (typeof r.tempDir !== 'string' || !r.tempDir.trim()) {
    return 'El directorio temporal no puede estar vacío';
  }
  if (!Array.isArray(r.destinations)) return 'Los destinos deben ser una lista';
  const ids = new Set<string>();
  for (let i = 0; i < r.destinations.length; i++) {
    const d = r.destinations[i] as Partial<Destination>;
    const n = i + 1;
    if (!d || typeof d !== 'object') return `El destino #${n} no es válido`;
    if (typeof d.id !== 'string' || !d.id) return `El destino #${n} no tiene identificador`;
    if (ids.has(d.id)) return `Hay destinos duplicados (id repetido)`;
    ids.add(d.id);
    if (typeof d.name !== 'string' || !d.name.trim()) return `El destino #${n} necesita un nombre`;
    if (typeof d.path !== 'string' || !d.path.trim()) return `El destino "${d.name || '#' + n}" necesita una carpeta`;
    if (!isAbsolutePath(d.path)) return `La carpeta de "${d.name}" debe ser una ruta absoluta`;
    if (!isKind(d.kind)) return `El tipo de "${d.name}" no es válido (movies, series o custom)`;
  }
  return null;
}
