/**
 * Lo que blinda la plataforma por encima de lo básico: freno a los
 * formularios públicos, confirmar la identidad antes de lo que no tiene vuelta
 * atrás, y la bitácora sellada.
 *
 *   npm run db:reset && npm run build && PORT=3100 npm start
 *   node scripts/prueba-blindaje.mjs
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { SignJWT } from "jose";
import Database from "better-sqlite3";
import { cargarEntorno, entrarAlPortal } from "./ayuda-sesion.mjs";

cargarEntorno();

const BASE = process.env.BASE || "http://localhost:3100";
const RUTA = process.env.DB || "data/distrisel.db";
const fallos = [];
const errores = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };
const fila = (sql, ...p) => {
  const db = new Database(RUTA, { readonly: true });
  try { return db.prepare(sql).get(...p); } finally { db.close(); }
};
const escribir = (sql, ...p) => {
  const db = new Database(RUTA);
  try { return db.prepare(sql).run(...p); } finally { db.close(); }
};

const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const esRecursoExterno = (t) => /ERR_CERT_AUTHORITY_INVALID|ERR_CONNECTION_RESET|fonts\.(googleapis|gstatic)/.test(t);
async function pestaña(ip) {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 1000 } });
  const p = await ctx.newPage();
  // La dirección de red inventada solo para las peticiones a la plataforma: el
  // mapa de OpenStreetMap del contacto rechaza una cabecera que no espera.
  if (ip) {
    await p.route(`${BASE}/**`, (r) =>
      r.continue({ headers: { ...r.request().headers(), "x-forwarded-for": ip } }));
  }
  p.on("pageerror", (e) => errores.push("pageerror: " + e.message));
  p.on("console", (m) => { if (m.type() === "error" && !esRecursoExterno(m.text())) errores.push(m.text()); });
  return p;
}
const ruta = (p) => new URL(p.url()).pathname;

/* ================================================== formularios públicos */
console.log("\nFormularios públicos");

const bot = await pestaña("203.0.113.50");
async function registrar(correo, { trampa = false } = {}) {
  await bot.context().clearCookies();
  await bot.goto(BASE + "/registro");
  await bot.fill('input[name="name"]', "Prueba Automática");
  await bot.fill('input[name="email"]', correo);
  await bot.fill('input[name="company"]', "Empresa de Prueba S.A.");
  await bot.fill('input[name="ruc"]', "0990000000001");
  await bot.fill('input[name="phone"]', "042000000");
  await bot.fill('input[name="password"]', "UnaClaveLarga2026!");
  await bot.fill('input[name="confirm"]', "UnaClaveLarga2026!");
  await bot.check('input[name="aceptaPolitica"]');
  if (trampa) await bot.evaluate(() => { document.querySelector('input[name="website"]').value = "http://spam.example"; });
  await bot.click('form button[type="submit"]');
  await bot.waitForTimeout(1200);
  return bot.innerText("body");
}
const cuentas = () => fila("SELECT COUNT(*) AS n FROM users").n;

const antes = cuentas();
await registrar("robot@spam.example", { trampa: true });
ok(cuentas() === antes && !fila("SELECT id FROM users WHERE email = 'robot@spam.example'"),
   "un programa que rellena el campo trampa no crea ninguna cuenta");

// Probar correos para ver cuáles tienen cuenta también gasta la cuota.
for (let i = 0; i < 10; i++) await registrar("cliente@navieraguayas.com");
const once = await registrar("persona.nueva@empresa.example");
ok(/Demasiados envíos desde su red/.test(once) && !fila("SELECT id FROM users WHERE email = 'persona.nueva@empresa.example'"),
   "tras diez envíos desde la misma red en una hora, el registro se frena, aunque fueran correos ya registrados");
const otraRed = await pestaña("203.0.113.51");
await otraRed.goto(BASE + "/registro");
ok(await otraRed.locator('input[name="email"]').count() === 1, "otra red puede seguir registrándose");

