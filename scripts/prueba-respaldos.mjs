/**
 * Las copias de seguridad (`scripts/respaldo.mjs`), sin servidor: que la copia
 * se lleva lo último aunque siga en el WAL, que se guarda legible solo por su
 * dueño, que una copia rota se detecta y no se restaura, que restaurar pide
 * confirmación y guarda antes lo que había, que se retiran las diarias viejas
 * y que el servicio diario hace su copia.
 *
 *   node scripts/prueba-respaldos.mjs
 */
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import Database from "better-sqlite3";

const RAIZ = resolve(new URL("..", import.meta.url).pathname);
const carpeta = mkdtempSync(join(tmpdir(), "distrisel-respaldos-"));
const BASE = join(carpeta, "datos", "distrisel.db");
const COPIAS = join(carpeta, "respaldos");
const ENTORNO = { ...process.env, DATABASE_PATH: BASE, RESPALDOS_DIR: COPIAS, SESSION_SECRET: "x".repeat(48) };

const fallos = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };
const orden = (...args) => spawnSync(process.execPath, [join(RAIZ, "scripts/respaldo.mjs"), ...args], { cwd: RAIZ, env: ENTORNO, encoding: "utf8" });
const copias = () => (existsSync(COPIAS) ? readdirSync(COPIAS).filter((f) => f.endsWith(".db.gz")).sort() : []);
const cuentas = () => { const d = new Database(BASE, { readonly: true }); const x = d.prepare("SELECT email FROM users ORDER BY email").all().map((r) => r.email); d.close(); return x; };
const meter = (db, correo) =>
  db.prepare("INSERT INTO users (email, password_hash, name, role, status) VALUES (?, '$2b$10$x', ?, 'customer', 'active')").run(correo, correo);

// Una base como la de producción, con una cuenta.
spawnSync(process.execPath, ["scripts/produccion.mjs"], { cwd: RAIZ, env: ENTORNO, encoding: "utf8" });
{
  const db = new Database(BASE);
  meter(db, "primera@cliente.example");
  db.close();
}

/* ---------------------------------------------------------------- crear --- */
console.log("\nHacer una copia");
{
  // Una conexión que escribe y no suelta el WAL: lo último no está todavía en el
  // archivo de la base. Una copia del archivo se lo perdería.
  const escritor = new Database(BASE);
  escritor.pragma("journal_mode = WAL");
  escritor.pragma("wal_autocheckpoint = 0");
  meter(escritor, "en-el-wal@cliente.example");
  const r = orden("crear");
  const hecha = copias().find((f) => f.startsWith("manual-"));
  ok(r.status === 0 && Boolean(hecha), `se hace una copia comprimida (${hecha ?? r.stderr.trim()})`);
  const v = orden("verificar", hecha ?? "nada");
  ok(v.status === 0 && /2 cuentas/.test(v.stdout), `y lleva lo último aunque siga en el WAL (${v.stdout.trim() || v.stderr.trim()})`);
  escritor.close();
  if (hecha) {
    ok((statSync(join(COPIAS, hecha)).mode & 0o077) === 0 && (statSync(COPIAS).mode & 0o077) === 0,
       "la copia y su carpeta solo las lee su dueño: llevan los datos de los clientes");
  }
  const sueltos = readdirSync(COPIAS).filter((f) => !f.endsWith(".db.gz"));
  ok(sueltos.length === 0, `sin temporales sueltos al lado: ni la copia sin comprimir ni su -wal o -shm (${sueltos.join(", ") || "ninguno"})`);
}

/* ------------------------------------------------------------ restaurar --- */
console.log("\nRestaurar");
const buena = copias().find((f) => f.startsWith("manual-"));
{
  const db = new Database(BASE);
  meter(db, "despues@cliente.example");
  db.close();
  const antes = cuentas();

  const sinPermiso = orden("restaurar", buena);
  ok(sinPermiso.status !== 0 && /--forzar/.test(sinPermiso.stderr) && JSON.stringify(cuentas()) === JSON.stringify(antes),
     "sin --forzar no restaura: pide parar la plataforma primero");

  writeFileSync(join(COPIAS, "manual-rota.db.gz"), gzipSync(Buffer.from("esto no es una base de datos")));
  const rota = orden("restaurar", "manual-rota.db.gz", "--forzar");
  ok(rota.status !== 0 && JSON.stringify(cuentas()) === JSON.stringify(antes),
     "una copia rota se rechaza y la base no se toca");
  ok(orden("verificar", "manual-rota.db.gz").status !== 0, "y verificarla lo dice");
  rmSync(join(COPIAS, "manual-rota.db.gz"));

  const r = orden("restaurar", buena, "--forzar");
  const ahora = cuentas();
  ok(r.status === 0 && ahora.length === 2 && !ahora.includes("despues@cliente.example"),
     `con --forzar la base vuelve a la copia (${ahora.join(", ")})`);
  const previa = copias().find((f) => f.startsWith("antes-de-restaurar-"));
  const p = previa ? orden("verificar", previa) : { status: 1, stdout: "" };
  ok(p.status === 0 && /3 cuentas/.test(p.stdout), "y lo que había antes queda guardado, por si era la copia equivocada");
  ok(!existsSync(BASE + "-wal") || statSync(BASE + "-wal").size === 0, "sin un WAL viejo que se mezcle con la base restaurada");
}

