/**
 * WhatsApp (la API de WhatsApp Cloud de Meta) de punta a punta: apagado no
 * existe; el webhook comprueba la palabra y la firma sobre los bytes que
 * llegaron; los mensajes no se duplican ni los contactos tampoco; la bandeja;
 * responder, y los estados de entrega en cualquier orden; lo que se reintenta
 * solo, lo incierto que no, y cómo se resuelve; las notas internas no salen; ni
 * precios, ni fuera de la ventana, ni a quien pidió la baja, ni —en modo de
 * prueba— a quien no es un número de prueba; el estado del sistema y la prueba
 * de conexión; el aviso que cae a correo cuando WhatsApp falla; la conservación;
 * y ningún secreto en lo que ve el navegador ni en el registro del servidor.
 *
 * Con su propio servidor en el 3108 y su base, y un Meta de mentira en el 3992
 * (mensajes, número, plantillas) que también hace de proveedor de correo.
 *
 *   npm run build
 *   node scripts/prueba-whatsapp.mjs
 */
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import Database from "better-sqlite3";
import { cargarEntorno, entrarAlPortal } from "./ayuda-sesion.mjs";
import { configuracionWhatsapp, destinoPermitido, pareceUnPrecio, pideAlta, pideBaja } from "../src/lib/whatsapp/config.ts";
import { estadoTrasAviso, leerEstadosMeta } from "../src/lib/whatsapp/estados.ts";
import { configuracionWhatsappCasos, peticionWhatsappTexto } from "../src/lib/avisos/mensajeria.ts";
import { firmaMeta, firmaMetaValida } from "../src/lib/mesa/firmas-whatsapp.ts";

cargarEntorno();

const BASE = "http://localhost:3108";
const META_URL = "http://127.0.0.1:3992";
const carpeta = mkdtempSync(join(tmpdir(), "distrisel-whatsapp-"));
const RUTA = join(carpeta, "whatsapp.db");

const fallos = [];
const errores = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

const TOKEN = "EAAG-token-de-prueba-whatsapp-0123456789";
const SECRETO = "secreto-de-la-app-de-prueba";
const PALABRA = "palabra-de-verificacion-de-prueba";
const NUMERO = "109876543210";
const CUENTA = "201234567890";
const A = "+593990000001"; // número de prueba
const B = "+593990000002"; // no lo es

/* ============================================================ A. puras === */
console.log("\nA. Las piezas, sin servidor");

ok(!configuracionWhatsapp({}).habilitado && /WHATSAPP_ENABLED/.test(configuracionWhatsapp({}).falta ?? ""),
   "sin configurar, WhatsApp está apagado y dice por qué");
const nueva = configuracionWhatsapp({ WHATSAPP_ENABLED: "true", WHATSAPP_ACCESS_TOKEN: "t", WHATSAPP_PHONE_NUMBER_ID: "123", WHATSAPP_BUSINESS_ACCOUNT_ID: "9" });
ok(nueva.habilitado && nueva.meta?.version === "v27.0" && nueva.meta.numero === "123" && nueva.meta.cuenta === "9" && nueva.modo === "prueba",
   "con los nombres nuevos: Graph v27.0 por omisión y modo de prueba si no se dice otra cosa");
const vieja = configuracionWhatsapp({ WHATSAPP_PROVEEDOR: "meta", META_WHATSAPP_TOKEN: "t", META_WHATSAPP_PHONE_NUMBER_ID: "123", META_WHATSAPP_APP_SECRET: "s", META_WHATSAPP_VERIFY_TOKEN: "p" });
ok(vieja.habilitado && vieja.meta?.token === "t" && vieja.secretoApp === "s" && vieja.palabraVerificacion === "p",
   "los nombres de antes siguen valiendo");
ok(!configuracionWhatsapp({ WHATSAPP_ENABLED: "false", WHATSAPP_PROVEEDOR: "meta", META_WHATSAPP_TOKEN: "t", META_WHATSAPP_PHONE_NUMBER_ID: "1" }).habilitado,
   "y WHATSAPP_ENABLED=false apaga aunque estén");
const prueba = configuracionWhatsapp({ WHATSAPP_ENABLED: "true", WHATSAPP_ACCESS_TOKEN: "t", WHATSAPP_PHONE_NUMBER_ID: "1", WHATSAPP_TEST_RECIPIENTS: `${A}, +1 555 010 0000` });
ok(destinoPermitido(prueba, A).ok && destinoPermitido(prueba, "+15550100000").ok && !destinoPermitido(prueba, B).ok
   && destinoPermitido({ ...prueba, modo: "produccion" }, B).ok,
   "en modo de prueba solo se escribe a los números de prueba; en producción, a cualquiera");
ok(estadoTrasAviso("leido", "entregado") === null && estadoTrasAviso("entregado", "fallido") === null
   && estadoTrasAviso("enviado", "entregado") === "entregado" && estadoTrasAviso("incierto", "enviado") === "enviado"
   && estadoTrasAviso("entregado", "entregado") === null,
   "un estado solo avanza: llegar desordenado o repetido no lo hace retroceder");