async function contactar(p, { trampa = false } = {}) {
  await p.goto(BASE + "/contacto");
  await p.fill('input[name="name"]', "Prueba Automática");
  await p.fill('input[name="email"]', "prueba@empresa.example");
  await p.fill('textarea[name="message"]', "Quisiera una cotización de diésel para la flota, gracias.");
  await p.check('input[name="aceptaPolitica"]');
  if (trampa) await p.evaluate(() => { document.querySelector('input[name="website"]').value = "http://spam.example"; });
  await p.click('form button[type="submit"]');
  await p.waitForTimeout(900);
  return p.innerText("body");
}
// Cada mensaje de la web es un ticket del canal «contacto».
const mensajes = () => fila("SELECT COUNT(*) AS n FROM tickets WHERE canal = 'contacto'").n;
const contacto = await pestaña("203.0.113.60");
const mensajesAntes = mensajes();
await contactar(contacto, { trampa: true });
ok(mensajes() === mensajesAntes, "el formulario de contacto tampoco guarda lo que rellena un programa");
for (let i = 0; i < 20; i++) await contactar(contacto);
ok(mensajes() === mensajesAntes + 20, "veinte mensajes de una misma red pasan");
const veintiuno = await contactar(contacto);
ok(/Demasiados envíos desde su red/.test(veintiuno) && mensajes() === mensajesAntes + 20,
   "el vigésimo primero en la misma hora, no");

/* ========================================== confirmar antes de lo grave */
console.log("\nConfirmar la identidad antes de lo que no tiene vuelta atrás");

const adm = await pestaña("203.0.113.70");
await entrarAlPortal(adm, BASE, "admin@distrisel.com.ec", "Admin2026!");
const estadoDe = (correo) => fila("SELECT status FROM users WHERE email = ?", correo).status;
async function cambiarEstado(correo, nombre, estado) {
  await adm.goto(`${BASE}/admin/usuarios?q=${encodeURIComponent(correo)}`);
  await adm.selectOption(`select[aria-label="Estado de ${nombre}"]`, estado);
  await adm.click(`tr:has-text("${correo}") button:has-text("Guardar")`);
  await adm.waitForTimeout(1500);
}
await cambiarEstado("operaciones@pesqueramanta.com", "Carla Zambrano", "active");
ok(estadoDe("operaciones@pesqueramanta.com") === "active",
   "recién entrado, administración cambia una cuenta sin que se le pida nada más");

// Una sesión que empezó hace veinte minutos: como la de quien se levantó y la
// dejó abierta. Se firma con la clave del servidor, que el recorrido tiene.
const actual = (await adm.context().cookies()).find((c) => c.name === "distrisel_session");
const datos = JSON.parse(Buffer.from(actual.value.split(".")[1], "base64url").toString());
const clave = new TextEncoder().encode(process.env.SESSION_SECRET || "distrisel-clave-de-desarrollo-no-usar-en-produccion");
const ahora = Math.floor(Date.now() / 1000);
const vieja = await new SignJWT({ ...datos, ini: ahora - 20 * 60, act: ahora, conf: undefined })
  .setProtectedHeader({ alg: "HS256" }).setIssuedAt().setIssuer("distrisel").setAudience("distrisel-web")
  .setExpirationTime("30m").sign(clave);
await adm.context().addCookies([{ ...actual, value: vieja }]);

await cambiarEstado("operaciones@pesqueramanta.com", "Carla Zambrano", "suspended");
ok(ruta(adm) === "/confirmar" && estadoDe("operaciones@pesqueramanta.com") === "active",
   `con la sesión de hace veinte minutos, suspender una cuenta pide confirmar y no hace nada todavía (${ruta(adm)})`);
ok(new URL(adm.url()).searchParams.get("next")?.startsWith("/admin/usuarios"),
   "y recuerda de qué página venía");

