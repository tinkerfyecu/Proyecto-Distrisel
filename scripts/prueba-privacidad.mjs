/**
 * Protección de datos (LOPDP del Ecuador), de punta a punta contra el servidor
 * real y la base: lo que dice la política, los consentimientos, los derechos de
 * los titulares, la anonimización, los plazos de conservación y la oposición a
 * la medición de visitas.
 *
 *   npm run db:reset && PORT=3100 npm start
 *   node scripts/prueba-privacidad.mjs
 */
import { chromium } from "playwright";
import Database from "better-sqlite3";
import { cargarEntorno, entrarAlPortal } from "./ayuda-sesion.mjs";
import { CONSERVACION, DIAS_RESPUESTA, VERSION_POLITICA } from "../src/lib/privacidad.ts";

cargarEntorno();

const BASE = process.env.BASE || "http://localhost:3100";
const RUTA_BASE = process.env.DB || "data/distrisel.db";
const db = new Database(RUTA_BASE, { readonly: true });
const fila = (sql, ...p) => db.prepare(sql).get(...p);
const filas = (sql, ...p) => db.prepare(sql).all(...p);

const fallos = [];
const errores = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };

const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const esRecursoExterno = (t) => /ERR_CERT_AUTHORITY_INVALID|ERR_CONNECTION_RESET|fonts\.(googleapis|gstatic)/.test(t);
async function pestaña() {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errores.push("pageerror: " + e.message));
  p.on("console", (m) => { if (m.type() === "error" && !esRecursoExterno(m.text())) errores.push(m.text()); });
  return p;
}
async function entrarCliente(p, correo, clave = "Cliente2026!") {
  await p.goto(BASE + "/ingresar");
  await p.fill('input[name="email"]', correo);
  await p.fill('input[name="password"]', clave);
  await p.click('button[type="submit"]');
  await p.waitForTimeout(1300);
}
/** Quita el «required» del navegador: lo que se comprueba es el servidor. */
const sinRequired = (p) => p.evaluate(() => document.querySelectorAll("[required]").forEach((e) => e.removeAttribute("required")));

/* ============================================================ la política */
console.log("\nLa política (art. 12)");

const visitante = await pestaña();
await visitante.goto(BASE + "/politica-de-datos");
const politica = await visitante.innerText("[data-politica]");
const correoEmpresa = fila("SELECT value FROM settings WHERE key = 'email'").value;
const APARTADOS = [
  ["Quién trata sus datos", "responsable y delegado (núm. 8 y 9)"],
  ["Para qué los usamos y con qué base legal", "fines y base legal (núm. 1, 2 y 7)"],
  ["Qué hacemos con ellos", "tipos de tratamiento (núm. 3 y 5)"],
  ["Cuánto tiempo los conservamos", "conservación (núm. 4)"],
  ["A quién se los comunicamos", "transferencias (núm. 10)"],
  ["Si no nos da sus datos, o nos los da mal", "consecuencias (núm. 11 y 12)"],
  ["Su consentimiento, y cómo retirarlo", "revocar el consentimiento (núm. 13)"],
  ["Sus derechos, y cómo ejercerlos", "derechos y portabilidad (núm. 14 y 15)"],
  ["Dónde reclamar", "reclamos ante la Autoridad (núm. 16)"],
  ["Decisiones automatizadas", "decisiones automatizadas (núm. 17)"],
];
const faltan = APARTADOS.filter(([t]) => !politica.includes(t)).map(([, d]) => d);
ok(faltan.length === 0, `la política informa de todo lo que pide el art. 12 (${faltan.join(", ") || "completa"})`);
ok(politica.includes(correoEmpresa) && politica.includes("Superintendencia de Protección de Datos Personales"),
   "con el contacto del responsable y la autoridad ante la que reclamar");
ok(politica.includes(`Las páginas vistas del sitio: ${CONSERVACION.visitasMeses} meses`)
   && politica.includes(`${CONSERVACION.conversacionesMeses} meses`)
   && politica.includes(`plazo máximo de ${DIAS_RESPUESTA} días`),
   "los plazos que publica son los que aplica el código");
// La versión es la fecha del cambio, con «.2» si fue el segundo del día.
const [a, m, d] = VERSION_POLITICA.slice(0, 10).split("-");
const lineaVersion = await visitante.innerText("[data-version-politica]");
ok(lineaVersion.includes(VERSION_POLITICA) && lineaVersion.includes(String(Number(d))) && a.length === 4 && m.length === 2,
   `dice qué versión está vigente y desde cuándo (${VERSION_POLITICA})`);