const estados = leerEstadosMeta({ entry: [{ changes: [{ value: { statuses: [
  { id: "wamid.X", status: "failed", biz_opaque_callback_data: "tm:42", errors: [{ code: 131026, title: "Message undeliverable" }] },
  { id: "wamid.Y", status: "raro" },
] } }] }] });
ok(estados.length === 1 && estados[0].referencia === "tm:42" && estados[0].estado === "fallido" && /131026/.test(estados[0].error ?? ""),
   "de un aviso de Meta salen los estados, con nuestra referencia y el error; lo desconocido se ignora");
ok(pareceUnPrecio("El galón le sale a $1,25") && pareceUnPrecio("1.200 dólares") && !pareceUnPrecio("Le escribo los requisitos hoy"),
   "un importe se reconoce; un texto normal, no");
ok(pideBaja("BAJA") && pideBaja("stop") && !pideBaja("quiero dar de baja mi pedido de ayer") && pideAlta("Alta"),
   "«BAJA» y «STOP» piden la baja; una frase que la menciona, no");
const conRef = JSON.parse(peticionWhatsappTexto(configuracionWhatsappCasos({ WHATSAPP_ENABLED: "true", WHATSAPP_ACCESS_TOKEN: "t", WHATSAPP_PHONE_NUMBER_ID: "1" }),
  { destino: A, texto: "Hola", referencia: "tm:7" }).body);
ok(conRef.biz_opaque_callback_data === "tm:7" && conRef.type === "text", "cada respuesta lleva su referencia, que vuelve en los avisos de estado");
const crudo = Buffer.from('{"a":"ñ","b":1}');
ok(firmaMetaValida(crudo, firmaMeta(crudo, "s"), "s") && !firmaMetaValida(Buffer.from('{"a": "ñ", "b": 1}'), firmaMeta(crudo, "s"), "s"),
   "la firma es de los bytes que llegaron: el mismo JSON escrito de otra forma no vale");

/* ===================================================== el Meta de mentira === */
const meta = { mensajes: [], consultas: [], correos: [] };
const fallar = { modo: null, veces: 0, plantillas: false };
const leer = (req) => new Promise((r) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => r(d)); });
let siguiente = 1;
const proveedor = createServer(async (req, res) => {
  const cuerpo = await leer(req);
  const responder = (estado, datos) => { res.writeHead(estado, { "content-type": "application/json" }); res.end(JSON.stringify(datos)); };
  if (req.url === "/correo") {
    const c = JSON.parse(cuerpo);
    meta.correos.push({ para: c.to[0], asunto: c.subject, texto: c.text });
    return responder(200, { id: `c${meta.correos.length}` });
  }
  if (req.headers.authorization !== `Bearer ${TOKEN}`) return responder(401, { error: { code: 190, message: "Invalid OAuth access token" } });
  if (req.method === "POST" && new RegExp(`^/v\\d+\\.\\d+/${NUMERO}/messages$`).test(req.url)) {
    const m = JSON.parse(cuerpo);
    if (m.type === "template" && fallar.plantillas) return responder(400, { error: { code: 132001, message: "Template does not exist" } });
    if (fallar.veces > 0 && m.type === "text") {
      fallar.veces--;
      if (fallar.modo === "503") return responder(503, { error: { code: 131016, message: "Service unavailable" } });
      if (fallar.modo === "400") return responder(400, { error: { code: 131026, message: "Message undeliverable" } });
      if (fallar.modo === "lento") {
        meta.mensajes.push(m); // le llegó a Meta, pero la respuesta no volverá a tiempo
        await pausa(3500);
        return responder(200, { messages: [{ id: `wamid.lento-${siguiente++}` }] });
      }
    }
    meta.mensajes.push(m);
    return responder(200, { messages: [{ id: `wamid.salida-${siguiente++}` }] });
  }
  if (req.method === "GET" && new RegExp(`^/v\\d+\\.\\d+/${NUMERO}\\?`).test(req.url)) {
    meta.consultas.push(req.url);
    return responder(200, { display_phone_number: "+1 555-010-0099", verified_name: "Distrisel Prueba", quality_rating: "GREEN", id: NUMERO });
  }
  if (req.method === "GET" && new RegExp(`^/v\\d+\\.\\d+/${CUENTA}/message_templates`).test(req.url)) {
    meta.consultas.push(req.url);
    return responder(200, { data: [
      { name: "alerta_distrisel", status: "APPROVED", category: "UTILITY", language: "es" },
      { name: "promo_navidad", status: "APPROVED", category: "MARKETING", language: "es" },
    ] });
  }
  responder(404, {});
});
await new Promise((r) => proveedor.listen(3992, "127.0.0.1", r));

/* ============================================================ el servidor === */
if (await fetch(BASE + "/ingresar").then(() => true, () => false)) {
  console.log("El puerto 3108 ya está ocupado: pare ese servidor (pkill -f \"[n]ext-server\") y vuelva a empezar.");
  proveedor.close();
  process.exit(1);
}
const sembrar = spawnSync(process.execPath, ["--experimental-strip-types", "scripts/seed.ts"], {
  env: { ...process.env, DATABASE_PATH: RUTA, NODE_ENV: "development" }, encoding: "utf8",
});
if (sembrar.status !== 0) console.log(sembrar.stderr);

