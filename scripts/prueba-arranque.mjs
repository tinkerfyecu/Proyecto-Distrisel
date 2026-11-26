/**
 * La puesta en marcha de producción, de punta a punta: la base de lanzamiento,
 * el arranque del contenedor y el primer administrador.
 *
 * - La base que deja `scripts/produccion.mjs` trae el contenido de Distrisel y
 *   ninguna cuenta: ni `admin` / `admin` ni nada de la demostración.
 * - El arranque del contenedor (`docker-entrypoint.sh`) no crea cuentas, ni al
 *   estrenar la base ni al reiniciar, aunque siga definida ADMIN_EMAIL.
 * - El primer administrador se crea desde la consola (`scripts/usuarios.mjs`), y
 *   no llega al panel sin cambiar la contraseña provisional y activar el segundo
 *   factor en esa misma entrada.
 *
 * No usa la base de los demás recorridos —que es la de demostración—: prepara
 * una en un directorio temporal y levanta su propio servidor sobre ella, en el
 * puerto 3101, con la compilación que haya.
 *
 *   npm run build
 *   node scripts/prueba-arranque.mjs
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import { cargarEntorno } from "./ayuda-sesion.mjs";
import { codigoPara, pasoActual } from "../src/lib/totp.ts";

cargarEntorno();

const PUERTO = 3101;
const BASE = `http://localhost:${PUERTO}`;
const carpeta = mkdtempSync(join(tmpdir(), "distrisel-arranque-"));
const RUTA = join(carpeta, "lanzamiento.db");
const RAIZ = resolve(new URL("..", import.meta.url).pathname);

const fallos = [];
const errores = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };
const leer = (ruta = RUTA) => new Database(ruta, { readonly: true });
const cuantas = (ruta) => { const d = leer(ruta); const x = d.prepare("SELECT COUNT(*) AS n FROM users").get().n; d.close(); return x; };
const nodo = (args, env = {}, cwd = RAIZ) =>
  spawnSync(process.execPath, args, { cwd, encoding: "utf8", env: { ...process.env, NODE_ENV: "production", ...env } });

/* ============================================================ la base === */
console.log("\nLa base de lanzamiento");

const preparar = nodo(["scripts/produccion.mjs"], { DATABASE_PATH: RUTA });
ok(preparar.status === 0, "se prepara la base como para publicar");
ok(cuantas(RUTA) === 0, "sin ninguna cuenta: ni «admin» ni ninguna de la demostración");
{
  // Nada de la demostración: solo el contenido tiene filas, y cualquier tabla
  // nueva que llene alguien sin que la base de lanzamiento lo sepa salta aquí.
  const CONTENIDO = new Set(["products", "faqs", "respuestas_predefinidas", "equipment_photos", "settings"]);
  const db = leer();
  const conFilas = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all()
    .map((t) => t.name)
    .filter((t) => !CONTENIDO.has(t) && db.prepare(`SELECT COUNT(*) AS n FROM "${t}"`).get().n > 0);
  const vacias = [...CONTENIDO].filter((t) => db.prepare(`SELECT COUNT(*) AS n FROM "${t}"`).get().n === 0);
  const usadas = db.prepare("SELECT COUNT(*) AS n FROM respuestas_predefinidas WHERE usos <> 0").get().n;
  db.close();
  ok(conFilas.length === 0, `ninguna tabla trae datos de muestra (${conFilas.join(", ") || "todas vacías salvo el contenido"})`);
  ok(vacias.length === 0, `y el contenido está entero: catálogo, preguntas, predefinidas, fotos y ajustes${vacias.length ? " (faltan " + vacias.join(", ") + ")" : ""}`);
  ok(usadas === 0, "las respuestas predefinidas, sin los usos inventados de la demostración");
}
{
  const otra = join(carpeta, "demo-en-produccion.db");
  const r = nodo(["scripts/seed.ts"], { DATABASE_PATH: otra, PERMITIR_DEMO: "1" });
  ok(r.status !== 0 && (!existsSync(otra) || cuantas(otra) === 0),
     "la siembra de demostración se niega en producción, también con PERMITIR_DEMO");
}