/* ================================================== consentimientos === */
console.log("\nConsentimiento expreso (art. 8)");

const nuevo = await pestaña();
async function rellenarRegistro(p, correo) {
  await p.goto(BASE + "/registro");
  await p.fill('input[name="name"]', "Lucía Prueba Datos");
  await p.fill('input[name="company"]', "Transportes Prueba S.A.");
  await p.fill('input[name="ruc"]', "0999999999001");
  await p.fill('input[name="email"]', correo);
  await p.fill('input[name="phone"]', "0991231234");
  await p.selectOption('select[name="sector"]', { index: 1 });
  await p.fill('input[name="password"]', "ClaveDePrueba2026");
  await p.fill('input[name="confirm"]', "ClaveDePrueba2026");
}
await nuevo.goto(BASE + "/registro");
ok(!(await nuevo.locator('input[name="aceptaPolitica"]').isChecked())
   && !(await nuevo.locator('input[name="comunicaciones"]').isChecked()),
   "las casillas del registro llegan sin marcar");
await rellenarRegistro(nuevo, "lucia@transportesprueba.ec");
await sinRequired(nuevo);
await nuevo.click('button[type="submit"]');
await nuevo.waitForTimeout(1200);
ok(!fila("SELECT 1 FROM users WHERE email = 'lucia@transportesprueba.ec'")
   && (await nuevo.innerText("body")).includes("tiene que aceptar la política"),
   "sin aceptar la política no se crea la cuenta, aunque se salte el navegador");

await rellenarRegistro(nuevo, "lucia@transportesprueba.ec");
await nuevo.check('input[name="aceptaPolitica"]');
await nuevo.click('button[type="submit"]');
await nuevo.waitForURL("**/cuenta**", { timeout: 10000 });
const lucia = fila("SELECT * FROM users WHERE email = 'lucia@transportesprueba.ec'");
const consLucia = filas("SELECT finalidad, otorgado, version FROM consentimientos WHERE user_id = ?", lucia.id);
ok(consLucia.length === 1 && consLucia[0].finalidad === "cuenta" && consLucia[0].version === VERSION_POLITICA,
   "aceptándola, queda constancia: para qué y con qué versión de la política");
ok(fila("SELECT notify_marketing FROM preferences WHERE user_id = ?", lucia.id).notify_marketing === 0,
   "y sin marcar la otra casilla no recibe comunicaciones comerciales");

await nuevo.goto(BASE + "/cuenta/preferencias");
await nuevo.check('input[name="notifyMarketing"]');
await nuevo.click('button:has-text("Guardar preferencias")');
await nuevo.waitForTimeout(1000);
await nuevo.uncheck('input[name="notifyMarketing"]');
await nuevo.click('button:has-text("Guardar preferencias")');
await nuevo.waitForTimeout(1000);
const comunic = filas(
  "SELECT otorgado FROM consentimientos WHERE user_id = ? AND finalidad = 'comunicaciones' ORDER BY id", lucia.id,
).map((r) => r.otorgado);
ok(comunic.join(",") === "1,0", `dar y retirar las comunicaciones comerciales deja las dos constancias (${comunic.join(",")})`);

const contacto = await pestaña();
async function rellenarContacto(p) {
  await p.goto(BASE + "/contacto");
  await p.fill('input[name="name"]', "Andrés Contacto");
  await p.fill('input[name="email"]', "andres.contacto@ejemplo.ec");
  await p.fill('textarea[name="message"]', "Quisiera información sobre volúmenes mínimos de Fuel Oil.");
}
// Un mensaje de la web es un ticket del canal «contacto» (antes, contact_messages).
const mensajesWeb = () => fila("SELECT COUNT(*) AS n FROM tickets WHERE canal = 'contacto'").n;
const mensajesAntes = mensajesWeb();
await rellenarContacto(contacto);
await sinRequired(contacto);
await contacto.click('button:has-text("Enviar mensaje")');
await contacto.waitForTimeout(1000);
ok(mensajesWeb() === mensajesAntes,
   "el formulario de contacto tampoco guarda nada sin autorización");