const CORREO = { CORREO_API_URL: `${META_URL}/correo`, CORREO_API_CLAVE: "clave-correo", CORREO_REMITENTE: "Distrisel <avisos@distrisel.example>" };
const WHATSAPP = {
  WHATSAPP_ENABLED: "true", WHATSAPP_ACCESS_TOKEN: TOKEN, WHATSAPP_PHONE_NUMBER_ID: NUMERO, WHATSAPP_BUSINESS_ACCOUNT_ID: CUENTA,
  WHATSAPP_VERIFY_TOKEN: PALABRA, META_APP_SECRET: SECRETO, META_API_URL: META_URL,
  WHATSAPP_TEST_RECIPIENTS: A, WHATSAPP_TEMPLATE_ALERT: "alerta_distrisel", WHATSAPP_TIMEOUT_MS: "2000",
};
let servidor = null;
let registro = "";
const vivo = () => servidor.exitCode === null && servidor.signalCode === null;
async function arrancar(entorno) {
  for (let intento = 0; intento < 5; intento++) {
    servidor = spawn("npx", ["next", "start", "-p", "3108"], {
      env: { ...process.env, DATABASE_PATH: RUTA, NODE_ENV: "production", RENDER_EXTERNAL_URL: BASE, ...CORREO, ...entorno },
      detached: true, stdio: ["ignore", "pipe", "pipe"],
    });
    servidor.stdout.on("data", (d) => (registro += d));
    servidor.stderr.on("data", (d) => (registro += d));
    for (let i = 0; i < 60 && vivo(); i++) {
      try { if ((await fetch(BASE + "/ingresar")).ok) return; } catch { /* aún no */ }
      await pausa(500);
    }
    await pausa(1000);
  }
}
async function pararServidor() {
  try { process.kill(-servidor.pid, "SIGKILL"); } catch { /* ya no está */ }
  for (let i = 0; i < 100 && vivo(); i++) await pausa(200);
  for (let i = 0; i < 40 && await fetch(BASE + "/ingresar").then(() => true, () => false); i++) await pausa(250);
}
const parar = () => { try { process.kill(-servidor.pid, "SIGTERM"); } catch { /* ya no está */ } proveedor.close(); };
process.on("exit", parar);
for (const senal of ["SIGINT", "SIGTERM"]) process.on(senal, () => { parar(); process.exit(1); });

const db = new Database(RUTA);
const uno = (sql, ...p) => db.prepare(sql).get(...p);
const q = (sql, ...p) => db.prepare(sql).all(...p);
async function hasta(condicion, ms = 10000) {
  for (let t = 0; t < ms; t += 200) { if (condicion()) return true; await pausa(200); }
  return Boolean(condicion());
}
const firmado = (cuerpo) => ({ "content-type": "application/json", "x-hub-signature-256": firmaMeta(Buffer.from(cuerpo), SECRETO) });
const avisar = (datos, cabeceras) => {
  const cuerpo = typeof datos === "string" ? datos : JSON.stringify(datos);
  return fetch(BASE + "/api/whatsapp", { method: "POST", headers: cabeceras ?? firmado(cuerpo), body: cuerpo });
};
const entrante = (de, nombre, id, texto) => ({ object: "whatsapp_business_account", entry: [{ id: CUENTA, changes: [{ field: "messages", value: {
  messaging_product: "whatsapp", metadata: { phone_number_id: NUMERO },
  contacts: [{ wa_id: de.slice(1), profile: { name: nombre } }],
  messages: [{ from: de.slice(1), id, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: texto } }],
} }] }] });
const estado = (wamid, status, extra = {}) => ({ object: "whatsapp_business_account", entry: [{ id: CUENTA, changes: [{ field: "messages", value: {
  messaging_product: "whatsapp", metadata: { phone_number_id: NUMERO },
  statuses: [{ id: wamid, status, timestamp: String(Math.floor(Date.now() / 1000)), recipient_id: A.slice(1), ...extra }],
} }] }] });

/* ============================================================ B. apagado === */
console.log("\nB. Sin WhatsApp: la plataforma sigue como siempre");
await arrancar({ WHATSAPP_ENABLED: "false" });
const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const esRecursoExterno = (t) => /ERR_CERT_AUTHORITY_INVALID|ERR_CONNECTION_RESET|ERR_CONNECTION_REFUSED|fonts\.(googleapis|gstatic)|tile\.openstreetmap/.test(t);
let reiniciando = false;
async function pestana() {
  const p = await (await navegador.newContext()).newPage();
  p.on("pageerror", (e) => errores.push("pageerror: " + e.message));
  p.on("console", (m) => { if (m.type() === "error" && !reiniciando && !esRecursoExterno(m.text())) errores.push(m.text()); });
  return p;
}
ok((await fetch(BASE + `/api/whatsapp?hub.mode=subscribe&hub.verify_token=${PALABRA}&hub.challenge=1`)).status === 404
   && (await avisar(entrante(A, "Pedro", "wamid.apagado", "Hola"))).status === 404,
   "apagado, el webhook no existe: ni el alta ni los avisos firmados");
