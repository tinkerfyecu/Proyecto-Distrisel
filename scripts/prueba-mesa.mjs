/**
 * La mesa de ayuda: todos los canales en una cola, el redactor con sus tres
 * destinos, WhatsApp de ida y vuelta, las sugerencias, las respuestas
 * predefinidas, los borradores con IA y la campana.
 *
 *   A. Sin servidor: las piezas puras (sugerencias, seudónimos, WhatsApp).
 *   B. Una base con «Mensajes web» de antes, que pasan a ser tickets.
 *   C–H. Un servidor propio en el 3105, con un WhatsApp (Meta) de mentira en el
 *      3995 y una API de Gemini de mentira en el 3994 que anota lo que recibe.
 *
 *   npm run build && node scripts/prueba-mesa.mjs
 */
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import Database from "better-sqlite3";
import { cargarEntorno, entrarAlPortal } from "./ayuda-sesion.mjs";
import { generalizar, personalizar, sugerirRespuestas } from "../src/lib/mesa/similares.ts";
import { restaurar, seudonimizar } from "../src/lib/mesa/seudonimo.ts";
import { firmaMeta, firmaMetaValida, firmaTwilio, firmaTwilioValida } from "../src/lib/mesa/firmas-whatsapp.ts";
import {
  configuracionWhatsappCasos,
  leerEntranteTwilio,
  leerEntrantesMeta,
  peticionWhatsappTexto,
} from "../src/lib/avisos/mensajeria.ts";

cargarEntorno();

const BASE = "http://localhost:3105";
const carpeta = mkdtempSync(join(tmpdir(), "distrisel-mesa-"));
const RUTA = join(carpeta, "mesa.db");

const fallos = [];
const errores = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/* ================================================= A. piezas sin servidor == */
console.log("\nA. Las piezas, sin servidor");

const PRE = [
  { id: 1, titulo: "Comprobante electrónico", cuerpo: "Estimado {nombre}, lamentamos el inconveniente con el comprobante electrónico. Le enviamos el XML y el PDF por correo." },
  { id: 2, titulo: "Requisitos para habilitarse como cliente", cuerpo: "Estimado {nombre}, para habilitarse necesitamos el oficio, el RUC y la documentación del representante legal." },
];
let s = sugerirRespuestas({ consulta: "No puedo descargar el comprobante electrónico de la factura de julio", antecedentes: [], predefinidas: PRE, faqs: [] });
ok(s[0]?.predefinida === 1, `una consulta sobre un comprobante encuentra la respuesta predefinida del comprobante (${s.map((x) => x.origen).join(" | ")})`);
s = sugerirRespuestas({ consulta: "¿Atienden los sábados por la tarde?", antecedentes: [], predefinidas: PRE, faqs: [] });
ok(s.length === 0, "y una que no se parece a nada no recibe sugerencias por llenar el hueco");

const deOtro = generalizar(
  "Estimado Ricardo, gracias. Para Camaronera del Sur necesitamos el oficio. Escríbanos a rmendoza@camaroneradelsur.ec o al 099 555 1234 citando TK-2026-0003.",
  { nombre: "Ricardo Mendoza", empresa: "Camaronera del Sur", codigo: "TK-2026-0003" },
);
ok(!/Ricardo|Camaronera|rmendoza|555 1234|TK-2026-0003/.test(deOtro),
   `una respuesta dada a otro cliente pierde su nombre, su empresa, su correo, su teléfono y su caso (${deOtro})`);
const paraEste = personalizar(deOtro, { nombre: "Héctor Villamar", empresa: "Pesquera Villamar", codigo: "TK-2026-0099" });
ok(paraEste.startsWith("Estimado Héctor, gracias. Para Pesquera Villamar") && paraEste.includes("TK-2026-0099"),
   "y se rellena con los de este caso");

const original = "Soy María Salazar de Naviera Guayas, RUC 0991234567001, mi correo maria@navieraguayas.com y mi móvil 099 812 4471.";
const seudo = seudonimizar(original, ["María Salazar", "Naviera Guayas"]);
ok(!/María|Salazar|Naviera|0991234567001|maria@|812 4471/.test(seudo.texto),
   `para la IA, el caso va sin nombre, empresa, RUC, correo ni móvil (${seudo.texto})`);
ok(restaurar(seudo.texto, seudo.mapa) === original, "y lo que vuelve se devuelve a su sitio");

const aviso = {
  entry: [{ changes: [{ value: {
    contacts: [{ wa_id: "593987650001", profile: { name: "Lucía Andrade" } }],
    messages: [
      { from: "593987650001", id: "wamid.A", type: "text", text: { body: "Hola" } },
      { from: "593987650001", id: "wamid.B", type: "image", image: { id: "x" } },
    ],
    statuses: [{ id: "wamid.C", status: "delivered" }],
  } }] }],
};
const leidos = leerEntrantesMeta(aviso);
ok(leidos.length === 2 && leidos[0].telefono === "+593987650001" && leidos[0].nombre === "Lucía Andrade" && leidos[1].texto === "[Imagen]",
   "de un aviso de Meta salen los mensajes —una imagen, anotada por su tipo— y no los estados de entrega");
const deTwilio = leerEntranteTwilio(new URLSearchParams({ From: "whatsapp:+593987650002", Body: "Buenas", MessageSid: "SM1", ProfileName: "Pablo" }));
ok(deTwilio?.telefono === "+593987650002" && deTwilio.texto === "Buenas" && deTwilio.id === "SM1", "y de uno de Twilio, el suyo");

