import { useState, useEffect, useCallback, useRef } from 'react';

interface Entry { name: string; path: string }
interface Root { name: string; path: string }
interface BrowseResult {
  path: string | null;
  parent: string | null;
  entries: Entry[];
  roots: Root[];
  platform: 'windows' | 'linux';
}

interface Props {
  value: string;
  onChange: (path: string) => void;
  /** Plataforma del servidor (para etiquetas correctas antes del primer fetch). */
  platformHint?: 'windows' | 'linux';
}

const FETCH_TIMEOUT_MS = 12_000;

export default function DirectoryPicker({ value, onChange, platformHint }: Props) {
  const [open, setOpen] = useState(false);
  const [currentPath, setCurrentPath] = useState<string | null>(null);
  const [parent, setParent] = useState<string | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [roots, setRoots] = useState<Root[]>([]);
  const [platform, setPlatform] = useState<'windows' | 'linux'>(platformHint ?? 'linux');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastPath = useRef<string | null>(null);

  const browse = useCallback(async (path: string | null) => {
    lastPath.current = path;
    setLoading(true);
    setError(null);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
      const qs = path ? `?path=${encodeURIComponent(path)}` : '';
      const res = await fetch(`/api/browse${qs}`, { signal: ctrl.signal });
      const data: BrowseResult & { error?: string } = await res.json();
      if (!res.ok || data.error) throw new Error(data.error ?? 'Error');
      setCurrentPath(data.path);
      setParent(data.parent);
      setEntries(data.entries);
      setRoots(data.roots);
      setPlatform(data.platform);
    } catch (e: unknown) {
      const isTimeout = e instanceof DOMException && e.name === 'AbortError';
      setError(isTimeout ? 'El servidor tarda demasiado (¿unidad de red colgada?). Reintenta.' : e instanceof Error ? e.message : String(e));
    } finally {
      clearTimeout(timer);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) browse(value && value.trim() !== '' ? value : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (platformHint) setPlatform(platformHint);
  }, [platformHint]);

  const select = () => {
    if (currentPath) {
      onChange(currentPath);
      setOpen(false);
    }
  };

  const isRootsView = currentPath === null;

  return (
    <div className="relative">
      {/* Trigger */}
      <div className="flex gap-2">
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={platform === 'windows' ? 'C:\\Media\\Peliculas' : '/media/peliculas'}
          className="flex-1 min-w-0 bg-zinc-900 border border-zinc-800 hover:border-zinc-700 focus:border-blue-500 rounded-xl px-3.5 py-2 text-sm font-mono focus:outline-none transition-colors placeholder-zinc-600"
        />
        <button
          type="button"
          onClick={() => setOpen(true)}
          title="Explorar directorios"
          aria-label="Explorar directorios"
          className="bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-xl px-3 py-2 text-zinc-300 transition-colors shrink-0"
        >
          <FolderIcon />
        </button>
      </div>

      {/* Modal */}
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-black/60" />
          <div
            className="relative bg-zinc-900 border border-zinc-700 rounded-2xl w-full max-w-md shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Explorar directorios"
          >
            {/* Header */}
            <div className="flex items-center gap-3 px-4 py-3 border-b border-zinc-800">
              <button
                onClick={() => browse(parent)}
                disabled={isRootsView || loading}
                title="Subir un nivel"
                aria-label="Subir un nivel"
                className="text-zinc-400 hover:text-white disabled:opacity-30 transition-colors"
              >
                <ChevronLeft />
              </button>
              <p className="text-xs font-mono text-zinc-300 truncate flex-1">
                {isRootsView ? (platform === 'windows' ? 'Este equipo' : 'Raíces') : currentPath}
              </p>
              <button onClick={() => setOpen(false)} aria-label="Cerrar" className="text-zinc-500 hover:text-white transition-colors">
                <CloseIcon />
              </button>
            </div>

            {/* Entries */}
            <div className="overflow-y-auto max-h-72 py-1">
              {loading && (
                <div className="flex justify-center py-8">
                  <svg className="animate-spin h-5 w-5 text-zinc-500" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                </div>
              )}
              {!loading && error && (
                <div className="flex flex-col gap-2 px-4 py-4">
                  <p className="text-xs text-red-400">{error}</p>
                  <button
                    onClick={() => browse(lastPath.current)}
                    className="text-xs font-medium bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-lg px-3 py-1.5 text-zinc-200 transition-colors self-start"
                  >
                    Reintentar
                  </button>
                </div>
              )}
              {!loading && !error && isRootsView && roots.map((r) => (
                <button
                  key={r.path}
                  onClick={() => browse(r.path)}
                  className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-zinc-800 transition-colors text-left group"
                >
                  <DriveIcon className="text-zinc-500 group-hover:text-blue-400 shrink-0 transition-colors" />
                  <span className="text-sm text-zinc-200 truncate">{r.name}</span>
                  <span className="text-[11px] font-mono text-zinc-600 truncate ml-auto">{r.path}</span>
                  <ChevronRight className="text-zinc-600 shrink-0" />
                </button>
              ))}
              {!loading && !error && !isRootsView && entries.length === 0 && (
                <p className="text-xs text-zinc-500 px-4 py-4">Sin subcarpetas.</p>
              )}
              {!loading && !error && !isRootsView && entries.map((e) => (
                <button
                  key={e.path}
                  onClick={() => browse(e.path)}
                  className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-zinc-800 transition-colors text-left group"
                >
                  <FolderIcon className="text-zinc-500 group-hover:text-blue-400 shrink-0 transition-colors" />
                  <span className="text-sm text-zinc-200 truncate">{e.name}</span>
                  <ChevronRight className="ml-auto text-zinc-600 shrink-0" />
                </button>
              ))}
            </div>

            {/* Footer */}
            <div className="border-t border-zinc-800 px-4 py-3 flex items-center justify-between gap-3">
              <button
                onClick={() => browse(null)}
                className="text-[11px] text-zinc-500 hover:text-zinc-300 transition-colors shrink-0"
              >
                {platform === 'windows' ? 'Ver unidades' : 'Ver raíz'}
              </button>
              <p className="text-xs text-zinc-500 truncate font-mono flex-1">{currentPath ?? '—'}</p>
              <button
                onClick={select}
                disabled={isRootsView}
                className="bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold px-4 py-1.5 rounded-lg transition-colors shrink-0"
              >
                Seleccionar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FolderIcon({ className = '' }: { className?: string }) {
  return (
    <svg className={`w-4 h-4 ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 014.5 9.75h15A2.25 2.25 0 0121.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 00-1.061-.44H4.5A2.25 2.25 0 002.25 6v12a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9a2.25 2.25 0 00-2.25-2.25h-5.379a1.5 1.5 0 01-1.06-.44z" />
    </svg>
  );
}

function DriveIcon({ className = '' }: { className?: string }) {
  return (
    <svg className={`w-4 h-4 ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M7 14h.01M11 14h6" />
    </svg>
  );
}

function ChevronLeft({ className = '' }: { className?: string }) {
  return (
    <svg className={`w-4 h-4 ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
    </svg>
  );
}

function ChevronRight({ className = '' }: { className?: string }) {
  return (
    <svg className={`w-4 h-4 ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
    </svg>
  );
}