const adminAp = await pestana();
await entrarAlPortal(adminAp, BASE, "admin@distrisel.com.ec", "Admin2026!");
await adminAp.goto(BASE + "/portal/whatsapp");
ok(/no está activado/.test(await adminAp.locator("main").innerText()), "la bandeja abre y dice que WhatsApp no está activado");
await adminAp.goto(BASE + "/admin/estado");
ok(await adminAp.locator('[data-servicio="whatsapp"]').getAttribute("data-estado") === "desactivado"
   && /a propósito/.test(await adminAp.locator('[data-servicio="whatsapp"] [data-motivo]').innerText()),
   "y «Estado del sistema» lo da por desactivado a propósito, no por caído");
await adminAp.context().close();
reiniciando = true;
await pararServidor();

/* ===================================================== C. el webhook === */
await arrancar(WHATSAPP);
reiniciando = false;
console.log("\nC. El webhook: la palabra y la firma");
const alta = (palabra) => fetch(BASE + `/api/whatsapp?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(palabra)}&hub.challenge=desafio-123`);
const malaAlta = await alta("otra");
const buenaAlta = await alta(PALABRA);
ok(malaAlta.status === 403 && buenaAlta.status === 200 && (await buenaAlta.text()) === "desafio-123",
   "el alta en Meta: con otra palabra, 403; con la buena, repite el desafío");
const cuerpoBueno = JSON.stringify(entrante(A, "Pedro Pesca", "wamid.e1", "Hola, ¿despachan diésel a Posorja?"));
ok((await avisar(cuerpoBueno, { "content-type": "application/json" })).status === 401
   && (await avisar(cuerpoBueno, { "content-type": "application/json", "x-hub-signature-256": firmaMeta(Buffer.from(cuerpoBueno), "otro") })).status === 401,
   "sin firma, o firmado con otro secreto, se rechaza");
const reescrito = JSON.stringify(JSON.parse(cuerpoBueno), null, 1);
ok((await avisar(reescrito, { "content-type": "application/json", "x-hub-signature-256": firmaMeta(Buffer.from(cuerpoBueno), SECRETO) })).status === 401,
   "y la firma de un cuerpo no vale para el mismo JSON escrito de otra forma");
ok(!uno("SELECT 1 FROM ticket_messages WHERE externo_id = 'wamid.e1'") && !uno("SELECT ultimo_exito FROM servicios_estado WHERE servicio = 'whatsapp_entrada'")?.ultimo_exito,
   "lo no firmado no deja nada: ni mensaje ni «última comunicación»");
const grande = await fetch(BASE + "/api/whatsapp", { method: "POST", headers: { "content-type": "application/json", "content-length": "2000000" }, body: "x".repeat(2_000_000) }).catch(() => null);
ok(grande?.status === 413, "un cuerpo de más de un mega no se lee");

/* ====================================== D. entrantes, contactos, bandeja === */
console.log("\nD. Mensajes que llegan, contactos y bandeja");
ok((await avisar(cuerpoBueno)).status === 200, "un aviso bien firmado entra");
const caso = () => uno("SELECT * FROM tickets WHERE guest_phone = ?", A);
ok(caso()?.canal === "whatsapp" && uno("SELECT COUNT(*) AS n FROM whatsapp_contactos WHERE telefono = ?", A).n === 1,
   "abre un ticket del canal WhatsApp y un contacto para ese número");
await avisar(cuerpoBueno);
await avisar(entrante(A, "Pedro Pesca", "wamid.e2", "Somos tres barcos."));
ok(uno("SELECT COUNT(*) AS n FROM ticket_messages WHERE ticket_id = ?", caso().id).n === 2
   && uno("SELECT COUNT(*) AS n FROM tickets WHERE guest_phone = ?", A).n === 1
   && uno("SELECT COUNT(*) AS n FROM whatsapp_contactos WHERE telefono = ?", A).n === 1,
   "el mismo aviso repetido no se registra dos veces, y otro mensaje va al mismo caso y al mismo contacto");
ok(Boolean(uno("SELECT ultimo_exito FROM servicios_estado WHERE servicio = 'whatsapp_entrada'")?.ultimo_exito),
   "el estado del sistema anota la última comunicación de Meta");

const ana = await pestana();
await entrarAlPortal(ana, BASE, "soporte@distrisel.com.ec", "Soporte2026!");
await ana.goto(BASE + "/portal/whatsapp");
const fila = ana.locator(`[data-conversacion="${A}"]`);
ok(await fila.count() === 1 && /Pedro Pesca/.test(await fila.innerText()) && /Espera respuesta/.test(await fila.innerText()),
   "la bandeja lo enseña en «Sin atender», con el nombre de su perfil");