ok(firmaMetaValida('{"a":1}', firmaMeta('{"a":1}', "secreto"), "secreto") && !firmaMetaValida('{"a":2}', firmaMeta('{"a":1}', "secreto"), "secreto"),
   "la firma de Meta vale para ese cuerpo y no para otro");
const camposT = new URLSearchParams({ Body: "x", From: "whatsapp:+1" });
ok(firmaTwilioValida("https://s/api/whatsapp", camposT, firmaTwilio("https://s/api/whatsapp", camposT, "t"), "t")
   && !firmaTwilioValida("https://otro/api/whatsapp", camposT, firmaTwilio("https://s/api/whatsapp", camposT, "t"), "t"),
   "la de Twilio, para esa dirección y no para otra");

const cfgMeta = configuracionWhatsappCasos({ WHATSAPP_PROVEEDOR: "meta", META_WHATSAPP_TOKEN: "t", META_WHATSAPP_PHONE_NUMBER_ID: "1" });
const pm = JSON.parse(peticionWhatsappTexto(cfgMeta, { destino: "+593987650001", texto: "Hola" }).body);
const cfgTw = configuracionWhatsappCasos({ WHATSAPP_PROVEEDOR: "twilio", TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "t", TWILIO_WHATSAPP_FROM: "+1555" });
const pt = new URLSearchParams(peticionWhatsappTexto(cfgTw, { destino: "+593987650001", texto: "Hola" }).body);
ok(pm.type === "text" && pm.to === "593987650001" && pm.text.body === "Hola" && !pm.template
   && pt.get("Body") === "Hola" && pt.get("To") === "whatsapp:+593987650001" && !pt.get("ContentSid"),
   "responder por WhatsApp es texto libre, sin plantilla, en Meta y en Twilio; no hace falta la plantilla de los códigos");

/* ==================================================== proveedores falsos == */
const META = { token: "token-meta-mesa", numero: "1098765", secreto: "secreto-app-mesa", palabra: "palabra-de-alta" };
const recibido = { whatsapp: [], ia: [] };
const fallar = { whatsapp: 0 };
const leer = (req) => new Promise((r) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => r(d)); });
const meta = createServer(async (req, res) => {
  const cuerpo = await leer(req);
  const responder = (estado, datos) => { res.writeHead(estado, { "content-type": "application/json" }); res.end(JSON.stringify(datos)); };
  if (new RegExp(`^/v\\d+\\.\\d+/${META.numero}/messages$`).test(req.url) && req.headers.authorization === `Bearer ${META.token}`) {
    // Un rechazo para siempre (no entregable): un 500 se reintentaría solo.
    if (fallar.whatsapp > 0) { fallar.whatsapp--; return responder(400, { error: { code: 131026, message: "Message undeliverable" } }); }
    recibido.whatsapp.push(JSON.parse(cuerpo));
    return responder(200, { messages: [{ id: `wamid.salida-${recibido.whatsapp.length}` }] });
  }
  responder(404, {});
});
const gemini = createServer(async (req, res) => {
  const cuerpo = JSON.parse((await leer(req)) || "{}");
  recibido.ia.push(cuerpo);
  // Como la de verdad: la clave en su cabecera y un modelo en la dirección.
  if (req.headers["x-goog-api-key"] !== "clave-de-prueba" || !/^\/v1beta\/models\/[^/:]+:generateContent$/.test(req.url ?? "")) {
    res.writeHead(403, { "content-type": "application/json" });
    return res.end(JSON.stringify({ error: { code: 403, message: "no", status: "PERMISSION_DENIED" } }));
  }
  const pide = JSON.stringify(cuerpo.contents);
  const texto = pide.includes("Mejora la redacción")
    ? "Estimado [persona 1], le confirmamos que revisamos su caso y le escribimos hoy."
    : "Estimado [persona 1], gracias por escribirnos. Podemos despachar a costado de buque. El galón le sale a $1,10.";
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({
    candidates: [{ content: { role: "model", parts: [{ text: texto }] }, finishReason: "STOP", index: 0 }],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20, totalTokenCount: 30 },
  }));
});
await new Promise((r) => meta.listen(3995, "127.0.0.1", r));
await new Promise((r) => gemini.listen(3994, "127.0.0.1", r));

if (await fetch(BASE + "/ingresar").then(() => true, () => false)) {
  console.log("El puerto 3105 ya está ocupado: pare ese servidor (pkill -f \"[n]ext-server\") y vuelva a empezar.");
  meta.close(); gemini.close();
  process.exit(1);
}

/* ========================================== B. «Mensajes web» de antes === */
console.log("\nB. Los mensajes de «Mensajes web» pasan a ser tickets");