await adm.fill("#password", "NoEsLaMia2026");
await adm.click('form button[type="submit"]');
await adm.waitForTimeout(1200);
ok(ruta(adm) === "/confirmar" && /no es correcta/.test(await adm.innerText("body")),
   "con otra contraseña no confirma");
await adm.fill("#password", "Admin2026!");
await adm.click('form button[type="submit"]');
await adm.waitForURL((u) => u.pathname.startsWith("/admin/usuarios"), { timeout: 10000 }).catch(() => {});
ok(ruta(adm) === "/admin/usuarios", `con la suya, vuelve a la página de la que venía (${ruta(adm)})`);
await cambiarEstado("operaciones@pesqueramanta.com", "Carla Zambrano", "suspended");
ok(estadoDe("operaciones@pesqueramanta.com") === "suspended", "y ahora la acción se hace");
ok(Boolean(fila("SELECT id FROM audit_log WHERE action = 'session.identidad_confirmada'")),
   "queda en la bitácora que confirmó su identidad");

// Cinco contraseñas equivocadas cierran también esta puerta.
await adm.context().addCookies([{ ...actual, value: vieja }]);
await adm.goto(BASE + "/confirmar?next=/admin");
for (let i = 0; i < 5; i++) {
  await adm.fill("#password", `mala-${i}`);
  await adm.click('form button[type="submit"]');
  await adm.waitForTimeout(700);
}
await adm.fill("#password", "Admin2026!");
await adm.click('form button[type="submit"]');
await adm.waitForTimeout(1000);
ok(ruta(adm) === "/confirmar" && /Demasiados intentos/.test(await adm.innerText("body")),
   "cinco fallos la cierran un rato, también para la buena: no sirve para adivinar la contraseña");
escribir("DELETE FROM intentos_ingreso");

/* Lo mismo con el segundo factor de uno mismo: con una sesión robada o un equipo
   sin bloquear no basta para quitarlo, cambiar los códigos de respaldo ni colar
   una llave de acceso o una aplicación propias. */
console.log("\nEl segundo factor propio, con una sesión vieja");
{
  // Las seis acciones, leídas del código: cada una lo exige en su propio cuerpo.
  const fuente = readFileSync("src/app/actions/seguridad.ts", "utf8");
  const ACCIONES = ["iniciarEnrolamientoAction", "desactivarAction", "opcionesLlaveAction",
                    "registrarLlaveAction", "quitarLlaveAction", "renovarCodigosAction"];
  const sinExigir = ACCIONES.filter((a) => {
    const i = fuente.indexOf(`export async function ${a}(`);
    const fin = fuente.indexOf("\nexport ", i + 1);
    return i < 0 || !fuente.slice(i, fin < 0 ? undefined : fin).includes("await exigirIdentidadReciente()");
  });
  ok(sinExigir.length === 0,
     `añadir o quitar un método y cambiar los códigos piden identidad reciente (${sinExigir.join(", ") || "las seis"})`);
}
const admId = fila("SELECT id FROM users WHERE email = 'admin@distrisel.com.ec'").id;
const retosDe = () => fila("SELECT COUNT(*) AS n FROM retos_llave WHERE user_id = ?", admId).n;
const enrolando = () => fila("SELECT COUNT(*) AS n FROM user_totp WHERE user_id = ?", admId).n;

await adm.context().addCookies([{ ...actual, value: vieja }]);
await adm.goto(BASE + "/portal/seguridad");
const antesRetos = retosDe();
await adm.click('button:has-text("Añadir llave de acceso")');
await adm.waitForURL((u) => u.pathname === "/confirmar", { timeout: 8000 }).catch(() => {});
ok(ruta(adm) === "/confirmar" && retosDe() === antesRetos,
   `con la sesión vieja, añadir una llave de acceso pide confirmar: ni se prepara el reto (${ruta(adm)})`);