ok(await ana.locator('nav a[href="/portal/whatsapp"]').count() > 0, "y está en el menú del portal");
// Una cuenta de cliente con ese móvil: se propone unirla, no se une sola.
const cliente = uno("SELECT id, name FROM users WHERE email = 'cliente@navieraguayas.com'");
const cuentasAntes = uno("SELECT COUNT(*) AS n FROM users").n;
db.prepare("UPDATE users SET phone = '099 000 0001' WHERE id = ?").run(cliente.id);
await ana.reload();
ok(!uno("SELECT user_id FROM whatsapp_contactos WHERE telefono = ?", A).user_id && await fila.locator(`[data-vincular="${cliente.id}"]`).count() === 1,
   "si el móvil es el de una cuenta, se propone unirlo, pero no se une solo");
await fila.locator(`[data-vincular="${cliente.id}"]`).click();
await hasta(() => uno("SELECT user_id FROM whatsapp_contactos WHERE telefono = ?", A).user_id === cliente.id);
ok(uno("SELECT user_id FROM whatsapp_contactos WHERE telefono = ?", A).user_id === cliente.id && caso().user_id === cliente.id
   && uno("SELECT COUNT(*) AS n FROM users").n === cuentasAntes
   && q("SELECT 1 FROM audit_log WHERE action = 'whatsapp.vincular'").length === 1,
   "al unirlo, el contacto y su caso quedan en la cuenta del cliente, sin crear ninguna cuenta nueva, y consta en la bitácora");
await ana.goto(BASE + "/portal/whatsapp?filtro=sin-asignar");
await ana.locator(`[data-conversacion="${A}"] [data-tomar]`).click();
await hasta(() => caso().assigned_to !== null);
ok(caso().assigned_to === uno("SELECT id FROM users WHERE email = 'soporte@distrisel.com.ec'").id, "«Tomarlo» se lo asigna a quien lo pulsa");

/* ========================================= E. responder y los estados === */
console.log("\nE. Responder, y los estados de entrega");
await ana.goto(BASE + `/portal/tickets/${caso().id}`);
await ana.click('[data-pestana="whatsapp"]');
const redactor = ana.locator('[data-redactor] textarea[name="body"]');
const enviar = async (texto) => { await redactor.fill(texto); await ana.click("[data-enviar]"); await ana.waitForTimeout(900); };
const salida = (texto) => uno("SELECT * FROM ticket_messages WHERE body = ?", texto);

await enviar("Hola Pedro, sí despachamos a Posorja. ¿Para cuándo lo necesita?");
const r1 = salida("Hola Pedro, sí despachamos a Posorja. ¿Para cuándo lo necesita?");
const enMeta = meta.mensajes.at(-1);
ok(enMeta?.type === "text" && enMeta.to === A.slice(1) && enMeta.biz_opaque_callback_data === `tm:${r1?.id}` && r1?.entrega === "enviado" && r1.externo_id?.startsWith("wamid.salida-"),
   "la respuesta sale como texto al número del caso, con su referencia, y queda «enviado» con el identificador de Meta");
await avisar(estado(r1.externo_id, "delivered"));
await avisar(estado(r1.externo_id, "read"));
await avisar(estado(r1.externo_id, "delivered"));
await avisar(estado(r1.externo_id, "read"));
ok(salida(r1.body).entrega === "leido", "entregado y leído; un «entregado» que llega tarde no lo hace retroceder, y repetirlo no cambia nada");
await ana.reload();
ok(await ana.locator(`[data-entrega="leido"]`).count() === 1, "el hilo enseña al equipo que lo leyó");

const antes = meta.mensajes.length;
await ana.click('[data-pestana="interna"]');
await redactor.fill("Nota: Pedro es el armador de los tres barcos; confirmar volumen.");
await ana.click("[data-enviar]");
await hasta(() => salida("Nota: Pedro es el armador de los tres barcos; confirmar volumen."));
await pausa(800);
ok(meta.mensajes.length === antes && !JSON.stringify(meta.mensajes).includes("armador")
   && salida("Nota: Pedro es el armador de los tres barcos; confirmar volumen.").entrega === null,
   "una nota interna no sale por WhatsApp: no tiene estado de entrega y Meta no la recibe");
await ana.click('[data-pestana="whatsapp"]');

await enviar("El galón le sale a $1,25 puesto en Posorja.");
ok(meta.mensajes.length === antes && !salida("El galón le sale a $1,25 puesto en Posorja.")
   && /no se envían precios/.test(await ana.locator("[data-redactor]").innerText()),
   "un precio no sale por WhatsApp: se explica y el texto sigue en el redactor");

fallar.modo = "503"; fallar.veces = 1;
await enviar("Le confirmo el despacho para el jueves.");
await hasta(() => salida("Le confirmo el despacho para el jueves.")?.entrega === "pendiente");
const r2 = salida("Le confirmo el despacho para el jueves.");
ok(r2?.entrega === "pendiente" && r2.entrega_intentos === 1 && /se reintentará solo/i.test(await ana.locator("[data-redactor]").innerText()),
   "si Meta dice «ahora no» (503), se queda en la cola, se avisa y se reintentará solo");