/* ===================================================== el contenedor === */
console.log("\nEl arranque del contenedor");
{
  const volumen = join(carpeta, "volumen");
  mkdirSync(volumen, { recursive: true });
  const base = join(volumen, "distrisel.db");
  const arrancar = (extra = {}) =>
    spawnSync("sh", ["docker-entrypoint.sh", "true"], {
      cwd: RAIZ,
      encoding: "utf8",
      env: { ...process.env, NODE_ENV: "production", DATABASE_PATH: base, SESSION_SECRET: "", ...extra },
    });
  // Un ADMIN_EMAIL que se quedó en el entorno de una versión anterior.
  const legado = { ADMIN_EMAIL: "jefe@distrisel.example", ADMIN_NAME: "Jefe" };
  const primera = arrancar(legado);
  ok(primera.status === 0 && existsSync(base) && cuantas(base) === 0,
     "al estrenar la base no crea ninguna cuenta, aunque ADMIN_EMAIL siga definida");
  ok(/no hay ningún administrador/i.test(primera.stdout) && /usuarios\.mjs crear/.test(primera.stdout),
     "y dice cómo crear el primer administrador desde la consola");
  const segunda = arrancar(legado);
  ok(segunda.status === 0 && cuantas(base) === 0, "ni al reiniciar: arrancar otra vez no crea cuentas");
  const clave = join(volumen, "session-secret");
  ok(existsSync(clave) && (statSync(clave).mode & 0o077) === 0,
     "sin .env genera la clave de sesión en el volumen, legible solo por su dueño");

  // La consola encuentra esa misma clave en el volumen…
  const conVolumen = nodo([join(RAIZ, "scripts/usuarios.mjs"), "listar"], { DATABASE_PATH: base, SESSION_SECRET: "" }, volumen);
  ok(conVolumen.status === 0, "una orden de consola usa la clave del volumen sin que se la pasen");
  // …y sin ninguna clave, en producción, no escribe nada.
  const sinClaveDir = join(carpeta, "sin-clave");
  const huerfana = join(sinClaveDir, "distrisel.db");
  nodo(["scripts/produccion.mjs"], { DATABASE_PATH: huerfana, SESSION_SECRET: "x".repeat(40) });
  const sinClave = nodo(
    [join(RAIZ, "scripts/usuarios.mjs"), "crear", "nadie@distrisel.example", "Nadie", "admin"],
    { DATABASE_PATH: huerfana, SESSION_SECRET: "" },
    sinClaveDir,
  );
  ok(sinClave.status !== 0 && /SESSION_SECRET/.test(sinClave.stderr) && cuantas(huerfana) === 0,
     "sin clave en producción, la consola se niega antes de escribir: no usa la clave de desarrollo");
}

/* ======================================================== el servidor === */
const servidor = spawn("npx", ["next", "start", "-p", String(PUERTO)], {
  env: { ...process.env, DATABASE_PATH: RUTA, NODE_ENV: "production" },
  detached: true,
  stdio: "ignore",
});
const parar = () => { try { process.kill(-servidor.pid, "SIGTERM"); } catch { /* ya no está */ } };
process.on("exit", parar);
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(BASE + "/ingresar")).ok) break; } catch { /* aún no */ }
  await new Promise((r) => setTimeout(r, 500));
}

const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const esRecursoExterno = (t) => /ERR_CERT_AUTHORITY_INVALID|ERR_CONNECTION_RESET|fonts\.(googleapis|gstatic)/.test(t);
async function pestaña() {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errores.push("pageerror: " + e.message));
  p.on("console", (m) => { if (m.type() === "error" && !esRecursoExterno(m.text())) errores.push(m.text()); });
  return p;
}
async function entrar(p, usuario, clave) {
  await p.goto(BASE + "/ingresar");
  await p.fill('input[name="email"]', usuario);
  await p.fill('input[name="password"]', clave);
  await p.click('button[type="submit"]');
  await p.waitForTimeout(1300);
}

