import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircleIcon, InboxIcon, TrashIcon, XIcon } from './icons';

type ContentType = 'archive' | 'video' | 'unknown';

interface Download {
  id: string;
  provider: string;
  url: string;
  filename: string;
  contentType: ContentType;
  destinationName: string;
  status: 'pending' | 'downloading' | 'extracting' | 'moving' | 'done' | 'error';
  progress: number;
  totalBytes: number;
  downloadedBytes: number;
  error?: string;
  tempFilePath?: string;
  retryCount: number;
  createdAt: number;
}

type Filter = 'all' | 'active' | 'done' | 'error';

const STATUS_META: Record<Download['status'], { label: string; dot: string; bar: string; text: string }> = {
  pending:     { label: 'Pendiente',   dot: 'bg-zinc-500',                    bar: 'bg-zinc-600',  text: 'text-zinc-400' },
  downloading: { label: 'Descargando', dot: 'bg-blue-400 animate-pulse',      bar: 'bg-blue-500',  text: 'text-blue-400' },
  extracting:  { label: 'Extrayendo',  dot: 'bg-amber-400 animate-pulse',     bar: 'bg-amber-500', text: 'text-amber-400' },
  moving:      { label: 'Moviendo',    dot: 'bg-purple-400 animate-pulse',    bar: 'bg-purple-500',text: 'text-purple-400' },
  done:        { label: 'Completado',  dot: 'bg-green-400',                   bar: 'bg-green-500', text: 'text-green-400' },
  error:       { label: 'Error',       dot: 'bg-red-500',                     bar: 'bg-red-500',   text: 'text-red-400' },
};

const CONTENT_BADGE: Record<ContentType, { label: string; cls: string }> = {
  archive: { label: 'Archivo',  cls: 'text-amber-400 bg-amber-950/40 border-amber-900/40' },
  video:   { label: 'Video',    cls: 'text-purple-400 bg-purple-950/40 border-purple-900/40' },
  unknown: { label: 'Archivo',  cls: 'text-zinc-400 bg-zinc-800/40 border-zinc-700/40' },
};

