/**
 * Copias de seguridad de la base y su restauración.
 *
 *   node scripts/respaldo.mjs crear                 una copia ahora («manual-…»)
 *   node scripts/respaldo.mjs listar                las copias que hay, de la más nueva a la más vieja
 *   node scripts/respaldo.mjs verificar <archivo>   que la copia se abre y está entera
 *   node scripts/respaldo.mjs restaurar <archivo> --forzar
 *   node scripts/respaldo.mjs podar                 deja solo las RESPALDO_DIAS diarias más nuevas
 *   node scripts/respaldo.mjs vigilar               la copia diaria: la usa el servicio «respaldos»
 *
 * Toda la plataforma está en la base: cuentas, pedidos, tickets, la bitácora y
 * hasta las fotografías de los equipos. Una copia de la base es una copia de todo.
 *
 * La copia se hace con la API de copia en caliente de SQLite (`db.backup()`), no
 * copiando el archivo: con la plataforma escribiendo, un `cp` puede llevarse una
 * base a medio escribir, y en modo WAL lo último está todavía en el `-wal`. Se
 * comprueba con `integrity_check`, se comprime y se deja legible solo por su
 * dueño: lleva los datos personales de los clientes.
 *
 * Los secretos del segundo factor van cifrados con una clave derivada de
 * SESSION_SECRET. Una copia restaurada solo sirve con la misma SESSION_SECRET:
 * guárdela aparte, en lugar seguro, junto con el `.env`.
 *
 * Variables: DATABASE_PATH (la base), RESPALDOS_DIR (dónde se guardan; en el
 * contenedor, /respaldos), RESPALDO_HORA (hora de Guayaquil a partir de la que
 * se hace la diaria, 3 por defecto) y RESPALDO_DIAS (cuántas diarias se guardan,
 * 14 por defecto).
 */
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import Database from "better-sqlite3";

const RUTA_BASE = path.resolve(process.env.DATABASE_PATH || process.env.DB || "data/distrisel.db");
const DIR = path.resolve(process.env.RESPALDOS_DIR || "respaldos");
const HORA = enteroEntre(process.env.RESPALDO_HORA, 0, 23, 3);
const DIAS = enteroEntre(process.env.RESPALDO_DIAS, 1, 365, 14);
/** Cada cuánto mira el servicio si toca la diaria, y cada cuánto si la base aún no existe. */
const ESPERA = 10 * 60 * 1000;
const ESPERA_SIN_BASE = 5 * 1000;

function enteroEntre(valor, min, max, defecto) {
  const n = Number(valor);
  return Number.isInteger(n) && n >= min && n <= max ? n : defecto;
}

/* ----------------------------------------------------------- utilidades -- */

/** Ecuador continental es UTC−5 todo el año: no hay horario de verano. */
export function enGuayaquil(fecha = new Date()) {
  const g = new Date(fecha.getTime() - 5 * 3600e3);
  const iso = g.toISOString();
  return { dia: iso.slice(0, 10), hora: g.getUTCHours(), marca: iso.slice(0, 19).replace(/[-:]/g, "").replace("T", "-") };
}

/** ¿Toca la diaria? Una por día, a partir de la hora fijada. Pura, para probarla. */
export function tocaDiaria(ahora, nombres, hora = HORA) {
  const { dia, hora: h } = enGuayaquil(ahora);
  if (h < hora) return false;
  const marcaDia = dia.replace(/-/g, "");
  return !nombres.some((n) => n.startsWith(`diario-${marcaDia}`));
}

/** Qué diarias sobran: se quedan las `dias` más nuevas. Las demás copias no se tocan. */
export function sobrantes(nombres, dias = DIAS) {
  return nombres.filter((n) => n.startsWith("diario-")).sort().reverse().slice(dias);
}

function copias() {
  if (!existsSync(DIR)) return [];
  return readdirSync(DIR).filter((n) => n.endsWith(".db.gz")).sort().reverse();
}

function abrirCopia(archivo) {
  const ruta = path.isAbsolute(archivo) ? archivo : path.join(DIR, archivo);
  if (!existsSync(ruta)) throw new Error(`No existe ${ruta}.`);
  return ruta;
}

/** Descomprime a un temporal, lo abre de solo lectura y comprueba que está entera. */
function comprobar(rutaGz) {
  const temporal = path.join(tmpdir(), `distrisel-verificando-${process.pid}.db`);
  try {
    writeFileSync(temporal, gunzipSync(readFileSync(rutaGz)), { mode: 0o600 });
    const db = new Database(temporal, { readonly: true });
    try {
      const integridad = db.pragma("integrity_check", { simple: true });
      if (integridad !== "ok") throw new Error(`integrity_check: ${integridad}`);
      const n = (t) => db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
      return { cuentas: n("users"), productos: n("products"), pedidos: n("orders"), tickets: n("tickets") };
    } finally {
      db.close();
    }
  } finally {
    // Abrir la copia deja a su lado el -wal y el -shm: fuera también.
    for (const sufijo of ["", "-wal", "-shm"]) rmSync(temporal + sufijo, { force: true });
  }
}

/* ---------------------------------------------------------------- crear -- */

