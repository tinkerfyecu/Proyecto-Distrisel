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


# Solo las dependencias de producción, en una etapa aparte. Podarlas en la
# imagen final no la adelgazaba: las capas no se encogen, y el borrado solo
# añadía una capa más encima de los casi 700 MB que ya estaban.
FROM deps AS dependencias-produccion
# La imagen es Debian (glibc): fuera también los binarios para musl (Alpine) y
# la versión WebAssembly de sharp, que npm instala igual y nadie carga. Son unos
# 165 MB, la mayor parte el compilador de Next repetido.
RUN npm prune --omit=dev \
    && rm -rf node_modules/@next/swc-*-musl node_modules/@img/*-linuxmusl-* node_modules/@img/sharp-wasm32


FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# La compilación no necesita ningún dato, pero sí abre la base al recorrer las
# rutas, y con ello crea un archivo vacío con el esquema. Ese archivo se queda
# en esta etapa: la imagen final apunta a DATABASE_PATH=/data, en el volumen.
# Sí valida el entorno, de ahí la clave de sesión de mentira: solo para esta
# orden, sin quedarse en ninguna capa.
# La caché de la compilación (.next/cache) solo acelera la siguiente compilación:
# para servir no hace falta, y copiada a la imagen final la engordaba sin motivo.
RUN SESSION_SECRET=clave-solo-para-la-compilacion-no-se-usa-en-ejecucion npm run build \
    && rm -rf .next/cache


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
COPY --from=dependencias-produccion /app/node_modules ./node_modules

# El código es de root y la plataforma, que corre como node, no puede
# reescribirlo. Solo .next es suyo: Next guarda ahí su caché al servir.
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build /app/next.config.mjs ./next.config.mjs
# Solo lo que usan las órdenes de consola —preparar la base, cuentas, segundo
# factor, copias— y lo que importan, que está todo en src/lib. Ni los
# recorridos de comprobación, ni la siembra de demostración con sus cuentas, ni
# el resto del código fuente: la plataforma corre de .next.
COPY --from=build /app/src/lib ./src/lib
COPY --from=build /app/scripts/produccion.mjs /app/scripts/contenido.mjs /app/scripts/ensure-env.mjs \
     /app/scripts/usuarios.mjs /app/scripts/segundo-factor.mjs /app/scripts/entorno-consola.mjs \
     /app/scripts/respaldo.mjs /app/scripts/vigia.mjs /app/scripts/whatsapp.mjs ./scripts/
# Las fotografías de los equipos con que empieza la base. Faltaban: el
# contenedor estrenaba la base sin ellas.
COPY --from=build /app/seed ./seed
# Las hojas de seguridad de los productos (PDF): Next las sirve desde aquí.
COPY --from=build /app/public ./public
COPY docker-entrypoint.sh /usr/local/bin/entrypoint
RUN chmod +x /usr/local/bin/entrypoint

# La base vive en un volumen para que sobreviva a los reinicios. /respaldos es
# donde el servicio de copias las deja: se crea aquí, del usuario node, para que
# el volumen con nombre nazca con ese dueño (si no, sería de root y no podría
# escribir en él).
RUN mkdir -p /data /respaldos && chown node:node /data /respaldos && chmod 700 /respaldos
VOLUME ["/data"]

USER node
EXPOSE 3000

# /api/salud contesta si la plataforma y su base responden, y de paso lanza la
# pasada del estado del sistema (una por minuto como mucho): así se vigila y se
# reintenta lo pendiente aunque nadie visite el sitio. Antes pedía la portada,
# que es más cara y no decía nada de la base.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/salud').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["entrypoint"]
CMD ["npm", "start"]