const sembrar = spawnSync(process.execPath, ["--experimental-strip-types", "scripts/seed.ts"], {
  env: { ...process.env, DATABASE_PATH: RUTA, NODE_ENV: "development" }, encoding: "utf8",
});
if (sembrar.status !== 0) console.log(sembrar.stderr);
{
  // Como los dejaba la versión anterior: en su tabla, uno atendido y otro no.
  const previa = new Database(RUTA);
  const meter = previa.prepare(
    "INSERT INTO contact_messages (name, email, phone, company, message, handled, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  meter.run("Rosa Muñoz", "rmunoz@atunera.example", "+593 99 111 2222", "Atunera del Pacífico", "Quisiera saber el volumen mínimo de diésel para nuestra atunera en Manta.", 0, "2026-10-02 15:00:00");
  meter.run("Tomás Ibarra", "tibarra@ladrillos.example", null, null, "Ya me atendieron por teléfono, gracias por todo.", 1, "2026-09-20 10:30:00");
  previa.close();
}

const ENTORNO = {
  RENDER_EXTERNAL_URL: BASE,
  // Los nombres de la configuración central, en producción: escribe a cualquier caso.
  WHATSAPP_ENABLED: "true", WHATSAPP_MODE: "production", WHATSAPP_ACCESS_TOKEN: META.token, WHATSAPP_PHONE_NUMBER_ID: META.numero,
  META_API_URL: "http://127.0.0.1:3995", META_APP_SECRET: META.secreto, WHATSAPP_VERIFY_TOKEN: META.palabra,
  GEMINI_API_KEY: "clave-de-prueba", GEMINI_BASE_URL: "http://127.0.0.1:3994",
};
let servidor = null;
const vivo = () => servidor && servidor.exitCode === null && servidor.signalCode === null;
for (let intento = 0; intento < 3; intento++) {
  servidor = spawn("npx", ["next", "start", "-p", "3105"], {
    env: { ...process.env, DATABASE_PATH: RUTA, NODE_ENV: "production", ...ENTORNO },
    detached: true, stdio: "ignore",
  });
  let listo = false;
  for (let i = 0; i < 60 && vivo(); i++) {
    try { if ((await fetch(BASE + "/ingresar")).ok) { listo = true; break; } } catch { /* aún no */ }
    await espera(500);
  }
  if (listo) break;
}
const parar = () => { try { process.kill(-servidor.pid, "SIGTERM"); } catch { /* ya no está */ } meta.close(); gemini.close(); };
process.on("exit", parar);
for (const senal of ["SIGINT", "SIGTERM"]) process.on(senal, () => { parar(); process.exit(1); });

const db = new Database(RUTA);
const q = (sql, ...p) => db.prepare(sql).all(...p);
const uno = (sql, ...p) => db.prepare(sql).get(...p);
const ticket = (code) => uno("SELECT * FROM tickets WHERE code = ?", code);
async function hasta(condicion, ms = 8000) {
  for (let t = 0; t < ms; t += 200) { if (condicion()) return true; await espera(200); }
  return false;
}

const convertidos = q(`SELECT c.handled, c.ticket_id, t.canal, t.status, t.created_at, t.guest_name, t.guest_email, t.guest_company,
                              (SELECT body FROM ticket_messages m WHERE m.ticket_id = t.id) AS cuerpo
                         FROM contact_messages c JOIN tickets t ON t.id = c.ticket_id ORDER BY c.id`);
ok(convertidos.length === 2 && convertidos.every((c) => c.canal === "contacto"),
   "al arrancar, cada mensaje de la bandeja de antes es un ticket del canal Web");
const rosa = convertidos.find((c) => c.guest_name === "Rosa Muñoz");
const tomas = convertidos.find((c) => c.guest_name === "Tomás Ibarra");
ok(rosa?.status === "abierto" && rosa.created_at === "2026-10-02 15:00:00" && rosa.guest_company === "Atunera del Pacífico"
   && rosa.cuerpo.includes("volumen mínimo") && tomas?.status === "resuelto",
   "con su fecha, sus datos y su texto; el que ya estaba atendido entra resuelto");
ok(uno("SELECT COUNT(*) AS n FROM contact_messages").n === 2, "la fila original no se borra: queda apuntando a su ticket");
const reabrir = spawnSync(process.execPath, ["-e", "import('./src/lib/db.ts')"], {
  env: { ...process.env, DATABASE_PATH: RUTA }, encoding: "utf8",
});
ok(reabrir.status === 0 && uno("SELECT COUNT(*) AS n FROM tickets WHERE canal = 'contacto' AND guest_name IN ('Rosa Muñoz','Tomás Ibarra')").n === 2,
   "y volver a abrir la base no los convierte otra vez");

/* ============================================ C. el formulario de contacto */
console.log("\nC. El formulario de contacto abre un ticket");

const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const contexto = async () => {
  const c = await navegador.newContext();
  const p = await c.newPage();
  p.on("pageerror", (e) => errores.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource.*(404|401)/.test(m.text())) errores.push(m.text()); });
  return p;
};
const visitante = await contexto();
const personalActivo = uno("SELECT COUNT(*) AS n FROM users WHERE role IN ('employee','admin') AND status = 'active'").n;
const avisosAntes = (evento) => uno("SELECT COUNT(*) AS n FROM notificaciones WHERE evento = ?", evento).n;
const nuevosAntes = avisosAntes("ticket_nuevo");
await visitante.goto(BASE + "/contacto");
await visitante.fill('input[name="name"]', "Elena Cevallos");
await visitante.fill('input[name="company"]', "Camaronera Cevallos");
await visitante.fill('input[name="email"]', "ecevallos@camaronera.example");
await visitante.fill('input[name="phone"]', "099 333 4455");
await visitante.fill('textarea[name="message"]', "Necesitamos Diesel 2 para los aireadores de la camaronera, unos 6.000 galones al mes.");
await visitante.check('input[name="aceptaPolitica"]');
await visitante.click('form button[type="submit"]');
// Los avisos se escriben después de guardar el ticket, en otras sentencias: se
// espera a los dos, o se cuentan a medio escribir.
await hasta(() => uno("SELECT 1 FROM tickets WHERE guest_email = 'ecevallos@camaronera.example'")
  && avisosAntes("ticket_nuevo") === nuevosAntes + personalActivo);