export async function crear(tipo = "manual") {
  if (!existsSync(RUTA_BASE)) throw new Error(`No hay base en ${RUTA_BASE}.`);
  mkdirSync(DIR, { recursive: true, mode: 0o700 });
  const nombre = `${tipo}-${enGuayaquil().marca}.db.gz`;
  const destino = path.join(DIR, nombre);
  const crudo = path.join(DIR, `.${nombre}.tmp.db`);

  const db = new Database(RUTA_BASE, { readonly: true, fileMustExist: true });
  try {
    await db.backup(crudo);
  } finally {
    db.close();
  }
  try {
    const copia = new Database(crudo, { readonly: true });
    const integridad = copia.pragma("integrity_check", { simple: true });
    copia.close();
    if (integridad !== "ok") throw new Error(`La copia no pasó integrity_check: ${integridad}`);
    // Se escribe a un temporal y se renombra: una copia a medias no puede
    // quedar con nombre de copia buena.
    writeFileSync(`${destino}.tmp`, gzipSync(readFileSync(crudo)), { mode: 0o600 });
    renameSync(`${destino}.tmp`, destino);
    chmodSync(destino, 0o600);
  } finally {
    for (const sufijo of ["", "-wal", "-shm"]) rmSync(crudo + sufijo, { force: true });
  }
  return destino;
}

/* ------------------------------------------------------------ restaurar -- */

export async function restaurar(archivo) {
  const origen = abrirCopia(archivo);
  // Primero, que la copia esté entera: si no, no se toca la base.
  const resumen = comprobar(origen);
  // Y una copia de lo que hay ahora, por si se restauró la que no era.
  const previa = existsSync(RUTA_BASE) ? await crear("antes-de-restaurar") : null;

  const temporal = `${RUTA_BASE}.restaurando`;
  writeFileSync(temporal, gunzipSync(readFileSync(origen)), { mode: 0o600 });
  for (const sufijo of ["-wal", "-shm"]) rmSync(RUTA_BASE + sufijo, { force: true });
  renameSync(temporal, RUTA_BASE);
  return { resumen, previa };
}

/* ---------------------------------------------------------------- podar -- */

export function podar() {
  const quitar = sobrantes(copias());
  for (const n of quitar) rmSync(path.join(DIR, n), { force: true });
  return quitar;
}

/* -------------------------------------------------------------- vigilar -- */

async function vigilar() {
  console.log(`Copias diarias de ${RUTA_BASE} en ${DIR}, a partir de las ${HORA}:00 (Guayaquil); se guardan ${DIAS}.`);
  for (;;) {
    try {
      if (existsSync(RUTA_BASE) && tocaDiaria(new Date(), copias())) {
        const hecha = await crear("diario");
        const quitadas = podar();
        console.log(`${new Date().toISOString()} copia ${path.basename(hecha)}${quitadas.length ? `; se retiran ${quitadas.length} viejas` : ""}`);
      }
    } catch (e) {
      // Un fallo no para el servicio: se reintenta en la próxima vuelta y queda en el registro.
      console.error(`${new Date().toISOString()} no se pudo hacer la copia: ${e.message}`);
    }
    // Sin base todavía, se vuelve a mirar enseguida. En una instalación nueva el
    // contenedor de la plataforma crea la base mientras este ya arranca; si la
    // primera vuelta llegaba antes, la diaria esperaba diez minutos (así lo vio la
    // prueba de la pila, que espera un minuto).
    await new Promise((r) => setTimeout(r, existsSync(RUTA_BASE) ? ESPERA : ESPERA_SIN_BASE));
  }
}

/* ------------------------------------------------------------- consola --- */

const tam = (ruta) => `${(statSync(ruta).size / 1024 / 1024).toFixed(1)} MB`;

async function principal() {
  const [orden, argumento] = process.argv.slice(2);
  switch (orden) {
    case "crear": {
      const r = await crear("manual");
      console.log(`Copia hecha: ${r} (${tam(r)})`);
      break;
    }
    case "listar": {
      const lista = copias();
      if (!lista.length) console.log(`No hay copias en ${DIR}.`);
      for (const n of lista) console.log(`${n.padEnd(48)} ${tam(path.join(DIR, n))}`);
      break;
    }
    case "verificar": {
      if (!argumento) throw new Error("Falta el archivo. Ejemplo: node scripts/respaldo.mjs verificar diario-20261126-030000.db.gz");
      const r = comprobar(abrirCopia(argumento));
      console.log(`Entera: ${r.cuentas} cuentas, ${r.productos} productos, ${r.pedidos} pedidos, ${r.tickets} tickets.`);
      break;
    }
    case "restaurar": {
      if (!argumento) throw new Error("Falta el archivo. Vea las copias con: node scripts/respaldo.mjs listar");
      if (!process.argv.includes("--forzar")) {
        console.error(
          "Restaurar sustituye la base entera por la copia. Antes, pare la plataforma:\n" +
            "  docker compose -f docker-compose.produccion.yml stop distrisel\n" +
            "y repita la orden con --forzar, sin que arranque lo que depende de ella:\n" +
            "  docker compose -f docker-compose.produccion.yml run --rm --no-deps --entrypoint node \\\n" +
            "    respaldos scripts/respaldo.mjs restaurar <archivo> --forzar\n" +
            "Después, vuelva a arrancarla con «start distrisel».",
        );
        process.exit(1);
      }
      const { resumen, previa } = await restaurar(argumento);
      console.log(`Restaurada: ${resumen.cuentas} cuentas, ${resumen.productos} productos, ${resumen.pedidos} pedidos, ${resumen.tickets} tickets.`);
      if (previa) console.log(`Lo que había antes quedó en ${previa}.`);
      break;
    }
    case "podar": {
      const q = podar();
      console.log(q.length ? `Se retiraron ${q.length}: ${q.join(", ")}` : "No sobra ninguna.");
      break;
    }
    case "vigilar":
      await vigilar();
      break;
    default:
      console.log("Órdenes: crear · listar · verificar <archivo> · restaurar <archivo> --forzar · podar · vigilar");
      process.exit(orden ? 1 : 0);
  }
}

// Solo como orden: importado (por su recorrido) no hace nada por su cuenta.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  principal().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
