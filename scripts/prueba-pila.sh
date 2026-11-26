#!/bin/bash
# ---------------------------------------------------------------------------
# La pila de producción entera (docker-compose.produccion.yml) en esta máquina:
# Caddy con HTTPS y las redirecciones, la plataforma, las copias y su
# restauración, y que todo sobrevive a bajar y subir la pila.
#
#   docker compose -f docker-compose.produccion.yml build
#   bash scripts/prueba-pila.sh
#
# Usa dominios localhost (Caddy los firma con su autoridad interna), su propio
# nombre de proyecto y su propio archivo de entorno temporal: no toca los
# contenedores, los volúmenes ni el .env de una instalación real. Aun así, no la
# lance en el servidor de producción: necesita los puertos 80 y 443 libres.
# ---------------------------------------------------------------------------
set -u
cd "$(dirname "$0")/.."

ENTORNO=$(mktemp)
C="docker compose -p distrisel-prueba --env-file $ENTORNO -f docker-compose.produccion.yml"
limpiar() { $C down -v > /dev/null 2>&1; rm -f "$ENTORNO"; }
trap limpiar EXIT

if curl -s -m 2 -o /dev/null http://127.0.0.1:80/ || curl -s -m 2 -o /dev/null -k https://127.0.0.1:443/; then
  echo "Los puertos 80 o 443 ya están en uso: esta prueba los necesita libres."
  exit 1
fi
if ! docker image inspect distrisel-plataforma > /dev/null 2>&1; then
  echo "Falta la imagen: docker compose -f docker-compose.produccion.yml build"
  exit 1
fi

printf 'DOMINIO=www.localhost\nDOMINIO_RAIZ=localhost\nSESSION_SECRET=%s\nRESPALDO_HORA=0\nRESPALDO_DIAS=14\nVIGIA_SEGUNDOS=3\nVIGIA_FALLOS=3\n' \
  "$(openssl rand -base64 48)" > "$ENTORNO"

bien=0; mal=0
ok() { if eval "$1"; then echo "  ✓ $2"; bien=$((bien+1)); else echo "  ✗ $2"; mal=$((mal+1)); fi; }
paso() { echo; echo "$1"; }
contar() {
  $C exec -T distrisel node -e "const d=require('better-sqlite3')('/data/distrisel.db',{readonly:true});console.log($1)"
}
# Lo mismo desde el vigía, que sigue en pie cuando la plataforma está parada.
estado_de() {
  $C exec -T vigia node -e "const d=require('better-sqlite3')('/data/distrisel.db',{readonly:true});const f=d.prepare('SELECT estado FROM servicios_estado WHERE servicio=?').get('$1');console.log(f?f.estado:'-')"
}
abiertos() {
  $C exec -T vigia node -e "const d=require('better-sqlite3')('/data/distrisel.db',{readonly:true});console.log(d.prepare('SELECT COUNT(*) n FROM incidentes WHERE servicio=? AND fin IS NULL').get('$1').n)"
}
esperar_web() {
  for _ in $(seq 1 60); do
    [ "$(curl -sk --resolve www.localhost:443:127.0.0.1 -o /dev/null -w '%{http_code}' https://www.localhost/)" = "200" ] && return 0
    sleep 2
  done
  return 1
}

$C up -d > /dev/null 2>&1
esperar_web

paso "HTTPS y redirecciones"
ok '[ "$(curl -sk --resolve www.localhost:443:127.0.0.1 -o /dev/null -w "%{http_code}" https://www.localhost/)" = "200" ]' \
   "https://www.localhost/ responde 200 a través de Caddy"
