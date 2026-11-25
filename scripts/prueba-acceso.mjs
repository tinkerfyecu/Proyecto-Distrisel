/**
 * Formas de entrar: con el correo o con un nombre de usuario —la misma
 * contraseña—, y el segundo paso con una llave de acceso (passkey).
 *
 * Las llaves se prueban con el autenticador virtual de Chromium, que hace de
 * lector de huellas: crea la llave, la guarda y firma cuando se le pide, igual
 * que un teléfono. Así se recorre la ceremonia entera, navegador incluido.
 *
 *   npm run db:reset && npm run build && PORT=3100 npm start
 *   node scripts/prueba-acceso.mjs
 */
import { spawnSync } from "node:child_process";
import { chromium } from "playwright";
import Database from "better-sqlite3";
import { cargarEntorno } from "./ayuda-sesion.mjs";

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
let ipSiguiente = 10;
/** Cada pestaña con su propia dirección, para no compartir el cajón del límite por red. */
async function pestaña() {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 1000 } });
  const p = await ctx.newPage();
  await p.setExtraHTTPHeaders({ "x-forwarded-for": `198.51.100.${ipSiguiente++}` });
  p.on("pageerror", (e) => errores.push("pageerror: " + e.message));
  p.on("console", (m) => {
    // El navegador avisa en la consola cuando se cancela el diálogo de la llave:
    // es lo que se prueba a propósito, no un error.
    if (m.type() === "error" && !esRecursoExterno(m.text()) && !/NotAllowedError|webauthn/i.test(m.text())) {
      errores.push(m.text());
    }
  });
  return p;
}

async function entrar(p, quien, clave) {
  await p.context().clearCookies();
  await p.goto(BASE + "/ingresar");
  await p.fill('input[name="email"]', quien);
  await p.fill('input[name="password"]', clave);
  await p.click('form button[type="submit"]');
  await p.waitForTimeout(1300);
}
const ruta = (p) => new URL(p.url()).pathname;

/** Un lector de huellas virtual para esta pestaña. */
async function autenticadorVirtual(p) {
  const cdp = await p.context().newCDPSession(p);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return { cdp, authenticatorId };
}

/* ======================================================= nombre de usuario */
console.log("\nNombre de usuario");

const maria = await pestaña();
await entrar(maria, "cliente@navieraguayas.com", "Cliente2026!");
await maria.goto(BASE + "/cuenta/seguridad");
await maria.fill("#usuario", "Maria.Vera");
await maria.click('form[data-usuario-form] button[type="submit"]');
await maria.waitForTimeout(1000);
ok(/puede entrar con «maria\.vera» o con su correo/.test(await maria.innerText("#contenido")),
   "una clienta elige su usuario y se le dice cómo queda");
ok(fila("SELECT usuario FROM users WHERE email = 'cliente@navieraguayas.com'")?.usuario === "maria.vera",
   "se guarda en minúsculas");

await entrar(maria, "maria.vera", "Cliente2026!");
ok(ruta(maria) === "/cuenta", `entra con el usuario y la misma contraseña (${ruta(maria)})`);
await entrar(maria, "MARIA.Vera", "Cliente2026!");
ok(ruta(maria) === "/cuenta", "sin importar mayúsculas");
await entrar(maria, "maria.vera", "NoEsLaClave1");
ok(ruta(maria) === "/ingresar" && /Correo, usuario o contraseña incorrectos/.test(await maria.innerText("body")),
   "con otra contraseña no entra, y el mensaje no dice qué falló");
await entrar(maria, "cliente@navieraguayas.com", "Cliente2026!");
ok(ruta(maria) === "/cuenta", "el correo sigue sirviendo");