const PROVIDER_LABEL: Record<string, string> = { mediafire: 'MediaFire', megaup: 'MegaUp' };

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** i).toFixed(1)} ${units[i]}`;
}

function formatSpeed(bps: number): string {
  if (!bps || bps <= 0) return '';
  return `${formatBytes(bps)}/s`;
}

function formatEta(sec: number | null): string {
  if (sec == null || !Number.isFinite(sec) || sec < 0) return '';
  const s = Math.round(sec);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}:${String(s % 60).padStart(2, '0')}`;
  const h = Math.floor(m / 60);
  return `${h}:${String(m % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

interface SpeedInfo { speed: number; eta: number | null }

function safeName(d: Download): string {
  if (d.filename) return d.filename;
  try {
    return new URL(d.url).hostname;
  } catch {
    return d.url;
  }
}

const ACTIVE_STATUSES: Download['status'][] = ['pending', 'downloading', 'extracting', 'moving'];

function DownloadCard({ d, retrying, cancelling, speed, onRetry, onCancel, onDelete }: {
  d: Download;
  retrying: boolean;
  cancelling: boolean;
  speed: SpeedInfo | undefined;
  onRetry: (id: string) => void;
  onCancel: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const meta = STATUS_META[d.status];
  const isIndeterminate = d.status === 'moving';
  const barWidth = isIndeterminate ? 100 : Math.min(100, Math.max(0, d.progress));
  const name = safeName(d);
  const badge = d.contentType ? CONTENT_BADGE[d.contentType] : null;
  const speedStr = d.status === 'downloading' && speed && speed.speed > 0 ? formatSpeed(speed.speed) : '';
  const etaStr = d.status === 'downloading' && speed?.eta != null ? formatEta(speed.eta) : '';

  const statusNote =
    d.status === 'downloading' && d.totalBytes > 0
      ? `${speedStr ? `${speedStr} · ` : ''}${formatBytes(d.downloadedBytes)} / ${formatBytes(d.totalBytes)}`
      : d.status === 'downloading'
        ? `${speedStr ? `${speedStr} · ` : ''}${formatBytes(d.downloadedBytes)} descargados…`
        : d.status === 'extracting' ? `Extrayendo ${d.progress}%`
        : d.status === 'moving' ? 'Moviendo a destino…'
        : d.status === 'done' ? 'Listo en tu carpeta destino'
        : '';

  const rightNote =
    (d.status === 'downloading' || d.status === 'extracting')
      ? `${d.progress}%${etaStr ? ` · ETA ${etaStr}` : ''}`
      : '';

  return (
    <article className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex flex-col gap-3 hover:border-zinc-700 transition-colors">
      <div className="flex items-start gap-3">
        <div className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${meta.dot}`} aria-hidden="true" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-zinc-100 truncate" title={name}>{name}</p>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <span className="text-xs text-zinc-500">→ {d.destinationName}</span>
            <span className="text-[10px] text-zinc-600">· {PROVIDER_LABEL[d.provider] ?? d.provider}</span>
            {badge && d.contentType !== 'unknown' && (
              <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${badge.cls}`}>
                {badge.label}
              </span>
            )}
          </div>
        </div>
        <span className={`text-xs font-medium shrink-0 ${meta.text}`}>{meta.label}</span>
      </div>

      {['downloading', 'extracting', 'moving', 'done'].includes(d.status) && (
        <div className="space-y-1.5" role="progressbar" aria-valuenow={barWidth} aria-valuemin={0} aria-valuemax={100} aria-label={`Progreso de ${name}`}>
          <div className="w-full bg-zinc-800 rounded-full h-1.5">
            <div
              className={`h-1.5 rounded-full transition-all duration-500 ${meta.bar} ${isIndeterminate ? 'animate-pulse' : ''}`}
              style={{ width: `${barWidth}%` }}
            />
          </div>
          <div className="flex justify-between text-xs text-zinc-500">
            <span className="truncate">{statusNote}</span>
            {rightNote && <span className="shrink-0 ml-2 tabular-nums">{rightNote}</span>}
          </div>
        </div>
      )}

      {d.status === 'error' && (
        <div className="flex flex-col gap-2">
          {d.error && (
            <p className="text-xs text-red-400 bg-red-950/30 border border-red-900/40 rounded-xl px-3 py-2" role="alert">
              {d.error}
            </p>
          )}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => onRetry(d.id)}
              disabled={retrying}
              className="text-xs font-medium bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 border border-zinc-700 rounded-lg px-3 py-1.5 text-zinc-200 transition-colors"
            >
              {retrying ? 'Reintentando…' : d.tempFilePath ? 'Reintentar extracción' : 'Reintentar descarga'}
            </button>
            {d.tempFilePath && (
              <span className="text-[10px] text-green-500">Archivo conservado — no re-descarga</span>
            )}
            {d.retryCount > 0 && (
              <span className="text-[10px] text-zinc-600">Intento #{d.retryCount + 1}</span>
            )}
            <button
              onClick={() => onDelete(d.id)}
              title="Eliminar del historial"
              aria-label={`Eliminar ${safeName(d)} del historial`}
              className="ml-auto text-zinc-600 hover:text-red-400 hover:bg-red-500/10 rounded-lg p-1.5 transition-all"
            >
              <TrashIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {d.status === 'done' && (
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-zinc-600">Completada — ya está en tu biblioteca</span>
          <button
            onClick={() => onDelete(d.id)}
            title="Eliminar del historial"
            aria-label={`Eliminar ${safeName(d)} del historial`}
            className="ml-auto text-zinc-600 hover:text-red-400 hover:bg-red-500/10 rounded-lg p-1.5 transition-all"
          >
            <TrashIcon className="w-4 h-4" />
          </button>
        </div>
      )}

      {ACTIVE_STATUSES.includes(d.status) && d.status !== 'pending' && (
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-zinc-600">En curso…</span>
          <button
            onClick={() => onCancel(d.id)}
            disabled={cancelling}
            className="ml-auto text-xs font-medium text-zinc-500 hover:text-red-300 hover:bg-red-500/10 disabled:opacity-50 border border-transparent hover:border-red-900/50 rounded-lg px-3 py-1.5 transition-all flex items-center gap-1.5"
          >
            <XIcon className="w-3.5 h-3.5" /> {cancelling ? 'Cancelando…' : 'Cancelar'}
          </button>
        </div>
      )}
    </article>
  );
}

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'active', label: 'Activas' },
  { value: 'done', label: 'Completadas' },
  { value: 'error', label: 'Con error' },
];

export default function DownloadList({ initial }: { initial: Download[] }) {
  const [downloads, setDownloads] = useState<Map<string, Download>>(
    new Map(initial.map((d) => [d.id, d]))
  );
  const [connected, setConnected] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [retrying, setRetrying] = useState<Set<string>>(new Set());
  const [cancelling, setCancelling] = useState<Set<string>>(new Set());
  const [clearing, setClearing] = useState(false);
  const [authError, setAuthError] = useState(false);
  const [speeds, setSpeeds] = useState<Map<string, SpeedInfo>>(new Map());
  const prevSamples = useRef(new Map<string, { bytes: number; t: number; s: number }>());

  const dropSpeed = (id: string) => {
    prevSamples.current.delete(id);
    setSpeeds((p) => {
      if (!p.has(id)) return p;
      const n = new Map(p);
      n.delete(id);
      return n;
    });
  };

  const handleRetry = async (id: string) => {
    setRetrying((p) => new Set(p).add(id));
    try {
      const res = await fetch(`/api/retry/${id}`, { method: 'POST' });
      if (res.status === 401) setAuthError(true);
    } finally {
      setTimeout(() => setRetrying((p) => {
        const n = new Set(p);
        n.delete(id);
        return n;
      }), 1500);
    }
  };

  const handleCancel = async (id: string) => {
    setCancelling((p) => new Set(p).add(id));
    try {
      const res = await fetch(`/api/cancel/${id}`, { method: 'POST' });
      if (res.status === 401) setAuthError(true);
    } finally {
      setTimeout(() => setCancelling((p) => {
        const n = new Set(p);
        n.delete(id);
        return n;
      }), 2000);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/downloads/${id}`, { method: 'DELETE' });
      if (res.status === 401) {
        setAuthError(true);
        return;
      }
      if (res.ok) {
        dropSpeed(id);
        setDownloads((prev) => {
          const next = new Map(prev);
          next.delete(id);
          return next;
        });
      }
    } catch { /* ignore */ }
  };

  const clearFinished = async () => {
    setClearing(true);
    try {
      const res = await fetch('/api/downloads?finished=1', { method: 'DELETE' });
      if (res.status === 401) {
        setAuthError(true);
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (data.removed) {
        setSpeeds(new Map());
        prevSamples.current.clear();
        setDownloads((prev) => {
          const next = new Map(prev);
          for (const [id, d] of next) {
            if (d.status === 'done' || d.status === 'error') next.delete(id);
          }
          return next;
        });
      }
    } finally {
      setClearing(false);
    }
  };

  useEffect(() => {
    let es: EventSource | undefined;
    let retryTimeout: ReturnType<typeof setTimeout>;

    const connect = () => {
      es = new EventSource('/api/events');
      es.onopen = () => {
        setConnected(true);
        setAuthError(false);
      };
      es.onmessage = (e) => {
        const d: Download = JSON.parse(e.data);
        // Velocidad suavizada (media móvil) + ETA desde los deltas de progreso
        if (d.status === 'downloading' && d.totalBytes > 0) {
          const now = Date.now();
          const prev = prevSamples.current.get(d.id);
          if (prev && now > prev.t && d.downloadedBytes >= prev.bytes) {
            const dt = (now - prev.t) / 1000;
            let inst = dt > 0 ? (d.downloadedBytes - prev.bytes) / dt : 0;
            if (inst < 0) inst = 0;
            const s = prev.s > 0 && dt < 5 ? prev.s * 0.7 + inst * 0.3 : inst;
            prevSamples.current.set(d.id, { bytes: d.downloadedBytes, t: now, s });
            const eta = s > 0 ? (d.totalBytes - d.downloadedBytes) / s : null;
            setSpeeds((p) => new Map(p).set(d.id, { speed: s, eta }));
          } else if (!prev) {
            prevSamples.current.set(d.id, { bytes: d.downloadedBytes, t: now, s: 0 });
          }
        } else {
          dropSpeed(d.id);
        }
        setDownloads((prev) => new Map(prev).set(d.id, d));
      };
      es.onerror = () => {
        setConnected(false);
        es?.close();
        retryTimeout = setTimeout(connect, 3000);
      };
    };

    connect();
    return () => {
      clearTimeout(retryTimeout);
      es?.close();
    };
  }, []);

  const counts = useMemo(() => {
    const list = [...downloads.values()];
    return {
      total: list.length,
      active: list.filter((d) => ['pending', 'downloading', 'extracting', 'moving'].includes(d.status)).length,
      done: list.filter((d) => d.status === 'done').length,
      error: list.filter((d) => d.status === 'error').length,
    };
  }, [downloads]);

  const list = useMemo(() => {
    const all = [...downloads.values()].sort((a, b) => b.createdAt - a.createdAt);
    if (filter === 'active') return all.filter((d) => ['pending', 'downloading', 'extracting', 'moving'].includes(d.status));
    if (filter === 'done') return all.filter((d) => d.status === 'done');
    if (filter === 'error') return all.filter((d) => d.status === 'error');
    return all;
  }, [downloads, filter]);

  return (
    <div className="flex flex-col gap-4">
      {/* Estado + stats */}
      <div className="flex flex-wrap items-center gap-2">
        <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${connected ? 'bg-green-400' : 'bg-zinc-600'}`} aria-hidden="true" />
        <span className="text-xs text-zinc-500 mr-1">{connected ? 'En vivo' : 'Reconectando…'}</span>
        <span className="text-xs text-zinc-600" aria-live="polite">
          {counts.active > 0 ? `${counts.active} activa${counts.active === 1 ? '' : 's'}` : `${counts.total} en total`}
          {counts.error > 0 && ` · ${counts.error} con error`}
        </span>
        {(counts.done > 0 || counts.error > 0) && (
          <button
            onClick={clearFinished}
            disabled={clearing}
            className="ml-auto text-xs text-zinc-500 hover:text-zinc-300 disabled:opacity-50 transition-colors"
          >
            {clearing ? 'Limpiando…' : 'Limpiar terminadas'}
          </button>
        )}
      </div>

      {authError && (
        <div className="text-xs px-4 py-2.5 rounded-xl border bg-amber-950/30 border-amber-900/50 text-amber-300">
          Sesión expirada. <a href="/login" className="underline underline-offset-2 font-medium">Inicia sesión de nuevo</a>
        </div>
      )}

      {/* Filtros */}
      {counts.total > 0 && (
        <div className="flex gap-1 bg-zinc-900 border border-zinc-800 rounded-xl p-1 w-fit" role="tablist" aria-label="Filtrar descargas">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              role="tab"
              aria-selected={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={`text-xs px-3 py-1.5 rounded-lg transition-colors ${
                filter === f.value ? 'bg-zinc-700 text-white font-medium' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {list.length === 0 ? (
        <div className="text-center py-12 px-6 rounded-2xl border border-dashed border-zinc-800 flex flex-col items-center gap-2">
          <span className="text-zinc-600">
            {filter === 'error' ? <CheckCircleIcon className="w-10 h-10" /> : <InboxIcon className="w-10 h-10" />}
          </span>
          <p className="text-zinc-400 text-sm font-medium">
            {counts.total === 0
              ? 'Sin descargas aún'
              : filter === 'error' ? 'Sin errores — todo bien' : filter === 'done' ? 'Nada completado todavía' : 'Nada aquí con este filtro'}
          </p>
          <p className="text-zinc-600 text-xs mt-1">
            {counts.total === 0 ? 'Pega una URL arriba para empezar.' : 'Prueba con otro filtro.'}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {list.map((d) => (
            <DownloadCard
              key={d.id}
              d={d}
              retrying={retrying.has(d.id)}
              cancelling={cancelling.has(d.id)}
              speed={speeds.get(d.id)}
              onRetry={handleRetry}
              onCancel={handleCancel}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}
    </div>
  );
}