db.prepare("UPDATE ticket_messages SET entrega_siguiente = datetime('now', '-1 minute') WHERE id = ?").run(r2.id);
db.prepare("UPDATE settings SET value = '2000-01-01 00:00:00' WHERE key = 'estado_ultima_pasada'").run();
await fetch(BASE + "/api/salud");
ok(await hasta(() => salida(r2.body).entrega === "enviado"), "y la pasada lo envía cuando toca");
ok(meta.mensajes.filter((m) => m.text?.body === r2.body).length === 1, "una sola vez");

fallar.modo = "lento"; fallar.veces = 1;
await enviar("¿Me confirma la dirección exacta del muelle?");
await hasta(() => salida("¿Me confirma la dirección exacta del muelle?")?.entrega === "incierto", 8000);
await ana.waitForTimeout(500);
const r3 = salida("¿Me confirma la dirección exacta del muelle?");
ok(r3?.entrega === "incierto" && /No se reenviará solo/.test(await ana.locator("[data-redactor]").innerText()),
   "si Meta no contesta a tiempo, queda «sin confirmar»: pudo llegar");
db.prepare("UPDATE settings SET value = '2000-01-01 00:00:00' WHERE key = 'estado_ultima_pasada'").run();
await fetch(BASE + "/api/salud");
await pausa(2500);
ok(meta.mensajes.filter((m) => m.text?.body === r3.body).length === 1 && salida(r3.body).entrega === "incierto",
   "y nadie lo reenvía solo: Meta lo recibió una vez y así se queda");
await avisar(estado("wamid.recuperado-1", "delivered", { biz_opaque_callback_data: `tm:${r3.id}` }));
ok(salida(r3.body).entrega === "entregado" && salida(r3.body).externo_id === "wamid.recuperado-1",
   "el aviso de estado de Meta trae nuestra referencia: se sabe que llegó y cuál es, sin reenviarlo");

fallar.modo = "lento"; fallar.veces = 1;
await enviar("Le paso el número del capitán de puerto.");
await hasta(() => salida("Le paso el número del capitán de puerto.")?.entrega === "incierto", 8000);
const r4 = salida("Le paso el número del capitán de puerto.");
await ana.reload();
ok(await ana.locator(`[data-entrega="incierto"] [data-reenviar]`).count() === 1, "uno sin confirmar se puede reenviar, a mano");
await ana.locator(`[data-entrega="incierto"] [data-reenviar]`).click();
await hasta(() => salida(r4.body).entrega === "enviado");
ok(salida(r4.body).entrega === "enviado" && meta.mensajes.filter((m) => m.text?.body === r4.body).length === 2
   && q("SELECT 1 FROM audit_log WHERE action = 'whatsapp.reenviar'").length === 1,
   "y al reenviarlo sale otra vez, por decisión de una persona, y consta en la bitácora");

await avisar(estado(salida(r4.body).externo_id, "failed", { errors: [{ code: 131026, title: "Message undeliverable" }] }));
ok(salida(r4.body).entrega === "fallido" && /131026/.test(salida(r4.body).entrega_detalle ?? "")
   && uno("SELECT COUNT(*) AS n FROM notificaciones WHERE evento = 'whatsapp_no_entregado'").n >= 1,
   "si Meta avisa de que no se entregó, queda «no entregado» con el motivo y avisa en la campana");

fallar.modo = "400"; fallar.veces = 1;
// Tras recargar, el redactor vuelve a su pestaña de siempre (el caso ya es de una cuenta).
await ana.click('[data-pestana="whatsapp"]');
await enviar("Este no va a salir.");
await ana.waitForSelector("text=WhatsApp no aceptó el mensaje", { timeout: 8000 }).catch(() => {});
if (salida("Este no va a salir.") || await redactor.inputValue() !== "Este no va a salir.") {
  console.log("    (diagnóstico)", JSON.stringify(salida("Este no va a salir.")), JSON.stringify(await redactor.inputValue()),
    (await ana.locator("[data-redactor]").innerText()).slice(0, 300).replace(/\s+/g, " "));
}
ok(!salida("Este no va a salir.") && await redactor.inputValue() === "Este no va a salir."
   && /WhatsApp no aceptó el mensaje/.test(await ana.locator("[data-redactor]").innerText()),
   "si Meta lo rechaza para siempre, no se registra y el texto sigue en el redactor");

/* ======================================= F. ventana, baja y modo de prueba === */
console.log("\nF. La ventana de 24 horas, la baja y el modo de prueba");
await avisar(entrante(A, "Pedro Pesca", "wamid.baja", "BAJA"));
ok(Boolean(uno("SELECT baja_el FROM whatsapp_contactos WHERE telefono = ?", A).baja_el), "«BAJA» deja anotado que no quiere WhatsApp");
const n0 = meta.mensajes.length;
await ana.reload();
await ana.click('[data-pestana="whatsapp"]');
await enviar("¿Sigue interesado?");
ok(meta.mensajes.length === n0 && !salida("¿Sigue interesado?") && /pidió no recibir WhatsApp/.test(await ana.locator("[data-redactor]").innerText()),
   "y ya no se le escribe por WhatsApp");
