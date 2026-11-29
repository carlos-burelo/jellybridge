import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DirectoryPicker from './DirectoryPicker';
import { CheckIcon, ClockIcon, FilmIcon, FolderIcon, KeyIcon, PlusIcon, SparklesIcon, TrashIcon, TvIcon } from './icons';

function uuid() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

type DestinationKind = 'movies' | 'series' | 'custom';
interface Destination { id: string; name: string; path: string; kind: DestinationKind }
interface Settings { passwords: string[]; destinations: Destination[]; tempDir: string }
interface PathSuggestion { path: string; label: string; kind: DestinationKind }

const KINDS: { value: DestinationKind; label: string; desc: string }[] = [
  { value: 'movies', label: 'Películas', desc: 'Biblioteca de películas' },
  { value: 'series', label: 'Series', desc: 'Biblioteca de series' },
  { value: 'custom', label: 'Otra', desc: 'Música, descargas…' },
];

const KIND_LABEL: Record<DestinationKind, string> = { movies: 'Películas', series: 'Series', custom: 'Otra' };

const KIND_ACCENT: Record<DestinationKind, { card: string; icon: string; tile: string }> = {
  movies: {
    card: 'border-sky-500/60 bg-sky-500/10 text-sky-100 ring-1 ring-sky-500/30 shadow-lg shadow-sky-950/40',
    icon: 'text-sky-400',
    tile: 'bg-sky-500/15 text-sky-300 border border-sky-500/25',
  },
  series: {
    card: 'border-violet-500/60 bg-violet-500/10 text-violet-100 ring-1 ring-violet-500/30 shadow-lg shadow-violet-950/40',
    icon: 'text-violet-400',
    tile: 'bg-violet-500/15 text-violet-300 border border-violet-500/25',
  },
  custom: {
    card: 'border-zinc-400/50 bg-zinc-400/10 text-zinc-100 ring-1 ring-zinc-400/20 shadow-lg shadow-black/30',
    icon: 'text-zinc-300',
    tile: 'bg-zinc-500/15 text-zinc-300 border border-zinc-500/25',
  },
};

function kindOf(d: { kind?: DestinationKind }): DestinationKind {
  return d.kind === 'movies' || d.kind === 'series' ? d.kind : 'custom';
}

function KindGlyph({ kind, className }: { kind: DestinationKind; className?: string }) {
  const cls = className ?? 'w-5 h-5';
  if (kind === 'movies') return <FilmIcon className={cls} />;
  if (kind === 'series') return <TvIcon className={cls} />;
  return <FolderIcon className={cls} />;
}

function SubLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-2">{children}</p>;
}