const elena = uno("SELECT * FROM tickets WHERE guest_email = 'ecevallos@camaronera.example'");
ok(elena?.canal === "contacto" && elena.guest_company === "Camaronera Cevallos" && elena.guest_phone === "099 333 4455" && elena.status === "abierto",
   "un mensaje de la web es un ticket del canal Web, con su empresa y su teléfono");
ok(uno("SELECT COUNT(*) AS n FROM contact_messages").n === 2, "y ya no va a la bandeja aparte");
ok(avisosAntes("ticket_nuevo") === nuevosAntes + personalActivo, `avisa a todo el personal activo (${personalActivo})`);

/* ================================================ D. WhatsApp que llega === */
console.log("\nD. WhatsApp que llega");

const alta = (palabra) => fetch(`${BASE}/api/whatsapp?hub.mode=subscribe&hub.verify_token=${palabra}&hub.challenge=12345`);
const r1 = await alta(META.palabra);
const r2 = await alta("otra");
ok(r1.status === 200 && (await r1.text()) === "12345" && r2.status === 403, "Meta da de alta la dirección con la palabra acordada, y con otra no");

const avisoMeta = (telefono, nombre, id, texto) => JSON.stringify({
  object: "whatsapp_business_account",
  entry: [{ id: "1", changes: [{ field: "messages", value: {
    messaging_product: "whatsapp", contacts: [{ wa_id: telefono, profile: { name: nombre } }],
    messages: [{ from: telefono, id, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: texto } }],
  } }] }],
});
const mandar = (cuerpo, firma = firmaMeta(cuerpo, META.secreto)) =>
  fetch(BASE + "/api/whatsapp", { method: "POST", headers: { "content-type": "application/json", ...(firma ? { "x-hub-signature-256": firma } : {}) }, body: cuerpo });

const ticketsAntes = uno("SELECT COUNT(*) AS n FROM tickets").n;
const primero = avisoMeta("593987650001", "Lucía Andrade", "wamid.entrada-1", "Hola, ¿qué requisitos piden para comprarles diésel para una flota pesquera?");
const sinFirma = await mandar(primero, null);
const firmaMala = await mandar(primero, firmaMeta(primero, "otro-secreto"));
ok(sinFirma.status === 401 && firmaMala.status === 401 && uno("SELECT COUNT(*) AS n FROM tickets").n === ticketsAntes,
   "sin la firma del proveedor, o con otra, no entra nada");
const nuevosWa = avisosAntes("whatsapp_nuevo");
ok((await mandar(primero)).status === 200, "con la firma buena, Meta recibe un 200");
const lucia = uno("SELECT * FROM tickets WHERE guest_phone = '+593987650001'");
const suMensaje = lucia && uno("SELECT * FROM ticket_messages WHERE ticket_id = ?", lucia.id);
ok(lucia?.canal === "whatsapp" && lucia.guest_name === "Lucía Andrade" && lucia.assigned_to === null
   && suMensaje?.via === "whatsapp" && suMensaje.externo_id === "wamid.entrada-1",
   "un número nuevo abre un ticket de WhatsApp sin responsable, con el mensaje y su número en Meta");
ok(avisosAntes("whatsapp_nuevo") === nuevosWa + personalActivo, "y avisa a todo el personal: «Nuevo WhatsApp sin atender»");
await mandar(primero);
ok(uno("SELECT COUNT(*) AS n FROM ticket_messages WHERE externo_id = 'wamid.entrada-1'").n === 1,
   "el mismo aviso repetido —Meta reintenta— no se registra dos veces");
await mandar(avisoMeta("593987650001", "Lucía Andrade", "wamid.entrada-2", "Somos seis barcos."));
ok(uno("SELECT COUNT(*) AS n FROM ticket_messages WHERE ticket_id = ?", lucia.id).n === 2
   && uno("SELECT COUNT(*) AS n FROM tickets WHERE guest_phone = '+593987650001'").n === 1,
   "un segundo mensaje del mismo número se suma a su caso");
// El móvil de María Salazar, cliente con cuenta: una pista, nunca un vínculo.
await mandar(avisoMeta("593998124471", "María", "wamid.entrada-3", "Hola, les escribo por el certificado."));
const deMaria = uno("SELECT * FROM tickets WHERE guest_phone = '+593998124471'");
ok(deMaria && deMaria.user_id === null, "un WhatsApp desde el móvil de una cuenta no se vincula a esa cuenta");

/* ======================================================= E. la campana === */
console.log("\nE. La campana");

const ana = await contexto();
await entrarAlPortal(ana, BASE, "soporte@distrisel.com.ec", "Soporte2026!");
const anaId = uno("SELECT id FROM users WHERE email = 'soporte@distrisel.com.ec'").id;
const sinLeerAna = () => uno("SELECT COUNT(*) AS n FROM notificaciones WHERE user_id = ? AND leida_el IS NULL", anaId).n;
await ana.goto(BASE + "/portal", { waitUntil: "networkidle" });
const campana = ana.locator("[data-campana]:visible");
ok(Number(await campana.locator("[data-sin-leer]").getAttribute("data-sin-leer")) === sinLeerAna(),
   `la campana, arriba a la derecha, cuenta los avisos sin leer (${sinLeerAna()})`);
const api = await ana.request.get(BASE + "/api/avisos");
const datos = await api.json();
ok(api.ok() && !api.headers()["set-cookie"] && datos.pendientes.find((p) => p.clave === "whatsapp")?.cuenta >= 3,
   "preguntar por los avisos no renueva la sesión (sin Set-Cookie), y cuenta los WhatsApp sin atender");