// Lo que no se puede elegir.
const jorge = await pestaña();
await entrar(jorge, "compras@cementoslitoral.com", "Cliente2026!");
async function probarUsuario(valor) {
  await jorge.goto(BASE + "/cuenta/seguridad");
  await jorge.fill("#usuario", valor);
  // Sin la validación del navegador, para ver lo que dice el servidor.
  await jorge.evaluate(() => document.querySelector("#usuario")?.removeAttribute("pattern"));
  await jorge.click('form[data-usuario-form] button[type="submit"]');
  await jorge.waitForTimeout(900);
  return jorge.innerText("form[data-usuario-form]");
}
ok(/ya lo tiene otra cuenta/.test(await probarUsuario("MARIA.VERA")), "no se puede repetir el de otra cuenta");
ok(/reservado/.test(await probarUsuario("admin")), "ni «admin», que es el de la cuenta de arranque");
ok(/reservado/.test(await probarUsuario("soporte")), "ni nombres que suenan a la empresa");
ok(/«@»/.test(await probarUsuario("jorge@otro")), "ni nada con «@», que es cosa del correo");
ok(/Entre 3 y 30/.test(await probarUsuario("jo")), "ni de menos de tres caracteres");
ok(fila("SELECT usuario FROM users WHERE email = 'compras@cementoslitoral.com'")?.usuario === null,
   "y ninguno de esos se guardó");
ok((await jorge.inputValue("#usuario")) === "jo", "el formulario conserva lo escrito al volver con el error");

// El límite cuenta por cuenta, no por lo escrito: alternar no da más intentos.
const intruso = await pestaña();
for (let i = 0; i < 3; i++) await entrar(intruso, "maria.vera", `mala-${i}`);
for (let i = 0; i < 2; i++) await entrar(intruso, "cliente@navieraguayas.com", `mala-${i}`);
await entrar(intruso, "maria.vera", "Cliente2026!");
ok(/Demasiados intentos/.test(await intruso.innerText("body")) && ruta(intruso) === "/ingresar",
   "cinco fallos repartidos entre correo y usuario bloquean la cuenta igual");
escribir("DELETE FROM intentos_ingreso");

// Quitarlo.
await maria.goto(BASE + "/cuenta/seguridad");
await maria.fill("#usuario", "");
await maria.click('form[data-usuario-form] button[type="submit"]');
await maria.waitForTimeout(900);
ok(fila("SELECT usuario FROM users WHERE email = 'cliente@navieraguayas.com'")?.usuario === null,
   "vaciarlo lo quita");
await entrar(maria, "maria.vera", "Cliente2026!");
ok(ruta(maria) === "/ingresar", "y el usuario viejo ya no abre nada");

/* ======================================================= llaves de acceso */
console.log("\nLlave de acceso de un cliente");

const cli = await pestaña();
const { cdp, authenticatorId } = await autenticadorVirtual(cli);
await entrar(cli, "compras@cementoslitoral.com", "Cliente2026!");
await cli.goto(BASE + "/cuenta/seguridad");
ok(await cli.locator("[data-recomendar-ambos]").count() === 1, "la pantalla recomienda usar las dos formas");
await cli.fill("#nombre-llave", "Teléfono de Jorge");
await cli.click('button:has-text("Añadir llave de acceso")');
await cli.waitForSelector("[data-codigos-respaldo]", { timeout: 15000 });
const codigos = await cli.locator("[data-codigos-respaldo] li").allInnerTexts();
const idJorge = fila("SELECT id FROM users WHERE email = 'compras@cementoslitoral.com'").id;
const llave = fila("SELECT * FROM llaves_acceso WHERE user_id = ?", idJorge);
ok(llave?.nombre === "Teléfono de Jorge" && llave.clave_publica?.length > 30,
   "el navegador crea la llave y se guarda su clave pública, con el nombre elegido");
ok(codigos.length === 8, `como era su primer segundo factor, recibe ocho códigos de respaldo (${codigos.length})`);
const { credentials } = await cdp.send("WebAuthn.getCredentials", { authenticatorId });
ok(credentials.length === 1 && credentials[0].rpId === "localhost",
   "la llave queda en el dispositivo, atada a este sitio");
await cli.reload();
ok((await cli.locator('[data-llave="Teléfono de Jorge"]').count()) === 1
   && (await cli.locator("[data-recomendar-2fa]").count()) === 0,
   "aparece en su lista, y la pantalla deja de recomendarle activar algo");

