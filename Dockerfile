FROM oven/bun:1 AS builder

WORKDIR /app
COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

# ---- runtime ----
FROM oven/bun:1-slim

# p7zip for zip/7z, unrar for RAR (non-free — required for password support)
RUN echo "deb http://deb.debian.org/debian bookworm main contrib non-free non-free-firmware" > /etc/apt/sources.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends p7zip-full unrar \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json

# /app/data -> montaje persistente (ajustes + logs)
# /tmp/jellybridge -> espacio temporal de descargas
RUN mkdir -p /app/data /tmp/jellybridge

ENV HOST=0.0.0.0
ENV PORT=4321
ENV DATA_DIR=/app/data
ENV TEMP_DIR=/tmp/jellybridge
EXPOSE 4321

HEALTHCHECK --interval=30s --timeout=5s --retries=3 --start-period=20s \
  CMD bun -e "fetch('http://127.0.0.1:4321/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"

CMD ["bun", "./dist/server/entry.mjs"]