// Sin sesión, la campana deja de preguntar; la respuesta no es un error que
// ensucie la consola de cada pestaña caducada.
const sinSesion = await fetch(BASE + "/api/avisos");
ok(sinSesion.status === 200 && (await sinSesion.json()).sesion === false,
   "sin sesión no da avisos de nadie, y contesta sin un error que el navegador anote en la consola");
await campana.click();
await ana.waitForSelector("[data-campana-panel] [data-aviso-reciente]");
const pendienteWa = Number((await ana.locator('[data-pendiente="whatsapp"]').innerText()).match(/\d+$/)?.[0]);
ok(/Nuevo WhatsApp de/.test(await ana.locator("[data-campana-panel]").innerText()) && pendienteWa >= 3,
   `al abrirla, «Pendiente ahora» con los WhatsApp sin atender (${pendienteWa}) y los avisos recientes`);
await ana.click('[data-pendiente="whatsapp"]');
await ana.waitForURL("**/portal/tickets?filtro=whatsapp", { timeout: 10000 }).catch(() => {});
await ana.waitForLoadState("networkidle");
ok(await ana.locator("tbody tr").count() === pendienteWa, "y la cifra lleva a una lista que suma lo mismo");
await campana.click();
await ana.waitForSelector('[data-campana-panel] [data-aviso-reciente][data-leido="no"]');
const antesLeer = sinLeerAna();
await ana.locator('[data-campana-panel] [data-aviso-reciente][data-leido="no"] a').first().click();
await hasta(() => sinLeerAna() === antesLeer - 1);
ok(sinLeerAna() === antesLeer - 1 && /\/portal\/tickets\/\d+/.test(ana.url()), "pulsar un aviso lo marca leído y lleva a su ticket");

// En el teléfono, la campana y su panel caben en la pantalla.
await ana.setViewportSize({ width: 390, height: 780 });
await ana.goto(BASE + "/portal", { waitUntil: "networkidle" });
const campanaMovil = ana.locator("[data-campana]:visible");
const cajaCampana = await campanaMovil.boundingBox();
await campanaMovil.click();
await ana.waitForSelector("[data-campana-panel]");
await ana.waitForTimeout(400); // la animación de entrada
const cajaPanel = await ana.locator("[data-campana-panel]").boundingBox();
ok(cajaCampana && cajaCampana.width >= 30 && cajaPanel && cajaPanel.x >= 0 && cajaPanel.x + cajaPanel.width <= 390,
   `en el teléfono la campana se ve entera y su panel queda dentro de la pantalla (${cajaPanel ? `${Math.round(cajaPanel.x)} a ${Math.round(cajaPanel.x + cajaPanel.width)}` : "—"} de 390 px)`);
await ana.keyboard.press("Escape");
await ana.setViewportSize({ width: 1280, height: 900 });
await ana.goto(BASE + "/portal/tickets", { waitUntil: "networkidle" });
ok(await ana.locator("[data-filtro-canal] a", { hasText: "Chatbot" }).count() === 1
   && await ana.locator("[data-filtro-canal] a", { hasText: "Asistente" }).count() === 0,
   "el canal del chatbot se llama «Chatbot» en el filtro de la lista");

/* ============================================================ F. responder */
console.log("\nF. Responder, por el canal que toca");

await ana.goto(`${BASE}/portal/tickets/${lucia.id}`, { waitUntil: "networkidle" });
const pestanas = (await ana.locator("[data-pestana]").allInnerTexts()).map((t) => t.trim());
ok(JSON.stringify(pestanas) === JSON.stringify(["Respuesta al cliente", "WhatsApp", "Nota interna"]),
   "el redactor tiene tres pestañas: Respuesta al cliente, WhatsApp y Nota interna");
{
  // El logotipo, solo en su pestaña y de un tamaño que se vea junto al texto.
  const caja = await ana.locator('[data-pestana="whatsapp"] svg').boundingBox().catch(() => null);
  ok(await ana.locator('[data-pestana="whatsapp"] svg').count() === 1
     && await ana.locator('[data-pestana]:not([data-pestana="whatsapp"]) svg').count() === 0
     && caja && caja.width >= 12 && caja.height >= 12,
     "la pestaña WhatsApp lleva el logotipo de WhatsApp junto al nombre, y las otras no");
}
ok(!/no la ve|no la verá/.test(await ana.locator("body").innerText()), "y la nota interna se llama así, sin «el cliente no la ve»");
ok(await ana.locator('[data-pestana="whatsapp"]').getAttribute("aria-selected") === "true"
   && /Se envía desde el WhatsApp de Distrisel/.test(await ana.locator("[data-destino]").innerText()),
   "un caso que solo tiene móvil se abre en WhatsApp, enviando desde la plataforma");
ok(await ana.locator('[data-mensaje="whatsapp_cliente"]').count() === 2, "los mensajes de WhatsApp se ven como tales en el hilo");

const textarea = ana.locator('[data-redactor] textarea[name="body"]');
await textarea.fill("Hola Lucía, con gusto. Le escribo los requisitos en un momento.");
await ana.click("[data-enviar]");
await hasta(() => uno("SELECT 1 FROM ticket_messages WHERE ticket_id = ? AND via = 'whatsapp' AND author_role = 'employee'", lucia.id));
const salida = uno("SELECT * FROM ticket_messages WHERE ticket_id = ? AND via = 'whatsapp' AND author_role = 'employee'", lucia.id);
const alProveedor = recibido.whatsapp.at(-1);
ok(alProveedor?.type === "text" && alProveedor.to === "593987650001" && alProveedor.text.body.startsWith("Hola Lucía"),
   "«Enviar por WhatsApp» lo manda por el proveedor, como texto, al móvil del caso");