/* ============================================== el primer administrador */
console.log("\nEl primer administrador");

const intruso = await pestaña();
await entrar(intruso, "admin", "admin");
ok(intruso.url().includes("/ingresar") && (await intruso.innerText("body")).includes("incorrectos"),
   "«admin» / «admin» no entra: en producción no existe");

const crear = nodo(["scripts/usuarios.mjs", "crear", "gerencia@distrisel.example", "Gerencia Distrisel", "admin"], { DATABASE_PATH: RUTA });
const provisional = crear.stdout.match(/Contraseña provisional:\s+(\S+)/)?.[1] ?? "";
ok(crear.status === 0 && /^[A-Za-z2-9]{5}-[A-Za-z2-9]{5}-[A-Za-z2-9]{5}$/.test(provisional),
   "la consola crea el administrador y enseña una contraseña provisional, una sola vez");
{
  const db = leer();
  const fila = db.prepare("SELECT * FROM users WHERE email = 'gerencia@distrisel.example'").get();
  const anotado = db.prepare("SELECT * FROM audit_log WHERE action = 'user.creado'").get();
  db.close();
  ok(fila?.role === "admin" && fila.password_hash.startsWith("$2") && bcrypt.compareSync(provisional, fila.password_hash) &&
     !fila.password_hash.includes(provisional),
     "guardada como hash bcrypt, nunca en claro");
  ok(fila?.debe_cambiar_contrasena === 1 && Boolean(fila.segundo_factor_plazo_hasta) &&
     new Date(fila.segundo_factor_plazo_hasta.replace(" ", "T") + "Z") < new Date(),
     "obligada a cambiarla, y sin días de plazo para el segundo factor");
  ok(Boolean(anotado?.sello), "y queda en la bitácora, sellada");
}

const p = await pestaña();
await entrar(p, "gerencia@distrisel.example", provisional);
ok(p.url().includes("/seguridad"), `con la provisional entra directo a la pantalla de seguridad (${new URL(p.url()).pathname})`);
await p.goto(BASE + "/admin/usuarios");
await p.waitForTimeout(500);
ok(!p.url().includes("/admin/usuarios"), "y no pasa al panel sin cambiar la contraseña");

await p.goto(BASE + "/portal/seguridad");
await p.fill('input[name="current"]', provisional);
await p.fill('input[name="next"]', "MiClaveDeAdministrador2026");
await p.fill('input[name="confirm"]', "MiClaveDeAdministrador2026");
await p.click('form:has(input[name="current"]) button[type="submit"]');
await p.waitForTimeout(1300);
await p.goto(BASE + "/admin/usuarios");
await p.waitForTimeout(500);
ok(!p.url().includes("/admin/usuarios"), "ni sin activar la verificación en dos pasos");

await p.goto(BASE + "/portal/seguridad");
await p.click('button:has-text("Activar la aplicación de autenticación")');
await p.waitForSelector("#codigo-enrolamiento", { timeout: 15000 });
const secreto = (await p.locator("#contenido p.font-mono").first().innerText()).replace(/\s/g, "");
await p.fill("#codigo-enrolamiento", codigoPara(secreto, pasoActual()));
await p.click('button:has-text("Activar verificación")');
await p.waitForTimeout(1500);
await p.goto(BASE + "/admin");
await p.waitForTimeout(500);
ok(new URL(p.url()).pathname === "/admin", "con las dos cosas hechas, llega al panel");
ok(await p.locator("[data-aviso-arranque]").count() === 0, "sin ninguna banda de cuenta de arranque: no la hay");

/* ============================================== el equipo recordado === */
console.log("\nEl equipo recordado deja de valer");

