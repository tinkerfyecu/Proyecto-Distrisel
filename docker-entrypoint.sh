#!/bin/sh
# ---------------------------------------------------------------------------
# Prepara el contenedor antes de arrancar el servidor:
#   1. Garantiza una clave de sesión.
#   2. La primera vez, deja una base publicable: el contenido de Distrisel
#      (catálogo, preguntas, ajustes, predefinidas, fotografías) y ninguna cuenta.
#
# No crea cuentas, nunca: ni al estrenar la base ni al reiniciar o actualizar.
# El primer administrador se crea a mano desde la consola del servidor:
#
#   docker compose exec distrisel node scripts/usuarios.mjs crear <correo> "<Nombre>" admin
#
# Antes dejaba una cuenta de arranque admin/admin, y con ADMIN_EMAIL creaba un
# administrador cada vez que arrancaba sin ninguno activo: una cuenta por
# defecto que podía volver a aparecer después de un reinicio. Las dos cosas se
# quitaron para producción.
# ---------------------------------------------------------------------------
set -e

DB_PATH="${DATABASE_PATH:-/data/distrisel.db}"

if [ -z "$SESSION_SECRET" ]; then
  # En producción la clave viene del .env del servidor (docker-compose.produccion.yml
  # se niega a arrancar sin ella). Sin .env —para probar en local— se genera una
  # y se guarda en el volumen, donde también la encuentran las órdenes de consola.
  SECRET_FILE="$(dirname "$DB_PATH")/session-secret"
  if [ ! -f "$SECRET_FILE" ]; then
    (umask 077 && node -e "console.log(require('crypto').randomBytes(48).toString('base64'))" > "$SECRET_FILE")
    echo "Se generó una clave de sesión en $SECRET_FILE (solo para pruebas en local)."
  fi
  SESSION_SECRET="$(cat "$SECRET_FILE")"
  export SESSION_SECRET
fi

if [ ! -f "$DB_PATH" ]; then
  echo "Primera ejecución: creando la base en $DB_PATH (contenido de Distrisel, sin cuentas)…"
  DATABASE_PATH="$DB_PATH" node scripts/produccion.mjs
else
  echo "Base de datos existente en $DB_PATH."
fi

if ! DATABASE_PATH="$DB_PATH" node -e "
    const d = require('better-sqlite3')(process.env.DATABASE_PATH, { readonly: true });
    process.exit(d.prepare(\"SELECT 1 FROM users WHERE role='admin' AND status='active'\").get() ? 0 : 1);
  " 2>/dev/null; then
  echo "Todavía no hay ningún administrador. Créelo desde la consola del servidor:"
  echo "  docker compose exec distrisel node scripts/usuarios.mjs crear <correo> \"<Nombre>\" admin"
fi

if [ -n "$GEMINI_API_KEY" ]; then
  echo "Asistente virtual: respuestas generadas con IA (Gemini)."
else
  echo "Asistente virtual: modo básico (defina GEMINI_API_KEY para habilitar la IA)."
fi

exec "$@"