await adm.goto(BASE + "/portal/seguridad");
const antesTotp = enrolando();
await adm.click('button:has-text("Activar la aplicación de autenticación")');
await adm.waitForURL((u) => u.pathname === "/confirmar", { timeout: 8000 }).catch(() => {});
ok(ruta(adm) === "/confirmar" && enrolando() === antesTotp,
   `y activar una aplicación de autenticación, también (${ruta(adm)})`);

// Con la sesión recién abierta se hace sin preguntar nada.
await adm.context().addCookies([{ ...actual }]);
await adm.goto(BASE + "/portal/seguridad");
await adm.click('button:has-text("Activar la aplicación de autenticación")');
await adm.waitForSelector("#codigo-enrolamiento", { timeout: 10000 }).catch(() => {});
ok(ruta(adm) === "/portal/seguridad" && (await adm.locator("#codigo-enrolamiento").count()) === 1,
   "recién entrado, se empieza sin que se pida nada más");

/* ==================================================== bitácora sellada === */
console.log("\nBitácora sellada");

await adm.context().addCookies([{ ...actual }]);
const ver = async () => {
  await adm.goto(BASE + "/admin");
  return adm.getAttribute("[data-bitacora]", "data-bitacora");
};
ok(await ver() === "integra", "con la base como se escribió, la bitácora dice que está íntegra");
ok(fila("SELECT COUNT(*) AS n FROM audit_log WHERE sello IS NULL").n === 0,
   "toda entrada lleva su sello, también la de la semilla");

const r = spawnSync(process.execPath, ["scripts/segundo-factor.mjs", "exigir", "personal"], {
  env: { ...process.env, DATABASE_PATH: RUTA }, encoding: "utf8",
});
ok(r.status === 0 && await ver() === "integra" && fila("SELECT sello FROM audit_log ORDER BY id DESC LIMIT 1").sello,
   "lo que anota la consola se sella con la misma clave y la cadena sigue entera");

const medio = fila("SELECT id, detail FROM audit_log ORDER BY id LIMIT 1 OFFSET 3");
escribir("UPDATE audit_log SET detail = 'nada que ver aquí' WHERE id = ?", medio.id);
ok(await ver() === "alterada" && new RegExp(`entrada n\\.º ${medio.id}\\b`).test(await adm.innerText("[data-bitacora]")),
   `cambiar a mano una entrada se detecta, y dice cuál (n.º ${medio.id})`);
escribir("UPDATE audit_log SET detail = ? WHERE id = ?", medio.detail, medio.id);
ok(await ver() === "integra", "devuelta a como estaba, vuelve a cuadrar");

const borrada = fila("SELECT * FROM audit_log ORDER BY id LIMIT 1 OFFSET 5");
escribir("DELETE FROM audit_log WHERE id = ?", borrada.id);
ok(await ver() === "alterada", "borrar una entrada del medio también se detecta");

// Rehacer el sello sin la clave del servidor no sirve: se intenta con otra.
const { createHmac } = await import("node:crypto");
escribir("DELETE FROM audit_log WHERE id > ?", borrada.id - 1);
const ultima = fila("SELECT * FROM audit_log ORDER BY id DESC LIMIT 1");
escribir("UPDATE audit_log SET detail = 'falsificada', sello = ? WHERE id = ?",
  createHmac("sha256", "otra-clave").update(ultima.detail).digest("hex"), ultima.id);
ok(await ver() === "alterada", "un sello rehecho sin la clave del servidor no cuadra");

await navegador.close();

console.log(`\n${n - fallos.length}/${n} comprobaciones correctas`);
if (errores.length) {
  console.log("\nErrores de consola:");
  for (const e of [...new Set(errores)]) console.log("  ·", e);
}
if (fallos.length) { console.log("\nFallan:", fallos.join(" | ")); process.exit(1); }
if (errores.length) process.exit(2);
