# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Imagen de la plataforma Distrisel.
#
# Se construye en dos etapas para que la imagen final no arrastre el compilador
# ni las dependencias de desarrollo. La base es Debian «slim» y no Alpine
# porque better-sqlite3 distribuye binarios precompilados para glibc: con
# Alpine habría que compilarlo en cada build.
# ---------------------------------------------------------------------------

FROM node:22-bookworm-slim AS deps
WORKDIR /app

# Herramientas de compilación por si no hubiera binario precompilado para la
# arquitectura de destino; no viajan a la imagen final.
RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 make g++ ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci


FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# La compilación no necesita ningún dato, pero sí abre la base al recorrer las
# rutas, y con ello crea un archivo vacío con el esquema. Ese archivo se queda
# en esta etapa: la imagen final apunta a DATABASE_PATH=/data, en el volumen.
# Sí valida el entorno, de ahí la clave de sesión de mentira.
ENV SESSION_SECRET=clave-solo-para-la-compilacion-no-se-usa-en-ejecucion
RUN npm run build


FROM node:22-bookworm-slim AS runner
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    DATABASE_PATH=/data/distrisel.db

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Solo las dependencias de producción.
COPY package.json package-lock.json ./
COPY --from=deps /app/node_modules ./node_modules
RUN npm prune --omit=dev

COPY --from=build /app/.next ./.next
COPY --from=build /app/next.config.ts ./next.config.ts
COPY --from=build /app/src ./src
COPY --from=build /app/scripts ./scripts
# Las hojas de seguridad de los productos (PDF): Next las sirve desde aquí.
COPY --from=build /app/public ./public
COPY docker-entrypoint.sh /usr/local/bin/entrypoint
RUN chmod +x /usr/local/bin/entrypoint

# La base vive en un volumen para que sobreviva a los reinicios.
RUN mkdir -p /data && chown -R node:node /data /app
VOLUME ["/data"]

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["entrypoint"]
CMD ["npm", "start"]