/* ---------------------------------------------------------------- podar --- */
console.log("\nLas diarias viejas");
{
  for (let d = 1; d <= 20; d++) {
    copyFileSync(join(COPIAS, buena), join(COPIAS, `diario-202610${String(d).padStart(2, "0")}-030000.db.gz`));
  }
  const r = spawnSync(process.execPath, [join(RAIZ, "scripts/respaldo.mjs"), "podar"], {
    cwd: RAIZ, env: { ...ENTORNO, RESPALDO_DIAS: "14" }, encoding: "utf8",
  });
  const diarias = copias().filter((f) => f.startsWith("diario-"));
  ok(r.status === 0 && diarias.length === 14 && diarias[0] === "diario-20261007-030000.db.gz",
     `se quedan las catorce más nuevas (${diarias.length}, desde ${diarias[0]})`);
  ok(copias().some((f) => f.startsWith("manual-")) && copias().some((f) => f.startsWith("antes-de-restaurar-")),
     "y no se tocan las manuales ni la de antes de restaurar");
}

/* ------------------------------------------------------- la copia diaria --- */
console.log("\nLa copia diaria");
{
  process.env.RESPALDO_HORA = "3";
  const { tocaDiaria } = await import("./respaldo.mjs");
  // 08:00 UTC son las 03:00 en Guayaquil; 07:59 UTC, las 02:59.
  ok(!tocaDiaria(new Date("2026-11-26T07:59:00Z"), []), "antes de la hora no toca");
  ok(tocaDiaria(new Date("2026-11-26T08:00:00Z"), []), "a partir de la hora, sí");
  ok(!tocaDiaria(new Date("2026-11-26T15:00:00Z"), ["diario-20261126-030000.db.gz"]), "una sola por día");
  // 02:00 UTC del 27 son todavía las 21:00 del 26 en Guayaquil.
  ok(!tocaDiaria(new Date("2026-11-27T02:00:00Z"), ["diario-20261126-030000.db.gz"]),
     "el día es el de Guayaquil, no el de UTC");

  const servicio = spawn(process.execPath, [join(RAIZ, "scripts/respaldo.mjs"), "vigilar"], {
    cwd: RAIZ, env: { ...ENTORNO, RESPALDO_HORA: "0" }, stdio: "ignore",
  });
  const antes = copias().filter((f) => f.startsWith("diario-")).length;
  let hecha = false;
  for (let i = 0; i < 30 && !hecha; i++) {
    await new Promise((r) => setTimeout(r, 300));
    hecha = copias().some((f) => f.startsWith("diario-2026") && !f.startsWith("diario-202610"));
  }
  servicio.kill("SIGKILL");
  ok(hecha && copias().filter((f) => f.startsWith("diario-")).length <= Math.max(antes, 14),
     "el servicio hace la copia del día él solo, y poda las que sobran");
}

// En una instalación nueva, el servicio arranca a la vez que la plataforma, que
// todavía está creando la base. Si mira antes de que exista, tiene que volver a
// mirar enseguida y no a los diez minutos.
{
  const otra = join(carpeta, "nueva");
  const baseNueva = join(otra, "datos", "distrisel.db");
  const copiasNuevas = join(otra, "respaldos");
  const servicio = spawn(process.execPath, [join(RAIZ, "scripts/respaldo.mjs"), "vigilar"], {
    cwd: RAIZ, env: { ...ENTORNO, DATABASE_PATH: baseNueva, RESPALDOS_DIR: copiasNuevas, RESPALDO_HORA: "0" }, stdio: "ignore",
  });
  await new Promise((r) => setTimeout(r, 1500));
  mkdirSync(join(otra, "datos"), { recursive: true });
  copyFileSync(BASE, baseNueva);
  let hecha = false;
  for (let i = 0; i < 50 && !hecha; i++) {
    await new Promise((r) => setTimeout(r, 300));
    hecha = existsSync(copiasNuevas) && readdirSync(copiasNuevas).some((f) => f.startsWith("diario-"));
  }
  servicio.kill("SIGKILL");
  ok(hecha, "si arranca antes de que exista la base, hace la diaria en cuanto aparece");
}

rmSync(carpeta, { recursive: true, force: true });
console.log(`\n${n - fallos.length}/${n} comprobaciones correctas`);
if (fallos.length) { console.log("\nFallan:", fallos.join(" | ")); process.exit(1); }
