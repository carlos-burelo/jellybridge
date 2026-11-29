import { useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardIcon, FilmIcon, FolderIcon, SparklesIcon, TvIcon } from './icons';

type Provider = 'mediafire' | 'megaup';
type DestinationKind = 'movies' | 'series' | 'custom';

const PROVIDERS: { value: Provider; label: string; placeholder: string; hint: string }[] = [
  {
    value: 'mediafire',
    label: 'MediaFire',
    placeholder: 'https://www.mediafire.com/file/…',
    hint: 'Enlace de MediaFire — o el directo (download*.mediafire.com) si hay bloqueo',
  },
  {
    value: 'megaup',
    label: 'MegaUp',
    placeholder: 'https://megaup.net/…',
    hint: 'Enlace de MegaUp (beta)',
  },
];

interface Destination { id: string; name: string; path?: string; kind?: DestinationKind }
interface Props { destinations: Destination[] }

interface Inspection {
  filename: string;
  mediaKind: 'series' | 'movies' | 'unknown';
  suggestedDestinationId: string | null;
  suggestedDestinationName: string | null;
}

function KindIcon({ kind, className }: { kind: DestinationKind; className?: string }) {
  if (kind === 'movies') return <FilmIcon className={className ?? 'w-4 h-4'} />;
  if (kind === 'series') return <TvIcon className={className ?? 'w-4 h-4'} />;
  return <FolderIcon className={className ?? 'w-4 h-4'} />;
}

function isValidUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export default function DownloadForm({ destinations }: Props) {
  const [url, setUrl] = useState('');
  const [provider, setProvider] = useState<Provider>('mediafire');
  const [destId, setDestId] = useState(destinations[0]?.id ?? '');
  const [loading, setLoading] = useState(false);
  const [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const manualDest = useRef(false);
  const requestId = useRef(0);

  const activeProvider = PROVIDERS.find((p) => p.value === provider)!;
  const noDestinations = destinations.length === 0;

  const urlError = useMemo(() => {
    const v = url.trim();
    if (!v) return null;
    if (!isValidUrl(v)) return 'Pega una URL completa (https://…)';
    if (provider === 'mediafire' && !v.includes('mediafire.com')) return 'Ese enlace no parece de MediaFire';
    if (provider === 'megaup' && !v.includes('megaup.net')) return 'Ese enlace no parece de MegaUp';
    return null;
  }, [url, provider]);

  const canSubmit = !loading && !noDestinations && url.trim().length > 0 && !urlError && !!destId;

  // Al cambiar la URL se resetea la elección manual y la inspección anterior
  useEffect(() => {
    manualDest.current = false;
    setInspection(null);
  }, [url, provider]);

  // Inspecciona la URL (debounce) para sugerir el destino correcto
  useEffect(() => {
    const v = url.trim();
    if (!v || urlError || noDestinations) return;
    const id = ++requestId.current;
    setInspecting(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/inspect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: v, provider }),
        });
        if (id !== requestId.current) return;
        if (!res.ok) {
          setInspection(null);
          return;
        }
        const data: Inspection = await res.json();
        setInspection(data);
        // Preselección automática SOLO si el usuario no eligió manualmente
        if (data.suggestedDestinationId && !manualDest.current) {
          setDestId(data.suggestedDestinationId);
        }
      } catch {
        if (id === requestId.current) setInspection(null);
      } finally {
        if (id === requestId.current) setInspecting(false);
      }
    }, 700);
    return () => clearTimeout(timer);
  }, [url, provider, urlError, noDestinations]);

  const pickDestination = (id: string) => {
    manualDest.current = true;
    setDestId(id);
  };

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setUrl(text.trim());
    } catch {
      // Portapapeles bloqueado — el usuario pega manualmente
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setLoading(true);
    setFlash(null);
    try {
      const res = await fetch('/api/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim(), destinationId: destId, provider }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) throw new Error('Sesión expirada — recarga e inicia sesión de nuevo');
      if (!res.ok) throw new Error(data.error || 'No se pudo iniciar la descarga');
      setFlash({ ok: true, text: 'Descarga iniciada — la verás en Actividad' });
      setUrl('');
      setInspection(null);
    } catch (err: unknown) {
      setFlash({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setLoading(false);
    }
  };

  const chosen = destinations.find((d) => d.id === destId);

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      {/* Fuente */}
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-zinc-400 uppercase tracking-wider">Fuente</label>
        <div className="flex gap-2" role="tablist" aria-label="Proveedor">
          {PROVIDERS.map((p) => (
            <button
              key={p.value}
              type="button"
              role="tab"
              aria-selected={provider === p.value}
              onClick={() => setProvider(p.value)}
              className={`flex-1 text-sm px-3 py-2 rounded-xl border transition-all ${
                provider === p.value
                  ? 'bg-blue-600/20 border-blue-500/60 text-blue-200 font-medium'
                  : 'bg-zinc-900 border-zinc-800 hover:border-zinc-600 text-zinc-400'
              }`}
            >
              {p.label}
              {p.value === 'megaup' && (
                <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 align-middle">beta</span>
              )}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={activeProvider.placeholder}
            required
            aria-invalid={!!urlError}
            aria-describedby="url-hint"
            className={`flex-1 min-w-0 bg-zinc-900 border rounded-xl px-4 py-2.5 text-sm focus:outline-none transition-colors placeholder-zinc-600 ${
              urlError ? 'border-red-800 focus:border-red-500' : 'border-zinc-800 hover:border-zinc-700 focus:border-blue-500'
            }`}
          />
          <button
            type="button"
            onClick={pasteFromClipboard}
            title="Pegar del portapapeles"
            aria-label="Pegar del portapapeles"
            className="bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-600 rounded-xl px-3 text-zinc-400 hover:text-zinc-200 transition-colors shrink-0 flex items-center"
          >
            <ClipboardIcon className="w-4 h-4" />
          </button>
        </div>
        <p id="url-hint" className={`text-xs ${urlError ? 'text-red-400' : 'text-zinc-600'}`}>
          {urlError ?? (inspecting ? 'Analizando enlace…' : inspection ? `Archivo: ${inspection.filename}` : activeProvider.hint)}
        </p>
      </div>

      {/* Destino */}
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-zinc-400 uppercase tracking-wider">Destino</label>
        {noDestinations ? (
          <div className="flex items-center gap-2 bg-amber-950/30 border border-amber-900/50 rounded-xl px-4 py-3">
            <span className="text-amber-400 text-sm">Configura un destino en</span>
            <a href="/settings" className="text-amber-300 text-sm font-medium hover:text-amber-200 underline underline-offset-2">Ajustes</a>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2" role="radiogroup" aria-label="Biblioteca destino">
            {destinations.map((d) => {
              const kind: DestinationKind = d.kind ?? 'custom';
              const selected = destId === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => pickDestination(d.id)}
                  title={d.path || d.name}
                  className={`text-left px-4 py-2.5 rounded-xl border text-sm transition-all ${
                    selected
                      ? 'bg-blue-600/20 border-blue-500/60 text-blue-200 font-medium ring-1 ring-blue-500/30'
                      : 'bg-zinc-900 border-zinc-800 hover:border-zinc-600 text-zinc-300'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className={selected ? 'text-blue-300' : 'text-zinc-500'}>
                      <KindIcon kind={kind} />
                    </span>
                    <span className="block truncate">{d.name}</span>
                  </span>
                  {d.path && <span className="block text-[11px] font-mono text-zinc-500 truncate mt-0.5 pl-6">{d.path}</span>}
                </button>
              );
            })}
          </div>
        )}
        {/* Sugerencia inteligente */}
        {inspection && inspection.mediaKind !== 'unknown' && !noDestinations && (
          <div className="flex items-start gap-2 text-xs bg-violet-950/30 border border-violet-900/40 rounded-xl px-3 py-2">
            <span className="text-violet-300 mt-0.5 shrink-0"><SparklesIcon className="w-3.5 h-3.5" /></span>
            <p className="text-violet-200/90">
              Parece {inspection.mediaKind === 'series' ? 'una serie' : 'una película'}
              {inspection.suggestedDestinationName
                ? <> — elegimos <strong>{inspection.suggestedDestinationName}</strong>{chosen && chosen.id !== inspection.suggestedDestinationId ? `, pero dejamos tu elección (${chosen.name})` : ''}. Puedes cambiarlo.</>
                : <> — pero no tienes un destino de {inspection.mediaKind === 'series' ? 'Series' : 'Películas'}. <a href="/settings" className="underline underline-offset-2 font-medium">Créalo en Ajustes</a>.</>}
            </p>
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={!canSubmit}
        className="bg-blue-600 hover:bg-blue-500 active:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold rounded-xl px-5 py-2.5 text-sm transition-colors"
      >
        {loading ? (
          <span className="flex items-center justify-center gap-2">
            <Spinner /> Iniciando…
          </span>
        ) : 'Iniciar descarga'}
      </button>

      {flash && (
        <div
          role={flash.ok ? 'status' : 'alert'}
          className={`text-sm px-4 py-2.5 rounded-xl border ${flash.ok ? 'bg-green-950/30 border-green-900/50 text-green-400' : 'bg-red-950/30 border-red-900/50 text-red-400'}`}
        >
          {flash.text}
        </div>
      )}
    </form>
  );
}

function Spinner() {
  return (
    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
}