await rellenarContacto(contacto);
await contacto.check('input[name="aceptaPolitica"]');
await contacto.click('button:has-text("Enviar mensaje")');
await contacto.waitForTimeout(1000);
ok(mensajesWeb() === mensajesAntes + 1
   && Boolean(fila("SELECT 1 FROM consentimientos WHERE correo = 'andres.contacto@ejemplo.ec' AND finalidad = 'contacto'")),
   "con ella, guarda el mensaje y la constancia");

/* ======================================================== el asistente === */
console.log("\nEl asistente y la transferencia internacional (art. 60)");

await visitante.goto(BASE + "/");
await visitante.click('button[aria-label*="asistente" i], button:has-text("Asistente")').catch(() => {});
await visitante.waitForTimeout(400);
ok(await visitante.locator("[data-consentimiento-ia]").count() === 0,
   "sin IA configurada no se pide un consentimiento que no hace falta");

async function chat(cuerpo) {
  const r = await visitante.request.post(BASE + "/api/chat", { data: cuerpo });
  const texto = await r.text();
  return texto.match(/"conversationId":"([^"]+)"/)?.[1];
}
const sinSi = await chat({ messages: [{ role: "user", content: "¿Qué productos venden?" }] });
ok(fila("SELECT consentimiento_ia FROM chat_conversations WHERE public_id = ?", sinSi)?.consentimiento_ia === 0,
   "sin un sí expreso, la conversación queda marcada como no autorizada");
const conSi = await chat({ messages: [{ role: "user", content: "Hola" }], consentimientoIA: true });
await chat({ conversationId: conSi, messages: [{ role: "user", content: "Hola" }, { role: "assistant", content: "¿Sí?" }, { role: "user", content: "Diesel" }], consentimientoIA: true });
const conv = fila("SELECT id, consentimiento_ia FROM chat_conversations WHERE public_id = ?", conSi);
ok(conv?.consentimiento_ia === 1
   && fila("SELECT COUNT(*) AS n FROM consentimientos WHERE finalidad = 'asistente_ia'").n === 1,
   "con él, se anota una sola vez por conversación");

/* ================================================= acceso y portabilidad */
console.log("\nMis datos (arts. 13 y 17)");

const maria = await pestaña();
await entrarCliente(maria, "cliente@navieraguayas.com");
await maria.goto(BASE + "/cuenta/datos");
ok(await maria.locator("[data-descargar-datos]").count() === 1, "el cliente tiene su página de datos, con la descarga");
const respuesta = await maria.request.get(BASE + "/cuenta/datos/descargar");
const crudo = await respuesta.text();
let datos = {};
try { datos = JSON.parse(crudo); } catch { /* no era JSON */ }
const idMaria = fila("SELECT id FROM users WHERE email = 'cliente@navieraguayas.com'").id;
ok(respuesta.headers()["content-disposition"]?.includes("attachment") && datos.cuenta?.correo === "cliente@navieraguayas.com",
   "la descarga es un archivo JSON con sus datos");
ok(datos.solicitudes?.length === fila("SELECT COUNT(*) AS n FROM orders WHERE user_id = ?", idMaria).n,
   `con todas sus solicitudes (${datos.solicitudes?.length})`);
ok(!/compras@navieraguayas|compras@cementoslitoral|password_hash|\$2[aby]\$|secreto/.test(crudo),
   "y nada de nadie más —ni de su colega de empresa— ni hashes ni secretos");
const internas = fila(
  `SELECT COUNT(*) AS n FROM ticket_messages m JOIN tickets t ON t.id = m.ticket_id
    WHERE t.user_id = ? AND m.internal = 1`, idMaria).n;
const exportadas = (datos.tickets ?? []).reduce((s, t) => s + t.mensajes.length, 0);
const visibles = fila(
  `SELECT COUNT(*) AS n FROM ticket_messages m JOIN tickets t ON t.id = m.ticket_id
    WHERE t.user_id = ? AND m.internal = 0`, idMaria).n;
ok(internas > 0 && exportadas === visibles, `sin las notas internas del personal (${internas} fuera)`);
const anonimo = await pestaña();
const sinSesion = await anonimo.request.get(BASE + "/cuenta/datos/descargar", { maxRedirects: 0 });
ok(sinSesion.status() !== 200 || !(await sinSesion.text()).includes("correo"),
   "sin sesión no se descarga nada");

/* =============================================== solicitudes y plazos === */
console.log("\nSolicitudes de los titulares (arts. 14 a 19)");