export default function SettingsForm({ initial }: { initial: Settings }) {
  const [settings, setSettings] = useState<Settings>(initial);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const [newPwd, setNewPwd] = useState('');
  const [newDestKind, setNewDestKind] = useState<DestinationKind>('movies');
  const [newDestName, setNewDestName] = useState('');
  const [newDestPath, setNewDestPath] = useState('');
  const [suggestions, setSuggestions] = useState<PathSuggestion[] | null>(null);
  const [platform, setPlatform] = useState<'windows' | 'linux'>('linux');

  // --- Autoguardado: cada cambio se persiste solo (debounce 800ms) ---
  const lastSavedJson = useRef(JSON.stringify(initial));
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const doSave = useCallback(async (payload: Settings) => {
    const json = JSON.stringify(payload);
    if (json === lastSavedJson.current) {
      setSaveState((s) => (s === 'saving' ? 'idle' : s));
      return;
    }
    setSaveState('saving');
    setSaveError(null);
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: json,
      });
      if (res.status === 401) throw new Error('Sesión expirada — inicia sesión de nuevo');
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'No se pudo guardar');
      }
      lastSavedJson.current = json;
      setSaveState('saved');
      setSavedAt(new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }));
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : String(err));
      setSaveState('error');
    }
  }, []);

  useEffect(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => doSave(settingsRef.current), 800);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [settings, doSave]);

  // Descarga el guardado pendiente al salir (best-effort)
  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      const json = JSON.stringify(settingsRef.current);
      if (json !== lastSavedJson.current) {
        try {
          navigator.sendBeacon('/api/settings', new Blob([json], { type: 'application/json' }));
        } catch { /* ignore */ }
      }
    };
  }, []);

  const checks = useMemo(() => ([
    { key: 'movies', label: 'Películas', done: settings.destinations.some((d) => kindOf(d) === 'movies') },
    { key: 'series', label: 'Series', done: settings.destinations.some((d) => kindOf(d) === 'series') },
    { key: 'temp', label: 'Temporal', done: settings.tempDir.trim().length > 0 },
    { key: 'passwords', label: 'Contraseñas', done: settings.passwords.length > 0, optional: true },
  ]), [settings]);
  const requiredDone = checks.filter((c) => !c.optional && c.done).length;
  const requiredTotal = checks.filter((c) => !c.optional).length;
  const ready = requiredDone === requiredTotal;

  useEffect(() => {
    let alive = true;
    fetch('/api/suggest-paths')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (alive && data) {
          if (Array.isArray(data.suggestions)) setSuggestions(data.suggestions);
          if (data.platform === 'windows' || data.platform === 'linux') setPlatform(data.platform);
        }
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const addPassword = () => {
    const v = newPwd.trim();
    if (!v || settings.passwords.includes(v)) return;
    setSettings((s) => ({ ...s, passwords: [...s.passwords, v] }));
    setNewPwd('');
  };

  const pickKind = (kind: DestinationKind) => {
    setNewDestKind(kind);
    const defaults = ['Películas', 'Series'];
    if (!newDestName.trim() || defaults.includes(newDestName.trim())) {
      setNewDestName(kind === 'movies' ? 'Películas' : kind === 'series' ? 'Series' : '');
    }
  };

  const applySuggestion = (s: PathSuggestion) => {
    setNewDestKind(s.kind);
    setNewDestPath(s.path);
    if (!newDestName.trim()) {
      setNewDestName(s.kind === 'movies' ? 'Películas' : s.kind === 'series' ? 'Series' : s.path.split(/[/\\]/).pop() || '');
    }
  };

  const isAbsoluteOk = (p: string) =>
    platform === 'windows' ? /^[a-zA-Z]:[\\/]/.test(p) || p.startsWith('\\\\') : p.startsWith('/');

  const destError =
    newDestName.trim() && newDestPath.trim() && !isAbsoluteOk(newDestPath.trim())
      ? platform === 'windows'
        ? 'La ruta debe ser absoluta (ej: C:\\Media\\Peliculas)'
        : 'La ruta debe ser absoluta (ej: /media/peliculas)'
      : null;

  const addDestination = () => {
    if (!newDestName.trim() || !newDestPath.trim() || destError) return;
    setSettings((s) => ({
      ...s,
      destinations: [...s.destinations, { id: uuid(), name: newDestName.trim(), path: newDestPath.trim(), kind: newDestKind }],
    }));
    setNewDestName('');
    setNewDestPath('');
  };

  return (
    <div className="rounded-3xl border border-zinc-800 bg-zinc-900/50 overflow-hidden shadow-2xl shadow-black/40">
      {/* Cabecera del panel */}
      <div className="px-5 sm:px-6 py-4 border-b border-zinc-800 flex flex-col xl:flex-row xl:items-center gap-3">
        <div className="flex-1 min-w-0">
          <h2 className="text-base font-semibold text-zinc-100">
            {ready ? 'Todo listo para descargar' : 'Te falta poco para empezar'}
          </h2>
          <p className="text-[13px] text-zinc-500 mt-0.5">
            {ready
              ? 'Tus bibliotecas están configuradas. Los cambios se guardan solos.'
              : 'Completa tus bibliotecas. Los cambios se guardan solos.'}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0 flex-wrap">
          <div className="flex items-center gap-1.5" aria-label="Progreso de configuración">
            {checks.map((c) => (
              <span
                key={c.key}
                title={`${c.label}${c.optional ? ' (opcional)' : ''}: ${c.done ? 'listo' : 'pendiente'}`}
                className={`flex items-center gap-1.5 text-[11px] font-medium rounded-full border px-2.5 py-1 transition-colors ${
                  c.done
                    ? 'bg-green-500/10 border-green-500/30 text-green-300'
                    : 'bg-zinc-800/60 border-zinc-700/60 text-zinc-500'
                }`}
              >
                {c.done ? <CheckIcon className="w-3 h-3" /> : <span className="w-3 h-3 rounded-full border border-current opacity-60" />}
                {c.label}
                {c.optional && <span className="opacity-60 font-normal">opc.</span>}
              </span>
            ))}
          </div>
          {/* Estado de autoguardado */}
          <span
            role="status"
            title={saveError ?? (savedAt ? `Guardado a las ${savedAt}` : 'Sin cambios pendientes')}
            className={`flex items-center gap-1.5 text-[11px] font-medium rounded-full border px-2.5 py-1 transition-colors ${
              saveState === 'error'
                ? 'bg-red-500/10 border-red-500/30 text-red-300'
                : saveState === 'saving'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                  : 'bg-zinc-800/60 border-zinc-700/60 text-zinc-500'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${saveState === 'error' ? 'bg-red-400' : saveState === 'saving' ? 'bg-amber-400 animate-pulse' : 'bg-green-400'}`} />
            {saveState === 'saving' ? 'Guardando…' : saveState === 'error' ? 'Error al guardar' : savedAt ? `Guardado ${savedAt}` : 'Guardado'}
          </span>
          {saveState === 'error' && (
            <button
              onClick={() => doSave(settingsRef.current)}
              className="text-[11px] font-semibold text-red-300 hover:text-red-200 underline underline-offset-2 transition-colors"
            >
              Reintentar
            </button>
          )}
        </div>
      </div>
      {saveState === 'error' && saveError && (
        <p className="px-5 sm:px-8 py-2 text-xs text-red-300 bg-red-950/40 border-b border-red-900/40" role="alert">
          {saveError}
        </p>
      )}

      <ol className="flex flex-col">
        {/* Paso 1: bibliotecas */}
        <li className="flex gap-4 px-5 sm:px-6 py-5">
          <div className="flex flex-col items-center shrink-0 pt-0.5" aria-hidden="true">
            <span className={`w-7 h-7 rounded-full text-[13px] font-bold flex items-center justify-center border transition-colors ${
              settings.destinations.length > 0
                ? 'bg-green-500/15 border-green-500/40 text-green-300'
                : 'bg-blue-500/15 border-blue-500/40 text-blue-300'
            }`}>
              {settings.destinations.length > 0 ? <CheckIcon className="w-4 h-4" /> : '1'}
            </span>
            <span className="w-px flex-1 bg-zinc-800 min-h-6" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-zinc-100">Tus bibliotecas de Jellyfin</h3>
            <p className="text-[13px] text-zinc-500 mt-0.5">Una para películas y otra para series. La app detecta el tipo y elige sola.</p>

            {settings.destinations.length > 0 && (
              <ul className="grid gap-2 xl:grid-cols-2 mt-4">
                {settings.destinations.map((d) => {
                  const kind = kindOf(d);
                  return (
                    <li key={d.id} className="flex items-center gap-3 bg-zinc-950/60 border border-zinc-800 hover:border-zinc-700 rounded-xl px-4 py-2 transition-colors group">
                      <span className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${KIND_ACCENT[kind].tile}`}>
                        <KindGlyph kind={kind} className="w-4 h-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-zinc-100 flex items-center gap-2 flex-wrap">
                          {d.name}
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded border border-zinc-700/80 text-zinc-500">{KIND_LABEL[kind]}</span>
                        </p>
                        <p className="text-xs text-zinc-500 font-mono truncate mt-0.5" title={d.path}>{d.path}</p>
                      </div>
                      <button
                        onClick={() => setSettings((s) => ({ ...s, destinations: s.destinations.filter((x) => x.id !== d.id) }))}
                        aria-label={`Eliminar destino ${d.name}`}
                        title="Eliminar (se guarda solo)"
                        className="text-zinc-600 hover:text-red-400 hover:bg-red-500/10 rounded-lg p-1.5 transition-all shrink-0 sm:opacity-0 sm:group-hover:opacity-100"
                      >
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="mt-4 pt-4 border-t border-zinc-800/70">
              <SubLabel>Tipo de biblioteca</SubLabel>
              <div className="grid grid-cols-3 gap-2 max-w-2xl" role="radiogroup" aria-label="Tipo de biblioteca">
                {KINDS.map((k) => {
                  const selected = newDestKind === k.value;
                  return (
                    <button
                      key={k.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => pickKind(k.value)}
                      title={k.desc}
                      className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-[13px] transition-all ${
                        selected
                          ? KIND_ACCENT[k.value].card
                          : 'bg-transparent border-zinc-800 hover:border-zinc-600 text-zinc-500 hover:text-zinc-300'
                      }`}
                    >
                      <span className={selected ? KIND_ACCENT[k.value].icon : ''}>
                        <KindGlyph kind={k.value} className="w-5 h-5" />
                      </span>
                      <span className={`text-left ${selected ? 'font-semibold' : ''}`}>
                        {k.label}
                        <span className="block text-[11px] font-normal opacity-70">{k.desc}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {suggestions && suggestions.length > 0 && (
              <div className="mt-4">
                <SubLabel>
                  <span className="inline-flex items-center gap-1.5 normal-case tracking-normal">
                    <SparklesIcon className="w-3.5 h-3.5 text-violet-300" /> Encontramos esto en tu servidor
                  </span>
                </SubLabel>
                <div className="border-y border-zinc-800/70 divide-y divide-zinc-800/70">
                  {suggestions.slice(0, 4).map((s) => (
                    <button
                      key={s.path}
                      type="button"
                      onClick={() => applySuggestion(s)}
                      title={s.path}
                      className="w-full flex items-center gap-3 py-2 transition-colors text-left group"
                    >
                      <FolderIcon className="w-4 h-4 text-violet-300/70 shrink-0" />
                      <span className="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-2">
                        <span className="text-[13px] font-medium text-zinc-300">{s.label}</span>
                        <span className="text-[11px] font-mono text-zinc-600 truncate">{s.path}</span>
                      </span>
                      <span className="text-xs font-semibold text-violet-300 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                        Usar →
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4">
              <SubLabel>Nombre y carpeta</SubLabel>
              <div className="grid gap-2 lg:grid-cols-[200px_minmax(0,1fr)_auto] items-start">
                <input
                  type="text"
                  value={newDestName}
                  onChange={(e) => setNewDestName(e.target.value)}
                  placeholder={newDestKind === 'movies' ? 'Películas' : newDestKind === 'series' ? 'Series' : 'Nombre (ej: Música)'}
                  aria-label="Nombre de la biblioteca"
                  className="bg-transparent border border-zinc-800 hover:border-zinc-600 focus:border-blue-500/60 focus:ring-2 focus:ring-blue-500/15 rounded-xl px-4 py-2 text-sm focus:outline-none transition-all placeholder-zinc-600"
                />
                <DirectoryPicker value={newDestPath} onChange={setNewDestPath} platformHint={platform} />
                <button
                  onClick={addDestination}
                  disabled={!newDestName.trim() || !newDestPath.trim() || !!destError}
                  className="bg-blue-600 hover:bg-blue-500 active:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold px-4 py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-blue-950/40 whitespace-nowrap"
                >
                  <PlusIcon className="w-4 h-4" /> Agregar
                </button>
              </div>
              {destError && <p className="text-xs text-red-400 mt-2" role="alert">{destError}</p>}
            </div>
          </div>
        </li>

        {/* Paso 2: contraseñas */}
        <li className="flex gap-4 px-5 sm:px-6 py-5 border-t border-zinc-800">
          <div className="flex flex-col items-center shrink-0 pt-0.5" aria-hidden="true">
            <span className="w-7 h-7 rounded-full text-[13px] font-bold flex items-center justify-center border bg-zinc-800/60 border-zinc-700/60 text-zinc-400">
              2
            </span>
            <span className="w-px flex-1 bg-zinc-800 min-h-6" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2 flex-wrap">
              Contraseñas de extracción
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded border border-zinc-700/80 text-zinc-500">opcional</span>
            </h3>
            <p className="text-[13px] text-zinc-500 mt-0.5">Solo si tus archivos vienen protegidos. Se prueban en orden.</p>
            <div className="grid gap-2 xl:grid-cols-2 mt-4">
              <div>
                {settings.passwords.length > 0 ? (
                  <ul className="flex flex-col gap-2">
                    {settings.passwords.map((p, i) => (
                      <li key={`${i}-${p}`} className="flex items-center justify-between bg-zinc-950/60 border border-zinc-800 rounded-xl px-4 py-2 gap-3 group hover:border-zinc-700 transition-colors">
                        <span className="text-sm font-mono text-amber-200/90 truncate">
                          {'•'.repeat(Math.min(p.length, 20))}{' '}
                          <span className="text-zinc-600 text-xs">({p.length} caracteres)</span>
                        </span>
                        <button
                          onClick={() => setSettings((s) => ({ ...s, passwords: s.passwords.filter((_, j) => j !== i) }))}
                          aria-label={`Eliminar contraseña ${i + 1}`}
                          title="Eliminar (se guarda solo)"
                          className="text-zinc-600 hover:text-red-400 hover:bg-red-500/10 rounded-lg p-1.5 transition-all shrink-0 sm:opacity-0 sm:group-hover:opacity-100"
                        >
                          <TrashIcon className="w-4 h-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-zinc-600 border border-dashed border-zinc-800 rounded-xl px-4 py-3 text-center">
                    Sin contraseñas — los archivos libres se extraen igual
                  </p>
                )}
              </div>
              <div className="flex gap-2 items-start">
                <input
                  type="text"
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addPassword()}
                  placeholder="Nueva contraseña…"
                  autoComplete="off"
                  className="flex-1 min-w-0 bg-transparent border border-zinc-800 hover:border-zinc-600 focus:border-amber-500/60 focus:ring-2 focus:ring-amber-500/15 rounded-xl px-4 py-2 text-sm focus:outline-none transition-all placeholder-zinc-600"
                />
                <button
                  onClick={addPassword}
                  disabled={!newPwd.trim()}
                  className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed text-sm font-medium px-4 py-2 rounded-xl transition-colors text-zinc-200 shrink-0 flex items-center gap-1.5"
                >
                  <PlusIcon className="w-4 h-4" /> Agregar
                </button>
              </div>
            </div>
          </div>
        </li>

        {/* Paso 3: temporal */}
        <li className="flex gap-4 px-5 sm:px-6 py-5 border-t border-zinc-800">
          <div className="flex flex-col items-center shrink-0 pt-0.5" aria-hidden="true">
            <span className={`w-7 h-7 rounded-full text-[13px] font-bold flex items-center justify-center border transition-colors ${
              settings.tempDir.trim()
                ? 'bg-green-500/15 border-green-500/40 text-green-300'
                : 'bg-blue-500/15 border-blue-500/40 text-blue-300'
            }`}>
              {settings.tempDir.trim() ? <CheckIcon className="w-4 h-4" /> : '3'}
            </span>
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-zinc-100">Carpeta de trabajo temporal</h3>
            <p className="text-[13px] text-zinc-500 mt-0.5">Zona de paso antes de mover a su biblioteca.</p>
            <input
              type="text"
              value={settings.tempDir}
              onChange={(e) => setSettings((s) => ({ ...s, tempDir: e.target.value }))}
              placeholder={platform === 'windows' ? 'C:\\JellyBridge\\tmp' : '/tmp/jellybridge'}
              spellCheck={false}
              className="w-full xl:max-w-xl mt-4 bg-transparent border border-zinc-800 hover:border-zinc-600 focus:border-sky-500/60 focus:ring-2 focus:ring-sky-500/15 rounded-xl px-4 py-2 text-sm font-mono focus:outline-none transition-all placeholder-zinc-600"
            />
          </div>
        </li>
      </ol>
    </div>
  );
}
