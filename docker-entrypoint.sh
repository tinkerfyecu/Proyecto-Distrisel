#!/bin/sh
# ---------------------------------------------------------------------------
# Prepara el contenedor antes de arrancar el servidor:
#   1. Garantiza una clave de sesión.
#   2. La primera vez, deja una base publicable: catálogo y ajustes, y solo la
#      cuenta de arranque admin/admin, que obliga a cambiarla al entrar.
#   3. Si se definen ADMIN_EMAIL y ADMIN_NAME y no hay ningún administrador,
#      crea uno con contraseña provisional.
# Los tres pasos son idempotentes: reiniciar el contenedor no pierde datos ni
# crea cuentas de más.
#
# Antes sembraba la demostración, con sus seis cuentas y sus contraseñas
# públicas: desplegar ponía en internet un administrador cuya contraseña sale
# en la demostración publicada. Y en un disco que se borra en cada despliegue
# —el del plan gratuito de Render— volvía a aparecer cada vez.
# ---------------------------------------------------------------------------
set -e

DB_PATH="${DATABASE_PATH:-/data/distrisel.db}"

if [ -z "$SESSION_SECRET" ]; then
  # Sin clave definida la aplicación no arranca en producción. Se genera una
  # y se guarda en el volumen para que las sesiones sobrevivan a los
  # reinicios; en un despliegue real conviene fijarla como variable.
  SECRET_FILE="$(dirname "$DB_PATH")/session-secret"
  if [ ! -f "$SECRET_FILE" ]; then
    node -e "console.log(require('crypto').randomBytes(48).toString('base64'))" > "$SECRET_FILE"
    echo "Se generó una clave de sesión en $SECRET_FILE."
    echo "Para un despliegue estable, defina SESSION_SECRET como variable de entorno."
  fi
  SESSION_SECRET="$(cat "$SECRET_FILE")"
  export SESSION_SECRET
fi

if [ ! -f "$DB_PATH" ]; then
  echo "Primera ejecución: creando la base en $DB_PATH (catálogo, sin cuentas)…"
  DATABASE_PATH="$DB_PATH" node scripts/produccion.mjs
else
  echo "Base de datos existente en $DB_PATH."
fi

if [ -n "$ADMIN_EMAIL" ] && [ -n "$ADMIN_NAME" ]; then
  # Solo actúa si no queda ningún administrador activo. La contraseña
  # provisional sale en el registro del despliegue: se usa una vez y la
  # plataforma obliga a cambiarla al entrar.
  DATABASE_PATH="$DB_PATH" node scripts/usuarios.mjs asegurar-admin "$ADMIN_EMAIL" "$ADMIN_NAME"
elif ! DATABASE_PATH="$DB_PATH" node -e "
    const d = require('better-sqlite3')(process.env.DATABASE_PATH, { readonly: true });
    process.exit(d.prepare(\"SELECT 1 FROM users WHERE role='admin' AND status='active' AND cuenta_arranque=0\").get() ? 0 : 1);
  " 2>/dev/null; then
  echo "No hay ningún administrador propio. Mientras tanto queda la cuenta de arranque"
  echo "(usuario admin, contraseña admin): entre con ella cuanto antes, que al entrar"
  echo "pide una contraseña nueva y la verificación en dos pasos. O defina ADMIN_EMAIL"
  echo "y ADMIN_NAME y reinicie, o cree uno con: npm run usuario crear <correo> <nombre> admin"
fi

if [ -n "$ANTHROPIC_API_KEY" ]; then
  echo "Asistente virtual: respuestas generadas con IA."
else
  echo "Asistente virtual: modo básico (defina ANTHROPIC_API_KEY para habilitar la IA)."
fi

exec "$@"
