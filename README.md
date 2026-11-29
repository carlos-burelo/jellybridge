<center>
<img src="icon.jpg" width="100" />

# JellyBridge

Download files from file hosting sites, detect content type, and deliver them to the right folder automatically — organized for **Jellyfin** (Movies & Shows libraries).

**Archives** (zip, rar, 7z) are extracted with optional password list support.
**Video files** are moved directly to your destination library.
</center>

## Features

- MediaFire + MegaUp (beta) downloads
- Automatic content detection: archive vs video, **series vs movie**
- **Smart destination suggestion** — the app inspects the real filename and pre-selects your Movies or Shows library (you can always override)
- Library-type destinations (Movies / Shows / Other) with icons
- Automatic folder suggestions by scanning typical media paths
- Real-time progress via SSE
- Archive extraction with password list
- Parallel segmented downloads (HTTP Range) with automatic single-stream fallback
- Live speed (MB/s) + ETA on every download
- Retry failed downloads without re-downloading (temp file preserved)
- **Downloads survive restarts** — history persisted to disk, interrupted ones become retryable
- Cancel active downloads, delete individual entries
- Disk-space pre-check before downloading
- Jellyfin library auto-scan after each download (optional, via `JELLYFIN_URL` + `JELLYFIN_API_KEY`)
- Downloads land in a subfolder per title (movies/series), as Jellyfin likes
- Persistent logs with live viewer (rotated, restored on boot)
- Directory browser for picking destination paths
- Login with `AUTH_USERNAME` / `AUTH_PASSWORD` (env vars)
- Healthcheck at `/api/health` (no auth) — ready for Openship & Docker

## Stack

Astro · React · Tailwind CSS · Bun · Docker

## Quick start (Docker / Openship)

```bash
cp .env.example .env   # set AUTH_USERNAME + AUTH_PASSWORD
docker compose up -d --build
```

Open `http://<host>:4321` and log in.

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `HOST` / `PORT` | `0.0.0.0` / `4321` | Listen address |
| `AUTH_USERNAME` | `admin` | Login username |
| `AUTH_PASSWORD` | *(empty)* | **Required before exposing to the internet.** Without it the app runs open and shows a warning banner |
| `AUTH_SECRET` | *(derived)* | Secret to sign sessions (`openssl rand -hex 32`). If empty, derived from `AUTH_PASSWORD` |
| `AUTH_DISABLED` | *(unset)* | Set to `true` to force-disable auth (not recommended) |
| `DATA_DIR` | `/app/data` | Settings, logs + download history |
| `TEMP_DIR` | `/tmp/jellybridge` | Ephemeral download space |
| `JELLYFIN_URL` | *(unset)* | Optional: e.g. `http://jellyfin:8096` — triggers a library scan after each completed download |
| `JELLYFIN_API_KEY` | *(unset)* | Optional: Jellyfin API key (Dashboard → API Keys) |
| `DOWNLOAD_SEGMENTS` | `4` | Parallel Range connections per file (1 = classic single-stream). Auto-fallback if unsupported |
| `DOWNLOAD_MIN_SEGMENT_MB` | `10` | Files smaller than `segments × this` always use a single stream |

API clients can also authenticate with `Authorization: Bearer <AUTH_PASSWORD>` or HTTP Basic.

## Volumes

| Host path | Container path | Purpose |
|---|---|---|
| `./data` | `/app/data` | Settings and logs |
| `./tmp` | `/tmp/jellybridge` | Ephemeral downloads |
| `./media` | `/media` | Example media mount — point your libraries here |

Mount your real media folders (e.g. `- /mnt/media:/media`) and pick the Jellyfin library folders from **Ajustes**. The app scans typical mount points and suggests folders that look like Movies/Shows libraries.

### Paths: dev (Windows) vs prod (Linux/Docker)

The server adapts to where it runs — no manual switching:

- **Dev on Windows:** the directory picker starts at *Este equipo* (drive letters), accepts paths like `C:\Media\Peliculas`, suggestions scan your drives + `Videos`/`Descargas`, and the default temp dir is `./data/tmp`. Note: archive extraction shells out to `7z`/`unrar` — have them on `PATH` for local testing.
- **Prod on Docker:** classic Linux paths (`/app/data`, `/tmp/jellybridge`, `/media`, `/mnt/…`). The picker starts at `/`, only absolute `/…` paths are accepted, and `TEMP_DIR` comes from the compose file.

## First-time setup

1. Log in (**Ajustes** will warn you if auth is not configured).
2. In **Ajustes → Bibliotecas destino**, create one destination of type **Películas** pointing at your Jellyfin movies library, and one of type **Series** pointing at your shows library. Use the auto-detected suggestions when available.
3. Add extraction passwords if your archives are password-protected.
4. Save. From now on, pasting a URL auto-selects the right library.

## Deploying on Openship

Two paths:

**A. Compose project (recommended to start).** Import this repo as a Compose project. The repo ships `docker-compose.yml` (healthcheck included) + `openship.json`:

1. Create a project from this repo in Openship.
2. Set `AUTH_USERNAME`, `AUTH_PASSWORD` (generate) and `AUTH_SECRET` (generate) in the service environment.
3. Mount your media volume and expose port `4321`.
4. Deploy — `/api/health` is the healthcheck.

**B. One-click custom app.** Upload `openship-app.json` in Apps → Add a custom app. It generates `AUTH_PASSWORD`/`AUTH_SECRET`, asks for `AUTH_USERNAME` (+ optional Jellyfin) and exposes port 4321. Note: the catalog entry pulls `ghcr.io/carlos-burelo/jellybridge:latest`, so push to `main` (or a `v*` tag) first and let the `docker-publish` workflow publish the image. After the first release, pin the image to `:vX.Y.Z` instead of `:latest` for reproducible installs.

## Development

```bash
bun install
bun run dev      # http://localhost:4321
bun run build
bun run preview
```

On Windows, the directory picker works against local drives. On Linux/Docker it works against the container filesystem.

## Series / movie detection

`src/lib/detector.ts` guesses the library from the filename (`S01E01`, `1x03`, `Temporada 2`, `Cap 12`, `Complete Series` → series; a year like `2024` without series markers → movie). It only **suggests** — the user always has the final word.

## Adding a provider

1. Create `src/lib/providers/<name>.ts` exporting `async function resolve<Name>Url(url): Promise<{ directUrl, filename }>`
2. Add to `PROVIDERS` in `src/components/DownloadForm.tsx`
3. Add the resolver branch in `src/lib/pipeline.ts` and `src/pages/api/inspect.ts`

## License

MIT