const jorge = await pestaña();
await entrarCliente(jorge, "compras@cementoslitoral.com");
await jorge.goto(BASE + "/cuenta/datos");
await jorge.selectOption("#tipo-derecho", "rectificacion");
await jorge.click('[data-solicitar-derecho] button[type="submit"]');
await jorge.waitForTimeout(800);
ok((await jorge.innerText("body")).includes("Indique qué dato hay que corregir"),
   "corregir un dato pide decir cuál");
await jorge.selectOption("#tipo-derecho", "eliminacion");
await jorge.fill("#detalle-derecho", "Ya no trabajamos con combustible.");
await jorge.click('[data-solicitar-derecho] button[type="submit"]');
await jorge.waitForTimeout(1000);
const idJorge = fila("SELECT id FROM users WHERE email = 'compras@cementoslitoral.com'").id;
const sol = fila("SELECT *, julianday(vence) - julianday(creada) AS dias FROM solicitudes_derechos WHERE user_id = ?", idJorge);
ok(sol?.tipo === "eliminacion" && Math.round(sol.dias) === DIAS_RESPUESTA,
   `pedir la eliminación la registra con vencimiento a ${DIAS_RESPUESTA} días`);
await jorge.goto(BASE + "/cuenta/datos");
ok((await jorge.innerText("[data-mis-solicitudes]")).includes("respuesta a más tardar"),
   "y la persona ve hasta cuándo tenemos para responder");

const admin = await pestaña();
await entrarAlPortal(admin, BASE, "admin@distrisel.com.ec", "Admin2026!");
await admin.goto(BASE + "/admin/privacidad");
const tarjeta = admin.locator('[data-solicitud="compras@cementoslitoral.com"]');
ok((await tarjeta.innerText()).includes(`(${DIAS_RESPUESTA} días)`) || (await tarjeta.innerText()).includes(`(${DIAS_RESPUESTA - 1} días)`),
   "administración la ve con los días que le quedan");
ok(/Privacidad\s*1/.test(await admin.innerText("nav")), "y el número de pendientes en el menú");

await tarjeta.locator('textarea[name="respuesta"]').fill("ok");
await tarjeta.locator('button[data-decision="rechazar"]').click();
await admin.waitForTimeout(800);
ok(fila("SELECT estado FROM solicitudes_derechos WHERE id = ?", sol.id).estado === "pendiente",
   "no se cierra sin una respuesta de verdad para la persona");

const pedidosJorge = fila("SELECT COUNT(*) AS n FROM orders WHERE user_id = ?", idJorge).n;
await admin.goto(BASE + "/admin/privacidad");
await tarjeta.locator('textarea[name="respuesta"]').fill("Eliminamos sus datos; conservamos las facturas por obligación tributaria.");
await tarjeta.locator('button[data-decision="anonimizar"]').click();
await admin.waitForTimeout(1200);
const jorgeDespues = fila("SELECT * FROM users WHERE id = ?", idJorge);
ok(jorgeDespues.name === "Cuenta eliminada" && jorgeDespues.email.endsWith("@anonimizada.invalid")
   && jorgeDespues.ruc === null && jorgeDespues.phone === null && jorgeDespues.status === "suspended",
   "anonimizar deja la cuenta sin nombre, correo, RUC ni teléfono, y suspendida");
ok(!fila("SELECT 1 FROM preferences WHERE user_id = ?", idJorge), "borra sus preferencias");
ok(fila("SELECT COUNT(*) AS n FROM orders WHERE user_id = ?", idJorge).n === pedidosJorge && pedidosJorge > 0,
   `y conserva sus ${pedidosJorge} solicitudes, ya sin decir de quién son (art. 18.2)`);
ok(fila("SELECT estado FROM solicitudes_derechos WHERE id = ?", sol.id).estado === "atendida"
   && Boolean(fila("SELECT 1 FROM audit_log WHERE action = 'derecho.cuenta_anonimizada'")),
   "la solicitud queda atendida y en la bitácora");
const fuera = await pestaña();
await entrarCliente(fuera, "compras@cementoslitoral.com");
ok(fuera.url().includes("/ingresar"), "y con su correo de antes ya no se entra");

/* ======================================================= conservación === */
console.log("\nConservación (art. 10, i)");