// El mismo código no vale dos veces: cada entrada espera al paso siguiente.
let ultimoPaso = pasoActual();
async function codigoNuevo(clave) {
  let paso = pasoActual();
  while (paso <= ultimoPaso) { await new Promise((r) => setTimeout(r, 1000)); paso = pasoActual(); }
  ultimoPaso = paso;
  return codigoPara(clave, paso);
}
const salir = () => p.context().clearCookies({ name: "distrisel_session" });
async function entrarRecordando(clave, secretoActual) {
  await p.goto(BASE + "/ingresar");
  await p.fill('input[name="email"]', "gerencia@distrisel.example");
  await p.fill('input[name="password"]', clave);
  await p.check('input[name="recordar"]');
  await p.click('button[type="submit"]');
  await p.waitForTimeout(1300);
  await p.fill("#codigo", await codigoNuevo(secretoActual));
  await p.click('button:has-text("Verificar")');
  await p.waitForTimeout(1300);
}
const pideCodigo = () => p.url().includes("/ingresar/codigo");

await salir();
await entrarRecordando("MiClaveDeAdministrador2026", secreto);
await salir();
await entrar(p, "gerencia@distrisel.example", "MiClaveDeAdministrador2026");
ok(!pideCodigo(), `con el equipo recordado basta la contraseña (${new URL(p.url()).pathname})`);

await p.goto(BASE + "/portal/seguridad");
await p.fill('input[name="current"]', "MiClaveDeAdministrador2026");
await p.fill('input[name="next"]', "OtraClaveDeGerencia2026");
await p.fill('input[name="confirm"]', "OtraClaveDeGerencia2026");
await p.click('form:has(input[name="current"]) button[type="submit"]');
await p.waitForTimeout(1300);
await salir();
await entrar(p, "gerencia@distrisel.example", "OtraClaveDeGerencia2026");
ok(pideCodigo(), "cambiar la contraseña deja de recordarlo: vuelve a pedir el código");

// Se recuerda otra vez, y se reinicia el segundo factor desde la consola.
await p.fill("#codigo", await codigoNuevo(secreto));
await p.click('button:has-text("Verificar")');
await p.waitForTimeout(1300);
await salir();
await entrarRecordando("OtraClaveDeGerencia2026", secreto);
const reinicio = nodo(["scripts/segundo-factor.mjs", "reiniciar", "gerencia@distrisel.example"], { DATABASE_PATH: RUTA });
ok(reinicio.status === 0, "la consola reinicia el segundo factor de quien perdió el teléfono");
await salir();
await entrar(p, "gerencia@distrisel.example", "OtraClaveDeGerencia2026");
await p.goto(BASE + "/portal/seguridad");
await p.click('button:has-text("Activar la aplicación de autenticación")');
await p.waitForSelector("#codigo-enrolamiento", { timeout: 15000 });
const secretoNuevo = (await p.locator("#contenido p.font-mono").first().innerText()).replace(/\s/g, "");
await p.fill("#codigo-enrolamiento", await codigoNuevo(secretoNuevo));
await p.click('button:has-text("Activar verificación")');
await p.waitForTimeout(1500);
await salir();
await entrar(p, "gerencia@distrisel.example", "OtraClaveDeGerencia2026");
ok(pideCodigo(), "y el equipo recordado antes del reinicio no se salta la aplicación nueva");

const repetir = nodo(["scripts/produccion.mjs"], { DATABASE_PATH: RUTA });
ok(repetir.status !== 0 && cuantas(RUTA) === 1,
   "y preparar la base otra vez se niega: se llevaría el administrador real");

await navegador.close();
parar();
rmSync(carpeta, { recursive: true, force: true });

console.log(`\n${n - fallos.length}/${n} comprobaciones correctas`);
if (errores.length) {
  console.log("\nErrores de consola:");
  for (const e of [...new Set(errores)]) console.log("  ·", e);
}
if (fallos.length) { console.log("\nFallan:", fallos.join(" | ")); process.exit(1); }
if (errores.length) process.exit(2);