await ana.goto(BASE + "/portal/whatsapp?filtro=todos");
ok(/Pidió no recibir WhatsApp/.test(await ana.locator(`[data-conversacion="${A}"]`).innerText()), "la bandeja lo dice");
await avisar(entrante(A, "Pedro Pesca", "wamid.alta", "ALTA"));
ok(!uno("SELECT baja_el FROM whatsapp_contactos WHERE telefono = ?", A).baja_el, "«ALTA» lo deshace");

db.prepare("UPDATE ticket_messages SET created_at = datetime('now', '-25 hours') WHERE ticket_id = ? AND author_role IN ('customer','visitor')").run(caso().id);
db.prepare("UPDATE whatsapp_contactos SET ultimo_entrante = datetime('now', '-25 hours') WHERE telefono = ?").run(A);
await ana.goto(BASE + `/portal/tickets/${caso().id}`);
await ana.click('[data-pestana="whatsapp"]');
ok(/más de 24 horas/.test(await ana.locator("[data-destino]").innerText()) && await ana.locator("[data-abrir-whatsapp]").count() === 1,
   "pasadas 24 horas desde su último mensaje, no se le escribe desde la plataforma: se ofrece su teléfono");

await avisar(entrante(B, "Rosa Mar", "wamid.b1", "Buenas, ¿tienen fuel oil?"));
const casoB = uno("SELECT * FROM tickets WHERE guest_phone = ?", B);
ok(Boolean(casoB) && uno("SELECT COUNT(*) AS n FROM whatsapp_contactos WHERE telefono = ?", B).n === 1, "en modo de prueba también se recibe a cualquiera");
const n1 = meta.mensajes.length;
await ana.goto(BASE + `/portal/tickets/${casoB.id}`);
ok(/modo de prueba/.test(await ana.locator("[data-destino]").innerText()), "el redactor avisa de que a ese número no le saldrá");
await ana.click('[data-pestana="whatsapp"]');
await enviar("Hola Rosa, sí tenemos.");
ok(meta.mensajes.length === n1 && !salida("Hola Rosa, sí tenemos.") && /modo de prueba/.test(await ana.locator("[data-redactor]").innerText()),
   "y no le responde: en modo de prueba solo se escribe a los números de prueba");

/* =================================== G. estado del sistema y avisos === */
console.log("\nG. Estado del sistema, la prueba de conexión y el respaldo por correo");
const admin = await pestana();
await entrarAlPortal(admin, BASE, "admin@distrisel.com.ec", "Admin2026!");
await admin.goto(BASE + "/admin/estado");
const tarjeta = () => admin.locator('[data-servicio="whatsapp"]').innerText();
ok(/prueba: solo 1 número/.test(await tarjeta()) && /v27\.0/.test(await tarjeta()) && /Contactos/.test(await tarjeta()),
   "«Estado del sistema» enseña el modo, la versión de la Graph API y los contactos");
await admin.locator("[data-probar-whatsapp] button").click();
await hasta(() => meta.consultas.length >= 2);
await admin.reload();
ok(/\+1 555-010-0099/.test(await tarjeta()) && /Distrisel Prueba/.test(await tarjeta()) && /alerta_distrisel \(approved, utility\)/.test(await tarjeta())
   && /marketing/.test(await tarjeta()),
   "«Probar la conexión» pregunta a Meta por el número y las plantillas, y avisa de una de marketing");
const vista = await (await admin.request.get(BASE + "/api/estado")).text();
const pagina = await admin.content();
ok(![TOKEN, SECRETO, PALABRA].some((s) => vista.includes(s) || pagina.includes(s)), "ni la pantalla ni su refresco llevan el token, el secreto ni la palabra");

// Un destinatario con su consentimiento para WhatsApp, y la plantilla que Meta rechaza.
const f = admin.locator("[data-nuevo-destinatario]");
await f.locator('input[name="nombre"]').fill("Equipo técnico");
await f.locator('input[name="correo"]').fill("tecnico@distrisel.example");
await f.locator('input[name="telefono"]').fill("0990000001");
await f.locator('input[name="consiente"]').check();
await f.locator('button[type="submit"]').click();
await hasta(() => uno("SELECT 1 FROM alertas_destinatarios WHERE nombre = 'Equipo técnico'"));
ok(uno("SELECT por_whatsapp, whatsapp_consentido_el FROM alertas_destinatarios WHERE nombre = 'Equipo técnico'").whatsapp_consentido_el !== null,
   "un destinatario de los avisos recibe WhatsApp solo con su consentimiento anotado");