const escritura = new Database(RUTA_BASE);
escritura.prepare(
  `INSERT INTO page_views (view_id, visit_id, path, created_at)
   VALUES ('vieja-1', 'v', '/', datetime('now', '-400 days')), ('nueva-1', 'v', '/', datetime('now'))`,
).run();
const vieja = Number(escritura.prepare(
  "INSERT INTO chat_conversations (public_id, created_at) VALUES ('conv-vieja', datetime('now', '-400 days'))",
).run().lastInsertRowid);
escritura.prepare("INSERT INTO chat_messages (conversation_id, role, content) VALUES (?, 'user', 'hola')").run(vieja);
escritura.prepare(
  `INSERT INTO contact_messages (name, email, message, handled, created_at)
   VALUES ('Antiguo', 'antiguo@ejemplo.ec', 'Mensaje de hace años', 1, datetime('now', '-800 days'))`,
).run();
// Los de ahora son tickets del canal «contacto»: el resuelto hace años se va con
// sus mensajes; uno igual de viejo pero todavía abierto, no.
const ticketWeb = (codigo, estado) => Number(escritura.prepare(
  `INSERT INTO tickets (code, guest_name, guest_email, subject, status, source, canal, created_at, updated_at, closed_at)
   VALUES (?, 'Antigua', 'antigua@ejemplo.ec', 'Consulta de hace años', ?, 'web', 'contacto',
           datetime('now', '-800 days'), datetime('now', '-800 days'), CASE WHEN ? = 'resuelto' THEN datetime('now', '-800 days') END)`,
).run(codigo, estado, estado).lastInsertRowid);
const webVieja = ticketWeb("TK-2024-9001", "resuelto");
const webAbierta = ticketWeb("TK-2024-9002", "abierto");
escritura.prepare("INSERT INTO ticket_messages (ticket_id, author_name, author_role, body, via) VALUES (?, 'Antigua', 'visitor', 'hola', 'web')").run(webVieja);
escritura.close();
await admin.goto(BASE + "/admin/privacidad");
await admin.click('button:has-text("Limpiar ahora")');
await admin.waitForTimeout(1000);
ok(!fila("SELECT 1 FROM page_views WHERE view_id = 'vieja-1'") && Boolean(fila("SELECT 1 FROM page_views WHERE view_id = 'nueva-1'")),
   `las visitas de más de ${CONSERVACION.visitasMeses} meses se borran, las recientes no`);
ok(!fila("SELECT 1 FROM chat_conversations WHERE id = ?", vieja) && !fila("SELECT 1 FROM chat_messages WHERE conversation_id = ?", vieja),
   "las conversaciones viejas del asistente, con sus mensajes");
ok(!fila("SELECT 1 FROM contact_messages WHERE email = 'antiguo@ejemplo.ec'"), "y los mensajes de contacto viejos ya atendidos");
ok(!fila("SELECT 1 FROM tickets WHERE id = ?", webVieja) && !fila("SELECT 1 FROM ticket_messages WHERE ticket_id = ?", webVieja)
   && Boolean(fila("SELECT 1 FROM tickets WHERE id = ?", webAbierta)),
   `también los que ya son tickets de la web: resueltos hace más de ${CONSERVACION.contactoMeses} meses se borran con su hilo; uno abierto se queda`);
ok((await admin.innerText("[data-ultima-purga]")).includes("Última limpieza"), "con la última limpieza a la vista");

/* ==================================================== no medirme === */
console.log("\nOposición a la medición de visitas (art. 16)");

const medido = await pestaña();
let envios = 0;
medido.on("request", (r) => { if (r.url().includes("/api/analitica")) envios++; });
await medido.goto(BASE + "/politica-de-datos");
await medido.click("[data-no-medirme]");
await medido.waitForTimeout(300);
envios = 0;
await medido.goto(BASE + "/productos");
await medido.waitForTimeout(800);
ok(envios === 0, "tras pulsar «No contar mis visitas», el navegador no envía ninguna");
await medido.goto(BASE + "/politica-de-datos");
await medido.click("[data-no-medirme]");
envios = 0;
await medido.goto(BASE + "/productos");
await medido.waitForTimeout(800);
ok(envios > 0, "y al volver a activarlo, sí");

await navegador.close();
db.close();

console.log(`\n${n - fallos.length}/${n} comprobaciones correctas`);
if (errores.length) {
  console.log("\nErrores de consola:");
  for (const e of [...new Set(errores)]) console.log("  ·", e);
}
if (fallos.length) { console.log("\nFallan:", fallos.join(" | ")); process.exit(1); }
if (errores.length) process.exit(2);