ok(salida?.externo_id === "wamid.salida-1" && salida.internal === 0, "y queda en el hilo con el número que le dio WhatsApp");

fallar.whatsapp = 1;
await textarea.fill("Este mensaje no va a salir.");
await ana.click("[data-enviar]");
await ana.waitForSelector("text=WhatsApp no aceptó el mensaje", { timeout: 10000 }).catch(() => {});
ok(await textarea.inputValue() === "Este mensaje no va a salir."
   && !uno("SELECT 1 FROM ticket_messages WHERE body = 'Este mensaje no va a salir.'"),
   "si WhatsApp no lo acepta, se avisa, no se registra y el texto sigue en el redactor");

// Pasadas las 24 horas, WhatsApp no deja escribir desde la plataforma.
db.prepare("UPDATE ticket_messages SET created_at = datetime('now', '-25 hours') WHERE ticket_id = ? AND author_role = 'visitor'").run(lucia.id);
await ana.reload({ waitUntil: "networkidle" });
ok(/más de 24 horas/.test(await ana.locator("[data-destino]").innerText()), "fuera de las 24 horas lo explica");
await textarea.fill("Hola Lucía, ¿sigue interesada?");
const enlaceWa = await ana.locator("[data-abrir-whatsapp]").getAttribute("href");
ok(enlaceWa === `https://wa.me/593987650001?text=${encodeURIComponent("Hola Lucía, ¿sigue interesada?")}`,
   "y ofrece abrir su WhatsApp con el texto escrito para ese número");
const [ventana] = await Promise.all([ana.context().waitForEvent("page"), ana.click("[data-abrir-whatsapp]")]);
await ventana.close().catch(() => {});
await hasta(() => uno("SELECT 1 FROM ticket_messages WHERE ticket_id = ? AND via = 'whatsapp_manual'", lucia.id));
ok(Boolean(uno("SELECT 1 FROM ticket_messages WHERE ticket_id = ? AND via = 'whatsapp_manual' AND body = 'Hola Lucía, ¿sigue interesada?'", lucia.id))
   && recibido.whatsapp.length === 1,
   "y lo registra en el hilo como enviado desde el teléfono del ejecutivo, sin pasar por el proveedor");

await ana.click('[data-pestana="interna"]');
await textarea.fill("Ojo: pidió los requisitos; mandarle la lista mañana.");
await ana.click("[data-enviar]");
await hasta(() => uno("SELECT 1 FROM ticket_messages WHERE ticket_id = ? AND internal = 1", lucia.id));
ok(Boolean(uno("SELECT 1 FROM ticket_messages WHERE ticket_id = ? AND internal = 1 AND body LIKE 'Ojo:%'", lucia.id)), "«Nota interna» guarda una nota que solo ve el equipo");
await ana.waitForSelector('[data-mensaje="interna"]');
ok((await ana.locator('[data-mensaje="interna"]').innerText()).includes("Nota interna"), "y en el hilo se ve como nota interna");

// Un caso de la web, sin cuenta: la respuesta le llega por correo.
await ana.goto(`${BASE}/portal/tickets/${elena.id}`, { waitUntil: "networkidle" });
ok(/por correo \(ecevallos@camaronera\.example\)/.test(await ana.locator("[data-destino]").innerText()),
   "a quien escribió por la web sin cuenta, la respuesta se le manda por correo, y lo dice");
await textarea.fill("Buenas tardes, Elena. Le preparamos la cotización de Diesel 2 para los aireadores.");
await ana.click("[data-enviar]");
await hasta(() => uno("SELECT 1 FROM correos_salientes WHERE destinatario = 'ecevallos@camaronera.example'"));
const correoElena = uno("SELECT * FROM correos_salientes WHERE destinatario = 'ecevallos@camaronera.example'");
ok(correoElena?.cuerpo.includes("Le preparamos la cotización") && uno("SELECT via FROM ticket_messages WHERE ticket_id = ? AND author_role = 'employee'", elena.id)?.via === "correo",
   "el correo lleva la respuesta, porque no tiene dónde leerla");

// Un cliente con cuenta: aviso en su campana y un correo que no repite el texto.
const tk2 = ticket("TK-2026-0002");
const jorgeId = tk2.user_id;
await ana.goto(`${BASE}/portal/tickets/${tk2.id}`, { waitUntil: "networkidle" });
await ana.click('[data-pestana="interna"]');
await textarea.fill("Nota privada: facturación ya regeneró el XML.");
await ana.click("[data-enviar]");
await hasta(() => uno("SELECT 1 FROM ticket_messages WHERE ticket_id = ? AND internal = 1", tk2.id));
await ana.click('[data-pestana="cliente"]');
await textarea.fill("Estimado Jorge, ya regeneramos su comprobante; el XML y el PDF están en su correo.");
await ana.selectOption('select[name="despues"]', "esperando_cliente");
await ana.click("[data-enviar]");
await hasta(() => ticket("TK-2026-0002").status === "esperando_cliente");
ok(ticket("TK-2026-0002").status === "esperando_cliente", "«Después de enviar: Esperando al cliente» cambia el estado al enviar");
const avisoJorge = uno("SELECT * FROM notificaciones WHERE user_id = ? AND evento = 'ticket_respuesta'", jorgeId);
const correoJorge = uno("SELECT * FROM correos_salientes WHERE evento = 'ticket_respuesta' AND destinatario = 'compras@cementoslitoral.com'");
ok(avisoJorge?.enlace === `/cuenta/tickets/${tk2.id}` && correoJorge && !correoJorge.cuerpo.includes("regeneramos su comprobante"),
   "al cliente con cuenta le llega un aviso en su campana y un correo que no repite la respuesta");