R=$(curl -sk --resolve localhost:443:127.0.0.1 -o /dev/null -w "%{http_code} %{redirect_url}" "https://localhost/productos?x=1")
ok '[ "$R" = "301 https://www.localhost/productos?x=1" ]' "el dominio sin www redirige con 301 al de www, con la ruta ($R)"
R=$(curl -s --resolve www.localhost:80:127.0.0.1 -o /dev/null -w "%{http_code} %{redirect_url}" http://www.localhost/contacto)
ok '[[ "$R" =~ ^30[18]\ https://www.localhost/contacto$ ]]' "http pasa a https ($R)"
H=$(curl -sk --resolve www.localhost:443:127.0.0.1 -D - -o /dev/null https://www.localhost/ | tr -d '\r')
ok 'echo "$H" | grep -qi "^strict-transport-security: max-age" && echo "$H" | grep -qi "upgrade-insecure-requests" && ! echo "$H" | grep -qi "^server:\|^x-powered-by:"' \
   "HSTS, upgrade-insecure-requests (llegó por https) y sin Server ni X-Powered-By"
ok '! curl -s -m 3 -o /dev/null http://127.0.0.1:3000/' "la plataforma no está publicada: solo se llega por Caddy"
ok '! $C logs distrisel 2>&1 | grep -qi "Installing TypeScript\|npm error"' "arranca sin instalar nada: ni TypeScript ni ningún otro paquete"
for _ in $(seq 1 40); do [ "$($C ps --format '{{.Service}} {{.Health}}' | awk '/^distrisel/{print $2}')" = "healthy" ] && break; sleep 3; done
ok '[ "$($C ps --format "{{.Service}} {{.Health}}" | sort | tr "\n" " ")" = "caddy  distrisel healthy respaldos  vigia  " ]' \
   "la plataforma está sana y ningún servicio se queja de su salud"

paso "Contenido y primer administrador"
ok '[ "$(contar "[\"users\",\"products\",\"equipment_photos\"].map(t=>d.prepare(\"SELECT COUNT(*) n FROM \"+t).get().n).join()")" = "0,10,4" ]' \
   "la base nace sin cuentas, con los diez productos y las cuatro fotografías"
SALIDA=$($C exec -T distrisel node scripts/usuarios.mjs crear jefe@distrisel.example "Jefe de Prueba" admin 2>&1)
PROV=$(echo "$SALIDA" | sed -n 's/.*Contraseña provisional:[[:space:]]*\([^[:space:]]*\).*/\1/p')
ok '[ -n "$PROV" ]' "la consola del contenedor crea el administrador con la clave del entorno"
ok '[ "$(contar "d.prepare(\"SELECT sello FROM audit_log WHERE action=?\").get(\"user.creado\")?.sello ? 1 : 0")" = "1" ]' \
   "con su entrada sellada en la bitácora"
ok '[ "$($C exec -T distrisel id -un)" = "node" ] && ! $C exec -T distrisel sh -c "touch /app/package.json" 2>/dev/null' \
   "la plataforma corre como node y no puede reescribir su propio código"
ok '! $C exec -T distrisel sh -c "ls /app/scripts/seed.ts /app/scripts/prueba-seguridad.mjs /app/demo /app/README.md" 2>/dev/null' \
   "la imagen no lleva la siembra de demostración, los recorridos, la demostración ni la documentación"

paso "Entrar por HTTPS"
E=$(node --input-type=module -e '
import { chromium } from "playwright";
const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--host-resolver-rules=MAP www.localhost 127.0.0.1"] }).catch(() => chromium.launch({ args: ["--host-resolver-rules=MAP www.localhost 127.0.0.1"] }));
const ctx = await b.newContext({ ignoreHTTPSErrors: true });
const p = await ctx.newPage();
await p.goto("https://www.localhost/ingresar");
await p.fill("input[name=email]", "jefe@distrisel.example");
await p.fill("input[name=password]", process.argv[1]);
await p.click("button[type=submit]");
await p.waitForTimeout(2500);
const c = (await ctx.cookies()).find((x) => x.name === "distrisel_session");
console.log(new URL(p.url()).pathname, c ? (c.secure && c.httpOnly ? "segura" : "insegura") : "sin-cookie");
await b.close();
' "$PROV" 2>&1 | tail -1)
ok '[ "$E" = "/portal/seguridad segura" ]' "entra por https con la provisional, directo a seguridad, con cookie Secure y HttpOnly ($E)"

paso "Copias de seguridad"
for _ in $(seq 1 30); do $C exec -T respaldos node scripts/respaldo.mjs listar 2>/dev/null | grep -q "^diario-" && break; sleep 2; done
ok '$C exec -T respaldos node scripts/respaldo.mjs listar | grep -q "^diario-"' "el servicio de copias hace la diaria solo"
ok '[ "$($C exec -T respaldos stat -c "%a %U" /respaldos)" = "700 node" ] && [ -z "$($C exec -T respaldos sh -c "ls -A /respaldos | grep -v \\.db\\.gz\$")" ]' \
   "en su volumen, legible solo por su dueño y sin temporales sueltos"
$C exec -T respaldos node scripts/respaldo.mjs crear > /dev/null
MANUAL=$($C exec -T respaldos node scripts/respaldo.mjs listar | awk '/^manual-/{print $1; exit}')
$C exec -T distrisel node scripts/usuarios.mjs crear despues@distrisel.example "Después" cliente > /dev/null
$C stop distrisel vigia > /dev/null 2>&1
$C run --rm -T --no-deps --entrypoint node respaldos scripts/respaldo.mjs restaurar "$MANUAL" --forzar > /dev/null 2>&1
$C start distrisel vigia > /dev/null 2>&1
esperar_web
ok '[ "$(contar "d.prepare(\"SELECT COUNT(*) n FROM users\").get().n")" = "1" ]' \
   "restaurar la copia manual con la plataforma parada devuelve la base a ese momento"

paso "Estado del sistema y el vigía"
for _ in $(seq 1 30); do [ "$(estado_de plataforma)" = "operativo" ] && break; sleep 2; done
ok '[ "$(estado_de plataforma)" = "operativo" ]' "el vigía comprueba la plataforma desde su propio contenedor"
for _ in $(seq 1 40); do [ "$(estado_de copias)" = "operativo" ] && break; sleep 3; done
ok '[ "$(estado_de copias)" = "operativo" ] && [ "$(estado_de base_datos)" = "operativo" ]' \
   "la comprobación de salud de Docker lanza la vigilancia: ve la base y las copias del otro volumen"
$C stop distrisel > /dev/null 2>&1
for _ in $(seq 1 30); do [ "$(abiertos plataforma)" = "1" ] && break; sleep 2; done
ok '[ "$(estado_de plataforma)" = "no_disponible" ] && [ "$(abiertos plataforma)" = "1" ]' \
   "con la plataforma parada, el vigía la da por caída y abre el incidente"
$C start distrisel > /dev/null 2>&1
esperar_web
for _ in $(seq 1 30); do [ "$(abiertos plataforma)" = "0" ] && break; sleep 2; done
ok '[ "$(estado_de plataforma)" = "operativo" ] && [ "$(abiertos plataforma)" = "0" ]' "al volver, lo cierra"

paso "Persistencia"
$C down > /dev/null 2>&1
$C up -d > /dev/null 2>&1
esperar_web
ok '[ "$(contar "d.prepare(\"SELECT email FROM users\").all().map(u=>u.email).join()")" = "jefe@distrisel.example" ]' \
   "al bajar y volver a subir la pila, la cuenta sigue ahí y no aparece ninguna otra"
ok '$C logs distrisel 2>&1 | grep -q "Base de datos existente"' "el arranque reconoce la base y no la vuelve a preparar"
ok '$C exec -T respaldos node scripts/respaldo.mjs listar | grep -q "^antes-de-restaurar-"' "y las copias también siguen ahí"

echo
echo "$bien/$((bien+mal)) comprobaciones correctas"
[ "$mal" -eq 0 ]