await entrar(cli, "compras@cementoslitoral.com", "Cliente2026!");
ok(ruta(cli) === "/ingresar/codigo", `con la llave, la contraseña sola ya no abre la cuenta (${ruta(cli)})`);
ok(await cli.locator('button:has-text("Usar mi llave de acceso")').count() === 1
   && /Código de respaldo/.test(await cli.innerText("form")),
   "el segundo paso ofrece la llave, y un código de respaldo por si no la tiene");
await cli.click('button:has-text("Usar mi llave de acceso")');
await cli.waitForURL((u) => !u.pathname.startsWith("/ingresar"), { timeout: 15000 }).catch(() => {});
ok(ruta(cli) === "/cuenta", `con la llave entra (${ruta(cli)})`);
const usada = fila("SELECT usada, contador FROM llaves_acceso WHERE id = ?", llave.id);
ok(Boolean(usada?.usada), "y queda anotado cuándo se usó");
ok(/llave de acceso «Teléfono de Jorge»/.test(
     fila("SELECT detail FROM audit_log WHERE action = 'session.2fa_ok' ORDER BY id DESC LIMIT 1")?.detail ?? ""),
   "la bitácora dice con qué llave entró");

// Sin la llave en el dispositivo no hay manera: se quita del lector virtual.
await cdp.send("WebAuthn.removeCredential", { authenticatorId, credentialId: credentials[0].credentialId });
await entrar(cli, "compras@cementoslitoral.com", "Cliente2026!");
await cli.click('button:has-text("Usar mi llave de acceso")');
await cli.waitForTimeout(2500);
ok(ruta(cli) === "/ingresar/codigo" && /Se canceló|no está en este dispositivo/.test(await cli.innerText("[data-llave-ingreso]")),
   `sin la llave en el dispositivo se queda en el segundo paso, y se le dice por qué (${ruta(cli)})`);

// El código de respaldo es la salida.
await cli.fill("#codigo", "AAAAA-AAAAA");
await cli.click('button:has-text("Verificar")');
await cli.waitForTimeout(1200);
ok(ruta(cli) === "/ingresar/codigo" && /no es válido/.test(await cli.innerText("body")), "un código de respaldo inventado no entra");
await cli.fill("#codigo", codigos[0]);
await cli.click('button:has-text("Verificar")');
await cli.waitForTimeout(1500);
ok(ruta(cli) === "/cuenta", `uno de los suyos, sí (${ruta(cli)})`);
ok(fila("SELECT COUNT(*) AS n FROM totp_recuperacion WHERE user_id = ? AND usado_en IS NOT NULL", idJorge).n === 1,
   "y queda gastado");

// Cinco fallos con códigos de respaldo cierran también, aunque no tenga la aplicación.
await entrar(cli, "compras@cementoslitoral.com", "Cliente2026!");
// Cada código de respaldo equivocado se compara con bcrypt contra los ocho
// guardados: tarda. Se espera a cada respuesta, o se teclearía el siguiente
// antes de que el anterior contara.
for (let i = 0; i < 5; i++) {
  await cli.fill("#codigo", `BBBBB-BBBB${i}`);
  await Promise.all([
    cli.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/ingresar/codigo"),
    cli.click('button:has-text("Verificar")'),
  ]);
  await cli.waitForTimeout(200);
}
await cli.fill("#codigo", codigos[1]);
await cli.click('button:has-text("Verificar")');
await cli.waitForTimeout(1200);
ok(/Demasiados intentos/.test(await cli.innerText("body")) && ruta(cli) === "/ingresar/codigo",
   "cinco códigos equivocados bloquean un rato, también el bueno");
escribir("DELETE FROM intentos_ingreso");