const jorge = await contexto();
await jorge.goto(BASE + "/ingresar");
await jorge.fill('input[name="email"]', "compras@cementoslitoral.com");
await jorge.fill('input[name="password"]', "Cliente2026!");
await jorge.click('button[type="submit"]');
await jorge.waitForURL("**/cuenta**", { timeout: 15000 });
ok(await jorge.locator("[data-campana]:visible [data-sin-leer]").count() === 1, "el cliente también tiene su campana, con el aviso sin leer");
await jorge.goto(`${BASE}/cuenta/tickets/${tk2.id}`, { waitUntil: "networkidle" });
const vistaJorge = await jorge.locator("body").innerText();
ok(vistaJorge.includes("ya regeneramos su comprobante") && !vistaJorge.includes("Nota privada"), "y ve la respuesta, pero no la nota interna");
const respondioAntes = avisosAntes("ticket_respuesta_cliente");
await jorge.fill('textarea[name="body"]', "Gracias, ya lo recibí.");
// El formulario de la respuesta: el primer botón de envío de la página es
// «Cerrar sesión», en la barra lateral.
await jorge.click('form:has(textarea[name="body"]) button[type="submit"]');
// El estado cambia dentro de la transacción y los avisos al personal van
// después: esperando solo al estado, a veces se contaban a medio escribir.
await hasta(() => ticket("TK-2026-0002").status === "abierto"
  && avisosAntes("ticket_respuesta_cliente") === respondioAntes + personalActivo);
ok(ticket("TK-2026-0002").status === "abierto" && avisosAntes("ticket_respuesta_cliente") === respondioAntes + personalActivo,
   "su respuesta reabre el ticket y avisa al personal (sin responsable, a todos)");

await ana.goto(`${BASE}/portal/tickets/${tk2.id}`, { waitUntil: "networkidle" });
const luisId = uno("SELECT id FROM users WHERE email = 'ventas@distrisel.com.ec'").id;
await ana.selectOption("#assignedTo", String(luisId));
await ana.click('form:has(#assignedTo) button[type="submit"]');
await hasta(() => uno("SELECT 1 FROM notificaciones WHERE user_id = ? AND evento = 'ticket_asignado'", luisId));
ok(Boolean(uno("SELECT 1 FROM notificaciones WHERE user_id = ? AND evento = 'ticket_asignado' AND enlace = ?", luisId, `/portal/tickets/${tk2.id}`)),
   "a quien le asignan un ticket le llega un aviso");

/* ======================================== G. sugerencias y predefinidas === */
console.log("\nG. Respuestas sugeridas y predefinidas");

const tk6 = ticket("TK-2026-0006");
await ana.goto(`${BASE}/portal/tickets/${tk6.id}`, { waitUntil: "networkidle" });
const mensajesAntes = uno("SELECT COUNT(*) AS n FROM ticket_messages WHERE ticket_id = ?", tk6.id).n;
await ana.click("[data-sugerir]");
await ana.waitForSelector("[data-sugerencias]");
const sugeridas = await ana.locator("[data-sugerencia]").allInnerTexts();
const deTk3 = sugeridas.find((t) => /TK-2026-0003/.test(t)) ?? "";
ok(/Héctor/.test(deTk3) && sugeridas.length > 0 && !sugeridas.some((t) => /Ricardo|rmendoza|Lucía/.test(t)),
   `«Sugerir respuesta» propone lo que el equipo ya respondió a otros clientes con la misma duda —también lo que se le acaba de responder a Lucía—, con el nombre de este y sin el de ellos (${sugeridas.length})`);
ok(/no se envía nada hasta que pulse enviar/.test(await ana.locator("[data-sugerencias]").innerText()), "y dice que es una sugerencia: no se envía sola");
await ana.locator("[data-sugerencias] [data-usar]").first().click();
ok((await textarea.inputValue()).includes("Héctor") && uno("SELECT COUNT(*) AS n FROM ticket_messages WHERE ticket_id = ?", tk6.id).n === mensajesAntes,
   "«Usar esta respuesta» la deja en el borrador para editarla, sin enviar nada");

await ana.goto(`${BASE}/portal/tickets/${tk2.id}`, { waitUntil: "networkidle" });
await ana.click("[data-sugerir]");
await ana.waitForSelector("[data-sugerencias]");
ok(await ana.locator('[data-sugerencia="predefinida"]', { hasText: "Comprobante electrónico" }).count() === 1,
   "en un caso de comprobante sugiere la respuesta predefinida del comprobante");

const usosAntes = uno("SELECT usos FROM respuestas_predefinidas WHERE titulo = 'Cierre del caso'").usos;
await ana.click("[data-abrir-predefinidas]");
await ana.fill('[data-predefinidas] input[type="search"]', "cierre");
await ana.locator("[data-predefinidas] [data-predefinida]").first().click();
const cierre = await textarea.inputValue();
ok(cierre.includes("Estimado Jorge") && cierre.includes("TK-2026-0002") && cierre.includes("Ana Vera"),
   "una respuesta predefinida se busca, se elige y llega con el nombre, el código y quien responde");
