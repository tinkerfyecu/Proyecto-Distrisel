/**
 * La cuenta de arranque «admin» / «admin», de punta a punta, sobre una base
 * preparada como para publicar.
 *
 * No usa la base de los demás recorridos —que es la de demostración—: prepara
 * una con `scripts/produccion.mjs` en un directorio temporal y levanta su propio
 * servidor sobre ella, en el puerto 3101, con la compilación que haya.
 *
 *   npm run build
 *   node scripts/prueba-arranque.mjs
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

const fallos = [];
const errores = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };

/* ============================================================ la base === */
console.log("\nLa base de lanzamiento");

const preparar = spawnSync(process.execPath, ["scripts/produccion.mjs"], {
  env: { ...process.env, DATABASE_PATH: RUTA, NODE_ENV: "production" },
  encoding: "utf8",
});
ok(preparar.status === 0, "se prepara la base como para publicar");

const leer = () => new Database(RUTA, { readonly: true });
{
  const db = leer();
  const cuentas = db.prepare("SELECT * FROM users").all();
  db.close();
  const admin = cuentas[0];
  ok(cuentas.length === 1 && admin.email === "admin" && admin.role === "admin" && admin.cuenta_arranque === 1,
     "queda una sola cuenta: «admin», administradora y marcada como de arranque");
  ok(bcrypt.compareSync("admin", admin.password_hash) && admin.password_hash.startsWith("$2"),
     "con la contraseña «admin», guardada como hash");
  ok(admin.debe_cambiar_contrasena === 1, "obligada a cambiar la contraseña al entrar");
  ok(Boolean(admin.segundo_factor_plazo_hasta) && new Date(admin.segundo_factor_plazo_hasta.replace(" ", "T") + "Z") < new Date(),
     "y sin días de plazo para el segundo factor");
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

/* ===================================================== la primera vez === */
console.log("\nLa primera entrada");

const p = await pestaña();
await entrar(p, "admin", "admin");
ok(p.url().includes("/seguridad"), `«admin» / «admin» entra, directo a la pantalla de seguridad (${new URL(p.url()).pathname})`);
await p.goto(BASE + "/admin/usuarios");
await p.waitForTimeout(500);
ok(!p.url().includes("/admin/usuarios"), "y no pasa al panel sin cambiar la contraseña");

await p.goto(BASE + "/portal/seguridad");
await p.fill('input[name="current"]', "admin");
await p.fill('input[name="next"]', "MiClaveDeAdministrador2026");
await p.fill('input[name="confirm"]', "MiClaveDeAdministrador2026");
await p.click('form:has(input[name="current"]) button[type="submit"]');
await p.waitForTimeout(1300);
{
  const db = leer();
  const fila = db.prepare("SELECT * FROM users WHERE email = 'admin'").get();
  db.close();
  ok(fila.debe_cambiar_contrasena === 0 && !bcrypt.compareSync("admin", fila.password_hash),
     "al elegir una propia, «admin» deja de ser la contraseña");
}

await p.goto(BASE + "/admin/usuarios");
await p.waitForTimeout(500);
ok(!p.url().includes("/admin/usuarios"), "y tampoco pasa sin activar la verificación en dos pasos");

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
const banda = await p.locator("[data-aviso-arranque]").innerText().catch(() => "");
ok(banda.includes("sigue activa") && banda.includes("Cree primero su propio administrador"),
   "donde una banda recuerda que la cuenta de arranque sigue ahí");
ok(await p.locator('[data-aviso-arranque] button:has-text("Eliminar")').count() === 0,
   "sin dejar borrarla mientras sea el único administrador");

const otro = await pestaña();
await entrar(otro, "admin", "admin");
ok(otro.url().includes("/ingresar") && (await otro.innerText("body")).includes("incorrectos"),
   "desde otro navegador, «admin» / «admin» ya no entra");

/* ===================================================== y después, fuera */
console.log("\nBorrarla");

await p.goto(BASE + "/admin/usuarios");
await p.click('button:has-text("Crear cuenta interna")');
await p.fill('input[name="name"]', "Gerencia Distrisel");
await p.fill('input[name="email"]', "gerencia@distrisel.com.ec");
await p.selectOption('select[name="role"]', "admin");
await p.click('button:has-text("Crear cuenta")');
await p.waitForTimeout(1300);
ok(/^[A-Za-z2-9]{5}-[A-Za-z2-9]{5}-[A-Za-z2-9]{4}$/.test(await p.locator("#contenido code").first().innerText().catch(() => "")),
   "crea su propio administrador, con contraseña provisional");

await p.goto(BASE + "/admin");
await p.waitForTimeout(400);
ok(await p.locator('[data-aviso-arranque] button:has-text("Eliminar la cuenta de arranque")').count() === 1,
   "y entonces la banda ofrece borrar la de arranque");
await p.click('[data-aviso-arranque] button:has-text("Eliminar la cuenta de arranque")');
await p.waitForTimeout(1500);
ok(new URL(p.url()).pathname === "/ingresar", "borrarla desde ella misma cierra la sesión");
{
  const db = leer();
  const queda = db.prepare("SELECT COUNT(*) AS n FROM users WHERE email = 'admin' OR cuenta_arranque = 1").get().n;
  const propio = db.prepare("SELECT status FROM users WHERE email = 'gerencia@distrisel.com.ec'").get();
  const anotado = db.prepare("SELECT * FROM audit_log WHERE action = 'usuario.arranque_eliminado'").get();
  db.close();
  ok(queda === 0, "la cuenta «admin» ya no existe");
  ok(propio?.status === "active", "y el administrador propio sigue ahí");
  ok(Boolean(anotado), "queda en la bitácora");
}
await entrar(otro, "admin", "MiClaveDeAdministrador2026");
ok(otro.url().includes("/ingresar"), "y con ninguna contraseña se vuelve a entrar como «admin»");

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