// Quitar la única llave de un cliente apaga la verificación (y sus códigos).
await cli.context().clearCookies();
await entrar(cli, "compras@cementoslitoral.com", "Cliente2026!");
await cli.fill("#codigo", codigos[2]);
await cli.click('button:has-text("Verificar")');
await cli.waitForTimeout(1300);
await cli.goto(BASE + "/cuenta/seguridad");
await cli.click('[data-llave="Teléfono de Jorge"] button:has-text("Quitar")');
await cli.waitForTimeout(1200);
ok(fila("SELECT COUNT(*) AS n FROM llaves_acceso WHERE user_id = ?", idJorge).n === 0
   && fila("SELECT COUNT(*) AS n FROM totp_recuperacion WHERE user_id = ?", idJorge).n === 0,
   "quitar su única llave la borra, y con ella los códigos que ya no respaldan nada");
await entrar(cli, "compras@cementoslitoral.com", "Cliente2026!");
ok(ruta(cli) === "/cuenta", "y vuelve a entrar con la contraseña sola, como cualquier cliente sin verificación");

/* ================================================== llave del personal === */
console.log("\nLlave de acceso del personal");

const emp = await pestaña();
await autenticadorVirtual(emp);
await entrar(emp, "soporte@distrisel.com.ec", "Soporte2026!");
ok(ruta(emp) === "/portal", `el personal entra con plazo para activar (${ruta(emp)})`);
await emp.goto(BASE + "/portal/seguridad");
await emp.click('button:has-text("Añadir llave de acceso")');
await emp.waitForSelector("[data-codigos-respaldo]", { timeout: 15000 });
const idSoporte = fila("SELECT id FROM users WHERE email = 'soporte@distrisel.com.ec'").id;
ok(fila("SELECT COUNT(*) AS n FROM llaves_acceso WHERE user_id = ?", idSoporte).n === 1,
   "una empleada elige la llave en lugar de la aplicación");
await emp.reload();
ok(await emp.locator('[data-metodo="llaves"] button:has-text("Quitar")').count() === 0,
   "y como es su único método y le es obligatorio, no puede quitarla");
ok(await emp.locator("[data-aviso-2fa]").count() === 0, "la banda del plazo desaparece: ya cumple");

// Con el plazo vencido, la llave basta para pasar el muro.
escribir("UPDATE users SET segundo_factor_plazo_hasta = datetime('now', '-1 day') WHERE id = ?", idSoporte);
await entrar(emp, "soporte@distrisel.com.ec", "Soporte2026!");
await emp.click('button:has-text("Usar mi llave de acceso")');
await emp.waitForURL((u) => !u.pathname.startsWith("/ingresar"), { timeout: 15000 }).catch(() => {});
ok(ruta(emp) === "/portal", `con el plazo vencido, la llave cumple la obligación (${ruta(emp)})`);

// Administración: el reinicio de la verificación borra también las llaves.
const r = spawnSync(process.execPath, ["scripts/segundo-factor.mjs", "reiniciar", "soporte@distrisel.com.ec"], {
  env: { ...process.env, DATABASE_PATH: RUTA }, encoding: "utf8",
});
ok(r.status === 0 && fila("SELECT COUNT(*) AS n FROM llaves_acceso WHERE user_id = ?", idSoporte).n === 0,
   "«npm run 2fa reiniciar» borra también sus llaves, para quien pierde el teléfono");

/* ============================================ en el panel de administración */
const adm = await pestaña();
await autenticadorVirtual(adm);
await entrar(adm, "ventas@distrisel.com.ec", "Ventas2026!");
await adm.goto(BASE + "/portal/seguridad");
await adm.click('button:has-text("Añadir llave de acceso")');
await adm.waitForSelector("[data-codigos-respaldo]", { timeout: 15000 });
await adm.click('button:has-text("Activar la aplicación de autenticación")');
await adm.waitForTimeout(800);
ok(await adm.locator("#codigo-enrolamiento").count() === 1, "con la llave puesta, también puede activar la aplicación: las dos");

await navegador.close();

console.log(`\n${n - fallos.length}/${n} comprobaciones correctas`);
if (errores.length) {
  console.log("\nErrores de consola:");
  for (const e of [...new Set(errores)]) console.log("  ·", e);
}
if (fallos.length) { console.log("\nFallan:", fallos.join(" | ")); process.exit(1); }
if (errores.length) process.exit(2);