// Solo por WhatsApp: si llega un correo, es el respaldo.
await admin.reload();
const filaT = admin.locator('[data-destinatario="Equipo técnico"]');
await filaT.locator('input[name="por_correo"]').uncheck();
await filaT.locator('button:has-text("Guardar")').click();
await hasta(() => uno("SELECT por_correo FROM alertas_destinatarios WHERE nombre = 'Equipo técnico'").por_correo === 0);
fallar.plantillas = true;
while (new Date().getSeconds() > 40) await pausa(1000);
await admin.locator("[data-enviar-prueba] button").click();
await hasta(() => meta.correos.filter((c) => c.para === "tecnico@distrisel.example").length >= 1);
const wa = uno("SELECT * FROM alertas_envios WHERE canal = 'whatsapp' ORDER BY id DESC LIMIT 1");
ok(meta.correos.filter((c) => c.para === "tecnico@distrisel.example").length === 1 && /prueba/.test(meta.correos.at(-1)?.asunto ?? "")
   && /enviado por correo/.test(wa?.error ?? "") && wa.intentos >= 5,
   "a quien solo quería WhatsApp, si el WhatsApp del aviso falla, le llega por correo, una vez, y el WhatsApp no se reintenta");
db.prepare("UPDATE settings SET value = '2000-01-01 00:00:00' WHERE key = 'estado_ultima_pasada'").run();
await admin.request.get(BASE + "/api/estado");
ok(meta.correos.filter((c) => c.para === "tecnico@distrisel.example").length === 1, "otra pasada no repite nada");

/* ============================================= H. conservación y política === */
console.log("\nH. Conservación y política de datos");
db.prepare(
  `INSERT INTO tickets (code, subject, category, priority, status, canal, source, guest_name, guest_phone, closed_at, updated_at, created_at)
   VALUES ('TK-2025-0900', 'WhatsApp viejo', 'General', 'media', 'resuelto', 'whatsapp', 'telefono', 'Antiguo', '+593990000077',
           datetime('now', '-400 days'), datetime('now', '-400 days'), datetime('now', '-410 days'))`,
).run();
db.prepare("INSERT INTO whatsapp_contactos (telefono, ultimo_entrante, creado) VALUES ('+593990000088', datetime('now', '-400 days'), datetime('now', '-400 days'))").run();
db.prepare("INSERT INTO whatsapp_contactos (telefono, baja_el, ultimo_entrante, creado) VALUES ('+593990000099', datetime('now', '-400 days'), datetime('now', '-400 days'), datetime('now', '-400 days'))").run();
db.prepare("DELETE FROM settings WHERE key = 'ultima_purga'").run();
await admin.goto(BASE + "/admin");
ok(!uno("SELECT 1 FROM tickets WHERE code = 'TK-2025-0900'") && !uno("SELECT 1 FROM whatsapp_contactos WHERE telefono = '+593990000088'")
   && Boolean(uno("SELECT 1 FROM whatsapp_contactos WHERE telefono = '+593990000099'")) && Boolean(caso()),
   "pasado el plazo, se borra lo resuelto sin cuenta y el número sin conversaciones; quien pidió la baja se recuerda; lo de un cliente, no se toca");
await admin.goto(BASE + "/politica-de-datos");
ok(/WhatsApp de quien no tiene cuenta, una vez resueltas: 365 días/.test(await admin.locator("main").innerText()),
   "la política publicada dice cuánto se guardan las conversaciones de WhatsApp");

/* ===================================================== I. producción === */
console.log("\nI. En producción");
reiniciando = true;
await pararServidor();
await arrancar({ ...WHATSAPP, WHATSAPP_MODE: "production" });
reiniciando = false;
// La sesión de antes sigue valiendo: el servidor nuevo tiene la misma clave.
await ana.goto(BASE + `/portal/tickets/${casoB.id}`);
await ana.click('[data-pestana="whatsapp"]');
await enviar("Hola Rosa, sí tenemos fuel oil. ¿Le llamo para coordinar?");
await hasta(() => salida("Hola Rosa, sí tenemos fuel oil. ¿Le llamo para coordinar?"));
if (salida("Hola Rosa, sí tenemos fuel oil. ¿Le llamo para coordinar?")?.entrega !== "enviado") {
  console.log("    (diagnóstico)", JSON.stringify(salida("Hola Rosa, sí tenemos fuel oil. ¿Le llamo para coordinar?")), ana.url(),
    (await ana.locator("[data-redactor]").innerText().catch(() => "")).slice(0, 300).replace(/\s+/g, " "));
}
ok(salida("Hola Rosa, sí tenemos fuel oil. ¿Le llamo para coordinar?")?.entrega === "enviado" && meta.mensajes.at(-1)?.to === B.slice(1),
   "con WHATSAPP_MODE=production se responde a cualquier cliente dentro de su ventana");

ok(![TOKEN, SECRETO, PALABRA].some((s) => registro.includes(s)), "el registro del servidor no tiene el token, el secreto ni la palabra");

/* ================================================================ final === */
await navegador.close();
rmSync(carpeta, { recursive: true, force: true });
if (errores.length) {
  console.log("\nErrores de la página:");
  for (const e of [...new Set(errores)]) console.log("  ·", e);
}
console.log(`\n${n - fallos.length}/${n} comprobaciones correctas`);
process.exit(fallos.length || errores.length ? 1 : 0);