await ana.click("[data-enviar]");
await hasta(() => uno("SELECT usos FROM respuestas_predefinidas WHERE titulo = 'Cierre del caso'").usos === usosAntes + 1);
ok(uno("SELECT usos FROM respuestas_predefinidas WHERE titulo = 'Cierre del caso'").usos === usosAntes + 1, "y al enviarla cuenta como usada");

await ana.goto(BASE + "/portal/respuestas", { waitUntil: "networkidle" });
await ana.fill('[data-formulario-predefinida="nueva"] input[name="titulo"]', "Horario de despacho en Manta");
await ana.fill('[data-formulario-predefinida="nueva"] textarea[name="cuerpo"]', "Estimado {nombre}, en Manta despachamos de lunes a sábado desde las 06:00.");
await ana.click('[data-formulario-predefinida="nueva"] button[type="submit"]');
await hasta(() => uno("SELECT 1 FROM respuestas_predefinidas WHERE titulo = 'Horario de despacho en Manta'"));
await ana.goto(`${BASE}/portal/tickets/${tk6.id}`, { waitUntil: "networkidle" });
await ana.click("[data-abrir-predefinidas]");
ok(await ana.locator("[data-predefinidas] [data-predefinida]", { hasText: "Horario de despacho en Manta" }).count() === 1,
   "una respuesta creada en «Respuestas» aparece al responder");

/* ========================================================== H. con IA === */
console.log("\nH. Borradores con IA, solo si administración los activa");

await ana.goto(`${BASE}/portal/tickets/${tk6.id}`, { waitUntil: "networkidle" });
ok(await ana.locator("[data-ia]").count() === 0, "sin activarlos en Ajustes no hay botones de IA, aunque haya clave");
db.prepare("INSERT INTO settings (key, value) VALUES ('mesa_ia', '1') ON CONFLICT(key) DO UPDATE SET value = '1'").run();
await ana.reload({ waitUntil: "networkidle" });
await ana.click('[data-ia="sugerir"]');
await ana.waitForSelector("[data-borrador-ia]", { timeout: 15000 }).catch(() => {});
const pedido = JSON.stringify(recibido.ia.at(-1) ?? {});
ok(recibido.ia.length === 1 && !/[Hh][ée]ctor|Villamar|991234567/.test(pedido) && pedido.includes("Cliente: [persona 1]"),
   "«Redactar con IA» manda el caso sin el nombre ni el móvil del cliente: en su lugar, una marca");
const borrador = (await ana.locator("[data-borrador-ia]").innerText().catch(() => "")) || "";
ok(borrador.includes("Estimado Héctor"), "y lo que vuelve trae el nombre de vuelta en su sitio");
ok(/precio/.test(await ana.locator("[data-borrador-ia] [data-revisar]").innerText().catch(() => "")),
   "si el borrador trae un precio que no está en la base, lo marca para revisarlo");
await textarea.fill("hola hector, le escribo a hector.villamar@pesca.example, ya vimos lo suyo");
await ana.click('[data-ia="mejorar"]');
await hasta(() => recibido.ia.length === 2);
ok(!/hector\.villamar@pesca\.example|[Hh][ée]ctor/.test(JSON.stringify(recibido.ia.at(-1).contents)),
   "«Mejorar redacción» tampoco manda el correo ni el nombre que escribió el ejecutivo");
await ana.goto(BASE + "/politica-de-datos", { waitUntil: "networkidle" });
const politica = await ana.locator("body").innerText();
ok(/borrador de respuesta a su ticket/.test(politica) && /Meta Platforms, Inc\. \(WhatsApp\)/.test(politica) && /Si nos escribe por WhatsApp/.test(politica),
   "la política de datos dice, mientras están activos, lo de los borradores y lo de WhatsApp");

/* ============================================ I. el administrador también */
console.log("\nI. Administración");

const admin = await contexto();
await entrarAlPortal(admin, BASE, "admin@distrisel.com.ec", "Admin2026!");
await admin.goto(BASE + "/admin", { waitUntil: "networkidle" });
ok(await admin.locator("nav a", { hasText: "Mensajes web" }).count() === 0, "«Mensajes web» ya no está en el menú");
const abiertasWeb = uno("SELECT COUNT(*) AS n FROM tickets WHERE canal = 'contacto' AND status IN ('abierto','en_progreso','esperando_cliente')").n;
await admin.goto(BASE + "/admin/mensajes", { waitUntil: "networkidle" });
ok(/canal=contacto/.test(admin.url()) && await admin.locator("tbody tr").count() === uno("SELECT COUNT(*) AS n FROM tickets WHERE canal = 'contacto'").n,
   "y su dirección lleva a los tickets del canal Web");
await admin.goto(BASE + "/portal/tickets?canal=contacto&filtro=activos", { waitUntil: "networkidle" });
ok(await admin.locator("tbody tr").count() === abiertasWeb, `el panel enlaza a los mensajes de la web abiertos, y la lista suma lo mismo (${abiertasWeb})`);

await navegador.close();
parar();
db.close();
rmSync(carpeta, { recursive: true, force: true });

ok(errores.length === 0, `sin errores en la consola${errores.length ? `: ${errores.slice(0, 3).join(" | ")}` : ""}`);
console.log(`\n${n - fallos.length}/${n} comprobaciones correctas`);
if (fallos.length) { console.log("\nFallan:", fallos.join(" | ")); process.exit(1); }
process.exit(0);
