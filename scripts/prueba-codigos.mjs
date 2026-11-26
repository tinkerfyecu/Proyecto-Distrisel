/**
 * Los códigos automáticos de los enlaces privados, de punta a punta: el enlace
 * sale solo por correo al emitir la oferta, el código llega por WhatsApp o SMS
 * cuando se pide, vence, vale una vez, se regenera, tiene límites, y un enlace
 * vencido se renueva solo hacia el correo de la cotización.
 *
 * Como no hay proveedores de verdad, se levantan unos de mentira en el 3996
 * —correo con la forma de Resend, la API de mensajes de Twilio y la de WhatsApp
 * Cloud de Meta— que guardan lo que reciben, y un servidor de la plataforma en
 * el 3104 con su propia base y los tres configurados. Nadie de Distrisel
 * interviene en el envío: el personal solo emite la oferta.
 *
 *   npm run build
 *   node scripts/prueba-codigos.mjs
 */
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import Database from "better-sqlite3";
import { cargarEntorno, entrarAlPortal } from "./ayuda-sesion.mjs";

cargarEntorno();

const BASE = "http://localhost:3104";
const PROVEEDOR = "http://127.0.0.1:3996";
const carpeta = mkdtempSync(join(tmpdir(), "distrisel-codigos-"));
const RUTA = join(carpeta, "codigos.db");

const fallos = [];
const errores = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };

/* ============================================== proveedores de mentira === */
const recibido = { correos: [], sms: [], whatsapp: [], rechazos: 0 };
const fallar = { sms: 0, whatsapp: 0 };
const CLAVE_CORREO = "clave-correo-de-prueba";
const TWILIO = { sid: "ACprueba0123", token: "token-twilio-de-prueba" };
const META = { token: "token-meta-de-prueba", numero: "1098765" };

/** La bandeja en el instante del envío: lo que espera se tiene que guardar cifrado. */
const enBandeja = () => db.prepare("SELECT canal, cuerpo FROM correos_salientes WHERE estado = 'enviando'").all();
const leer = (req) => new Promise((r) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => r(d)); });
const proveedor = createServer(async (req, res) => {
  const cuerpo = await leer(req);
  const auth = req.headers.authorization ?? "";
  const responder = (estado, datos) => { res.writeHead(estado, { "content-type": "application/json" }); res.end(JSON.stringify(datos)); };
  if (req.url === "/correo") {
    if (auth !== `Bearer ${CLAVE_CORREO}`) { recibido.rechazos++; return responder(401, {}); }
    const c = JSON.parse(cuerpo);
    recibido.correos.push({ para: c.to[0], asunto: c.subject, texto: c.text, de: c.from, bandeja: enBandeja() });
    return responder(200, { id: `correo-${recibido.correos.length}` });
  }
  if (req.url === `/2010-04-01/Accounts/${TWILIO.sid}/Messages.json`) {
    if (auth !== `Basic ${Buffer.from(`${TWILIO.sid}:${TWILIO.token}`).toString("base64")}`) { recibido.rechazos++; return responder(401, {}); }
    if (fallar.sms > 0) { fallar.sms--; return responder(500, { message: "caído" }); }
    const f = new URLSearchParams(cuerpo);
    recibido.sms.push({ para: f.get("To"), de: f.get("From"), texto: f.get("Body"), bandeja: enBandeja() });
    return responder(201, { sid: `SM${recibido.sms.length}` });
  }
  if (new RegExp(`^/v\\d+\\.\\d+/${META.numero}/messages$`).test(req.url)) {
    if (auth !== `Bearer ${META.token}`) { recibido.rechazos++; return responder(401, {}); }
    if (fallar.whatsapp > 0) { fallar.whatsapp--; return responder(500, { error: { message: "caído" } }); }
    recibido.whatsapp.push({ ...JSON.parse(cuerpo), bandeja: enBandeja() });
    return responder(200, { messages: [{ id: `wamid.${recibido.whatsapp.length}` }] });
  }
  responder(404, {});
});
await new Promise((r) => proveedor.listen(3996, "127.0.0.1", r));

/* ============================================ servidor de la plataforma === */
// Un servidor que quedó vivo de otra pasada contestaría en lugar del nuevo, con
// otra base: mejor no empezar.
if (await fetch(BASE + "/ingresar").then(() => true, () => false)) {
  console.log("El puerto 3104 ya está ocupado: pare ese servidor (pkill -f \"[n]ext-server\") y vuelva a empezar.");
  proveedor.close();
  process.exit(1);
}
const sembrar = spawnSync(process.execPath, ["--experimental-strip-types", "scripts/seed.ts"], {
  env: { ...process.env, DATABASE_PATH: RUTA, NODE_ENV: "development" }, encoding: "utf8",
});
if (sembrar.status !== 0) console.log(sembrar.stderr);
const CORREO = {
  CORREO_API_URL: `${PROVEEDOR}/correo`, CORREO_API_CLAVE: CLAVE_CORREO, CORREO_REMITENTE: "Distrisel <avisos@distrisel.example>",
};
const MENSAJES = {
  TWILIO_ACCOUNT_SID: TWILIO.sid, TWILIO_AUTH_TOKEN: TWILIO.token, TWILIO_SMS_FROM: "+15005550006", TWILIO_API_URL: PROVEEDOR,
  // Los nombres de antes, a propósito: tienen que seguir valiendo. En producción,
  // porque los códigos van al móvil de cada enlace.
  WHATSAPP_PROVEEDOR: "meta", WHATSAPP_MODE: "production", META_WHATSAPP_TOKEN: META.token, META_WHATSAPP_PHONE_NUMBER_ID: META.numero,
  META_WHATSAPP_PLANTILLA: "codigo_distrisel", META_API_URL: PROVEEDOR,
};
let servidor = null;
const vivo = () => servidor.exitCode === null && servidor.signalCode === null;
/**
 * Arranca el servidor con estos proveedores y espera a que conteste. Si el
 * anterior aún no soltó el puerto, el nuevo muere sin decir nada: se reintenta.
 */
async function arrancar(proveedores) {
  for (let intento = 0; intento < 5; intento++) {
    servidor = spawn("npx", ["next", "start", "-p", "3104"], {
      env: { ...process.env, DATABASE_PATH: RUTA, NODE_ENV: "production", RENDER_EXTERNAL_URL: BASE, ...proveedores },
      detached: true, stdio: "ignore",
    });
    for (let i = 0; i < 60 && vivo(); i++) {
      try { if ((await fetch(BASE + "/ingresar")).ok) return; } catch { /* aún no */ }
      await new Promise((r) => setTimeout(r, 500));
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}
/**
 * A la fuerza: con SIGTERM, Next deja de escuchar pero sigue atendiendo un rato las
 * conexiones abiertas, y Chromium reutiliza la suya; la primera página después del
 * reinicio la contestaba todavía el servidor viejo, con su configuración.
 */
async function pararServidor() {
  try { process.kill(-servidor.pid, "SIGKILL"); } catch { /* ya no está */ }
  for (let i = 0; i < 100 && vivo(); i++) await new Promise((r) => setTimeout(r, 200));
  for (let i = 0; i < 40 && await fetch(BASE + "/ingresar").then(() => true, () => false); i++) {
    await new Promise((r) => setTimeout(r, 250));
  }
}
/** Mientras se reinicia, las pestañas abiertas fallan al hablar con él: no son errores de la página. */
let reiniciando = false;
const parar = () => { try { process.kill(-servidor.pid, "SIGTERM"); } catch { /* ya no está */ } proveedor.close(); };
process.on("exit", parar);
// Cortado desde fuera (Ctrl+C, un «timeout»), el servidor del 3104 seguiría vivo y la
// pasada siguiente hablaría con él y con su base vieja.
for (const senal of ["SIGINT", "SIGTERM"]) process.on(senal, () => { parar(); process.exit(1); });
await arrancar({ ...CORREO, ...MENSAJES });

const db = new Database(RUTA);
const q = (sql, ...p) => db.prepare(sql).all(...p);
const uno = (sql, ...p) => db.prepare(sql).get(...p);
/** Espera a que el proveedor de mentira reciba algo nuevo (los envíos van sin esperar). */
async function esperar(condicion, ms = 8000) {
  for (let t = 0; t < ms; t += 200) { if (condicion()) return true; await new Promise((r) => setTimeout(r, 200)); }
  return false;
}
const urlEn = (texto, tipo) => (texto.match(new RegExp(`https?://\\S+/${tipo}/[A-Za-z0-9_-]+`)) || [])[0];
const codigoDe = (texto) => (texto.match(/\b\d{6}\b/) || [])[0];
const codigoWhatsapp = (m) => m.template.components[0].parameters[0].text;

const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const esRecursoExterno = (t) => /ERR_CERT_AUTHORITY_INVALID|ERR_CONNECTION_RESET|fonts\.(googleapis|gstatic)|status of 40[14]/.test(t);
async function pestaña() {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 1000 } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  p.on("pageerror", (e) => { if (!reiniciando) errores.push("pageerror: " + e.message); });
  p.on("console", (m) => { if (!reiniciando && m.type() === "error" && !esRecursoExterno(m.text())) errores.push(m.text()); });
  return p;
}
/** El texto de un elemento, o vacío si no está: que falle la comprobación, no el recorrido. */
const texto = async (p, sel) => ((await p.locator(sel).count()) ? await p.locator(sel).first().innerText() : "");
async function pedirCodigo(p, canal) {
  const boton = p.locator(`[data-pedir-codigo] form:has(input[name="canal"][value="${canal}"]) button`);
  if (!(await boton.count())) return "";
  await boton.click();
  await p.waitForTimeout(1500);
  return texto(p, "[data-pedir-codigo]");
}
async function escribirCodigo(p, codigo) {
  if (!(await p.locator("#pin").count())) return;
  await p.fill("#pin", codigo);
  await p.click('form[data-verificar-codigo] button[type="submit"]');
  await p.waitForTimeout(1300);
}
/** Mueve hacia atrás los retos del enlace: pasa el minuto de espera sin esperarlo. */
const retroceder = (enlaceId, minutos = 2) =>
  db.prepare(`UPDATE retos_verificacion SET creado = datetime(creado, '-${minutos} minutes') WHERE enlace_id = ?`).run(enlaceId);
const limpiarLimites = (enlaceId) => {
  db.prepare("DELETE FROM retos_verificacion WHERE enlace_id = ?").run(enlaceId);
  db.prepare("DELETE FROM intentos_ingreso").run();
};

/* ======================================== la cotización, sin intervenir === */
console.log("\nEl enlace sale solo al emitir la oferta");

const v = await pestaña();
await v.goto(BASE + "/solicitar-cotizacion?producto=diesel-2-industrial");
await v.fill("#nombre", "Andrés Vera");
await v.fill("#correo", "andres@camaronera.example");
await v.fill("#telefono", "099 555 1234");
await v.selectOption("#canal", "whatsapp");
await v.fill("#cantidad", "3000");
await v.fill("#direccionEntrega", "Camaronera El Oro, vía a Santa Rosa km 12");
await v.check('input[name="aceptaPolitica"]');
await v.click('form[data-solicitud-publica] button[type="submit"]');
await v.waitForSelector("[data-solicitud-recibida]");
const codigoCot = (await texto(v, "[data-solicitud-recibida]")).match(/COT-\d{4}-\d{4}/)[0];
const cot = uno("SELECT * FROM cotizaciones WHERE code = ?", codigoCot);
ok(await esperar(() => recibido.correos.some((c) => c.para === "andres@camaronera.example" && c.texto.includes(codigoCot))),
   "el recibo de la solicitud sale por correo de verdad (al proveedor), sin que nadie haga nada");

const ventas = await pestaña();
await entrarAlPortal(ventas, BASE, "ventas@distrisel.com.ec", "Ventas2026!");
await ventas.goto(`${BASE}/portal/cotizaciones/${cot.id}`);
ok(await ventas.locator('[data-envio-automatico="si"]').count() === 1,
   "la ficha dice que el enlace saldrá solo: hay móvil y proveedor");
const correosAntes = recibido.correos.length;
const f = ventas.locator("form[data-emitir-version]");
await f.locator("#precioUnitario").fill("2.4512");
await f.locator('button[type="submit"]').click();
await ventas.waitForTimeout(1500);
const enlace = uno("SELECT * FROM enlaces_privados WHERE cotizacion_id = ? AND revocado_el IS NULL", cot.id);
ok(enlace?.modo === "automatico" && enlace.telefono === "+593995551234" && enlace.canal === "whatsapp" && !enlace.pin_hash,
   "emitir la oferta crea el enlace automático: el móvil en formato internacional, por WhatsApp (el preferido), sin código fijo");
ok(await esperar(() => recibido.correos.length > correosAntes), "y el correo con el enlace sale solo");
const correoEnlace = recibido.correos.filter((c) => c.para === "andres@camaronera.example").at(-1);
const url = urlEn(correoEnlace.texto, "cotizacion");
const version = uno("SELECT * FROM cotizacion_versiones WHERE cotizacion_id = ?", cot.id);
const sinUrl = correoEnlace.texto.replace(url, "");
ok(Boolean(url) && !/\$|USD/.test(correoEnlace.texto) && !sinUrl.includes(String(version.total)) && !codigoDe(sinUrl),
   "el correo lleva el enlace; ni el precio ni ningún código");
ok(sinUrl.includes("WhatsApp") && sinUrl.includes("34") && !sinUrl.includes("555 1234") && !sinUrl.includes("995551234"),
   "dice por dónde llegará el código, con el número tapado");
ok(recibido.correos.filter((c) => c.para === "andres@camaronera.example").length === 2,
   "un solo aviso de la oferta: el correo con el enlace es el aviso");
ok(correoEnlace.bandeja.length === 1 && correoEnlace.bandeja[0].cuerpo && !correoEnlace.bandeja[0].cuerpo.includes(url.split("/cotizacion/")[1]),
   "mientras esperaba en la bandeja, el correo con el enlace estaba cifrado");
ok(uno("SELECT cuerpo FROM correos_salientes WHERE evento = 'enlace' ORDER BY id DESC LIMIT 1").cuerpo === "",
   "y quedó vacío al enviarse");
ok(recibido.whatsapp.length === 0 && recibido.sms.length === 0, "todavía no se mandó ningún código: nadie lo ha pedido");

/* ============================================================ el código === */
console.log("\nEl código, cuando se pide");

const resp = await v.goto(url);
ok(await v.locator("[data-pedir-codigo]").count() === 1 && await v.locator("[data-cotizacion-privada]").count() === 0,
   "el enlace solo enseña cómo pedir el código");
const pagina = await v.content();
ok(!pagina.includes("995551234") && !pagina.includes("555 1234") && !pagina.includes(codigoCot),
   "sin el número completo ni el código de la cotización en la página");
ok(resp.headers()["referrer-policy"] === "no-referrer", "con las mismas cabeceras de siempre en un enlace privado");
const botones = await v.locator("[data-pedir-codigo] form button").allInnerTexts();
ok(botones[0].includes("WhatsApp") && botones.some((b) => b.includes("SMS")), "WhatsApp primero —el que prefirió— y SMS como alternativa");
const aviso = await pedirCodigo(v, "whatsapp");
ok(await esperar(() => recibido.whatsapp.length === 1), "pedirlo manda un WhatsApp, sin intervención de nadie");
const w1 = recibido.whatsapp[0];
const c1 = codigoWhatsapp(w1);
ok(w1.to === "593995551234" && w1.template.name === "codigo_distrisel" && /^\d{6}$/.test(c1)
   && w1.template.components[1].parameters[0].text === c1,
   "a ese móvil, con la plantilla de autenticación y el código en el cuerpo y en el botón");
ok(aviso.includes("WhatsApp") && aviso.includes("34") && aviso.includes("minutos"), "la página dice por dónde salió y cuándo vence");
const reto1 = uno("SELECT * FROM retos_verificacion WHERE enlace_id = ? ORDER BY id DESC LIMIT 1", enlace.id);
ok(reto1.codigo_hash && !reto1.codigo_hash.includes(c1), "en la base queda la firma del código, no el código");
ok(w1.bandeja.length === 1 && w1.bandeja[0].canal === "whatsapp" && w1.bandeja[0].cuerpo && !w1.bandeja[0].cuerpo.includes(c1),
   "el mensaje con el código esperó cifrado en la bandeja");
ok(!q("SELECT cuerpo, destinatario, asunto FROM correos_salientes").some((r) => JSON.stringify(r).includes(c1)),
   "y se vació al enviarse: no queda en ningún sitio");

await escribirCodigo(v, c1 === "000000" ? "111111" : "000000");
ok((await texto(v, "[data-error-accion]")).includes("no es correcto"), "un código equivocado no abre nada");
await escribirCodigo(v, c1);
ok(await v.locator("[data-cotizacion-privada]").count() === 1, "el código correcto abre la cotización");
const galleta = (await v.context().cookies()).find((c) => /cotizacion/i.test(c.name));
ok(galleta?.httpOnly && ["Strict", "Lax"].includes(galleta.sameSite),
   "la sesión del enlace es una cookie que la página no puede leer ni otro sitio mandar");
ok(uno("SELECT verificado_el FROM enlaces_privados WHERE id = ?", enlace.id).verificado_el, "y el móvil queda verificado");

const v2 = await pestaña();
await v2.goto(url);
await escribirCodigo(v2, c1);
ok(await v2.locator("[data-cotizacion-privada]").count() === 0 && (await texto(v2, "[data-error-accion]")).includes("pida el código"),
   "el mismo código no vale dos veces, ni en otro navegador");
const espera = await pedirCodigo(v2, "whatsapp");
ok(espera.includes("Espere") && recibido.whatsapp.length === 1, "pedir otro enseguida no manda nada: hay que esperar un minuto");

/* ============================================ regenerar, vencer, límites === */
console.log("\nRegenerar, vencer y limitar");

retroceder(enlace.id);
await pedirCodigo(v2, "whatsapp");
await esperar(() => recibido.whatsapp.length === 2);
const cA = codigoWhatsapp(recibido.whatsapp[1]);
retroceder(enlace.id);
await pedirCodigo(v2, "sms");
ok(await esperar(() => recibido.sms.length === 1), "también por SMS, si se elige");
const s1 = recibido.sms[0];
const cB = codigoDe(s1.texto);
ok(s1.para === "+593995551234" && s1.de === "+15005550006" && /^\d{6}$/.test(cB)
   && !/https?:|\$|USD|COT-/.test(s1.texto),
   "el SMS va al mismo móvil, con el código y sin enlace, precio ni código de cotización");
ok(uno("SELECT COUNT(*) AS n FROM retos_verificacion WHERE enlace_id = ? AND anulado_el IS NULL AND usado_el IS NULL", enlace.id).n === 1,
   "pedir uno nuevo anula el anterior: solo queda uno vivo");
if (cA !== cB) {
  await escribirCodigo(v2, cA);
  ok((await texto(v2, "[data-error-accion]")).includes("no es correcto"), "el código anterior ya no vale");
} else ok(true, "el código anterior ya no vale (coincidió por azar con el nuevo)");
await escribirCodigo(v2, cB);
ok(await v2.locator("[data-cotizacion-privada]").count() === 1, "el nuevo sí");

// Cinco por hora y enlace.
const v3 = await pestaña();
await v3.goto(url);
for (let i = 0; i < 2; i++) { retroceder(enlace.id); await pedirCodigo(v3, "whatsapp"); }
retroceder(enlace.id);
const tope = await pedirCodigo(v3, "whatsapp");
ok(tope.includes("última hora") && uno("SELECT COUNT(*) AS n FROM retos_verificacion WHERE enlace_id = ? AND creado > datetime('now','-1 hour')", enlace.id).n === 5,
   "el sexto código en una hora no se manda: cinco por hora y enlace");

// Vence.
limpiarLimites(enlace.id);
await v3.goto(url);
await pedirCodigo(v3, "whatsapp");
await esperar(() => recibido.whatsapp.length >= 5);
const cV = codigoWhatsapp(recibido.whatsapp.at(-1));
db.prepare("UPDATE retos_verificacion SET vence_el = datetime('now', '-1 minute') WHERE enlace_id = ?").run(enlace.id);
await escribirCodigo(v3, cV);
ok((await texto(v3, "[data-error-accion]")).includes("venció") && await v3.locator("[data-cotizacion-privada]").count() === 0,
   "un código vencido no abre nada, aunque sea el correcto");

// Cinco intentos por código.
limpiarLimites(enlace.id);
await v3.goto(url);
await pedirCodigo(v3, "whatsapp");
await esperar(() => recibido.whatsapp.length >= 6);
const cI = codigoWhatsapp(recibido.whatsapp.at(-1));
const malo = cI === "000000" ? "111111" : "000000";
for (let i = 0; i < 5; i++) await escribirCodigo(v3, malo);
ok((await texto(v3, "[data-error-accion]")).includes("Demasiados intentos")
   && uno("SELECT anulado_el FROM retos_verificacion WHERE enlace_id = ? ORDER BY id DESC LIMIT 1", enlace.id).anulado_el,
   "al quinto intento fallido el código se anula");
await escribirCodigo(v3, cI);
ok(await v3.locator("[data-cotizacion-privada]").count() === 0, "y ni el correcto abre después: el enlace queda bloqueado un rato");

// El proveedor falla.
limpiarLimites(enlace.id);
fallar.whatsapp = 1;
const enviadosAntes = recibido.whatsapp.length;
await v3.goto(url);
const caido = await pedirCodigo(v3, "whatsapp");
ok(caido.includes("No pudimos enviarle") && recibido.whatsapp.length === enviadosAntes,
   "si el proveedor falla, se dice en el momento");
const fallido = uno("SELECT * FROM correos_salientes WHERE canal = 'whatsapp' ORDER BY id DESC LIMIT 1");
ok(fallido.estado === "error" && fallido.intentos >= 8 && fallido.cuerpo === ""
   && !uno("SELECT codigo_hash FROM retos_verificacion WHERE enlace_id = ? ORDER BY id DESC LIMIT 1", enlace.id).codigo_hash,
   "y ese código se anula y no se reintenta más tarde, cuando ya no serviría");
const otraVez = await pedirCodigo(v3, "whatsapp");
ok(otraVez.includes("Le enviamos") && await esperar(() => recibido.whatsapp.length === enviadosAntes + 1),
   "pedirlo otra vez funciona enseguida: el que falló no cuenta para la espera");

// Veinte por hora desde una misma red, aunque sean enlaces distintos.
const cuotaRed = uno("SELECT clave FROM intentos_ingreso WHERE clave LIKE 'cuota:envio-codigo:%'");
ok(Boolean(cuotaRed), "cada código pedido cuenta para la red desde la que se pide");
db.prepare("DELETE FROM retos_verificacion WHERE enlace_id = ?").run(enlace.id);
db.prepare("UPDATE intentos_ingreso SET fallos = 20 WHERE clave = ?").run(cuotaRed?.clave ?? "");
const enviadosRed = recibido.whatsapp.length;
const red = await pedirCodigo(v3, "whatsapp");
ok(red.includes("desde su red") && recibido.whatsapp.length === enviadosRed,
   "con veinte envíos en la hora desde esa red, el siguiente no sale");
limpiarLimites(enlace.id);

/* ================================================== renovar el enlace === */
console.log("\nUn enlace vencido se renueva solo, hacia el correo de la cotización");

db.prepare("UPDATE enlaces_privados SET vence_el = datetime('now', '-1 hour') WHERE id = ?").run(enlace.id);
const v4 = await pestaña();
await v4.goto(url);
ok(await v4.locator("[data-enlace-no-disponible]").count() === 1 && await v4.locator("[data-renovar-enlace]").count() === 1,
   "el enlace vencido no abre nada y ofrece uno nuevo");
const antesRenovar = recibido.correos.length;
await v4.click("[data-renovar-enlace] button");
await v4.waitForTimeout(1500);
const respuestaRenovar = await texto(v4, "[data-renovar-respuesta]");
ok(await esperar(() => recibido.correos.length === antesRenovar + 1), "se manda un enlace nuevo");
const correoNuevo = recibido.correos.at(-1);
const urlNueva = urlEn(correoNuevo.texto, "cotizacion");
ok(correoNuevo.para === "andres@camaronera.example" && urlNueva && urlNueva !== url,
   "al correo con el que se pidió la cotización, no a quien lo pidió en la página");
const nuevo = uno("SELECT * FROM enlaces_privados WHERE cotizacion_id = ? ORDER BY id DESC LIMIT 1", cot.id);
ok(nuevo.modo === "automatico" && nuevo.telefono === enlace.telefono && nuevo.id !== enlace.id,
   "con los códigos al mismo móvil");
await v4.goto(urlNueva);
ok(await v4.locator("[data-pedir-codigo]").count() === 1, "y el enlace nuevo funciona");
await pedirCodigo(v4, "whatsapp");
await escribirCodigo(v4, codigoWhatsapp(recibido.whatsapp.at(-1)));
ok(await v4.locator("[data-cotizacion-privada]").count() === 1, "con su propio código");
await v4.goto(url);
await v4.click("[data-renovar-enlace] button");
await v4.waitForTimeout(1500);
ok(recibido.correos.length === antesRenovar + 1 && (await texto(v4, "[data-renovar-respuesta]")) === respuestaRenovar,
   "un token viejo renueva una sola vez, y responde igual");
await v4.goto(`${BASE}/cotizacion/token-que-nunca-existio-0123456789abcdef`);
await v4.click("[data-renovar-enlace] button");
await v4.waitForTimeout(1500);
ok(recibido.correos.length === antesRenovar + 1 && (await texto(v4, "[data-renovar-respuesta]")) === respuestaRenovar,
   "un token inventado recibe la misma respuesta y no manda nada: no se confirma qué enlaces existieron");

/* ===================================== el personal, si hace falta otro === */
console.log("\nEl personal puede mandar otro enlace sin ver ningún código");

await ventas.goto(`${BASE}/portal/cotizaciones/${cot.id}`);
ok(await ventas.locator('[data-modo-enlace="automatico"]').count() === 1
   && /WhatsApp al •+ 34/.test(await texto(ventas, '[data-modo-enlace="automatico"]')),
   "la ficha dice que el enlace manda sus códigos solo, con el número tapado");
const antesPersonal = recibido.correos.length;
await ventas.locator('form[data-enviar-enlace-automatico] button[type="submit"]').click();
await ventas.waitForSelector("[data-enlace-automatico]");
ok(await ventas.locator("[data-enlace-pin]").count() === 0 && await ventas.locator("[data-enlace-url]").count() === 0,
   "«Enviar un enlace nuevo» no le enseña al personal ni la dirección ni ningún código");
ok(await esperar(() => recibido.correos.length === antesPersonal + 1)
   && recibido.correos.at(-1).para === "andres@camaronera.example",
   "el enlace nuevo sale por correo al cliente");
ok(q("SELECT id FROM enlaces_privados WHERE cotizacion_id = ? AND revocado_el IS NULL", cot.id).length === 1,
   "y el anterior queda revocado: solo vale uno");
await v4.goto(urlNueva);
ok(await v4.locator("[data-cotizacion-privada]").count() === 0,
   "quien ya había entrado con el enlace anterior pierde el acceso: la sesión vale lo que vale su enlace");

/* ========================================================== sin móvil === */
console.log("\nSin móvil, el enlace manual de siempre");

// Un código que venció esperando en la bandeja no sale nunca, aunque la bandeja
// se vacíe más tarde (aquí, con el recibo de la solicitud siguiente).
db.prepare(
  `INSERT INTO correos_salientes (canal, clave, destinatario, asunto, cuerpo, cifrado, evento, caduca_el)
   VALUES ('sms', 'codigo:vencido-en-bandeja', '+593995551234', 'Código', 'Distrisel: su código es 424242.', 0, 'codigo_cotizacion', datetime('now', '-1 minute'))`,
).run();
const sinMovil = await pestaña();
await sinMovil.goto(BASE + "/solicitar-cotizacion");
await sinMovil.fill("#nombre", "Rosa Ibarra");
await sinMovil.fill("#correo", "rosa@hacienda.example");
await sinMovil.fill("#telefono", "(04) 244 0380");
await sinMovil.fill("#cantidad", "800");
await sinMovil.fill("#direccionEntrega", "Hacienda La Rosa, Daule");
await sinMovil.check('input[name="aceptaPolitica"]');
await sinMovil.click('form[data-solicitud-publica] button[type="submit"]');
await sinMovil.waitForSelector("[data-solicitud-recibida]");
const codigoFijo = (await sinMovil.innerText("[data-solicitud-recibida]")).match(/COT-\d{4}-\d{4}/)[0];
const cotFija = uno("SELECT * FROM cotizaciones WHERE code = ?", codigoFijo);
await ventas.goto(`${BASE}/portal/cotizaciones/${cotFija.id}`);
ok(await ventas.locator('[data-envio-automatico="no"]').count() === 1, "con un fijo, la ficha dice que no hay móvil al que mandar el código");
await ventas.locator("form[data-emitir-version] #precioUnitario").fill("2.5");
await ventas.locator('form[data-emitir-version] button[type="submit"]').click();
await ventas.waitForTimeout(1500);
ok(!uno("SELECT 1 FROM enlaces_privados WHERE cotizacion_id = ?", cotFija.id)
   && uno("SELECT 1 FROM correos_salientes WHERE clave = ?", `cot:${cotFija.id}:oferta:v1`),
   "emitir no crea un enlace automático; sale el aviso de siempre y el ejecutivo da el código manual");
const vencidoEnBandeja = uno("SELECT * FROM correos_salientes WHERE clave = 'codigo:vencido-en-bandeja'");
ok(!recibido.sms.some((m) => m.texto.includes("424242")) && vencidoEnBandeja.estado === "error" && vencidoEnBandeja.cuerpo === "",
   "un código que venció esperando en la bandeja no se envía: se descarta y se vacía");

/* ========================================================= seguimiento === */
console.log("\nEl seguimiento, con códigos automáticos para quien recibe");

const jorge = await pestaña();
await jorge.goto(BASE + "/ingresar");
await jorge.fill('input[name="email"]', "compras@cementoslitoral.com");
await jorge.fill('input[name="password"]', "Cliente2026!");
await jorge.click('button[type="submit"]');
await jorge.waitForURL("**/cuenta**");
const pedido = uno("SELECT id FROM orders WHERE code = 'SC-2026-0002'");
await jorge.goto(`${BASE}/cuenta/pedidos/${pedido.id}`);
const formSeg = jorge.locator("form[data-crear-seguimiento]");
await formSeg.locator('input[name="telefonoReceptor"]').fill("042440380");
await formSeg.locator('button[type="submit"]').click();
await jorge.waitForTimeout(1300);
ok((await formSeg.innerText()).includes("no es un móvil válido"), "un fijo como móvil del receptor se rechaza");
await formSeg.locator('input[name="telefonoReceptor"]').fill("0987654321");
await formSeg.locator('input[name="correoReceptor"]').fill("bodega@cementos.example");
await formSeg.locator('select[name="canalReceptor"]').selectOption("sms");
const correosSeg = recibido.correos.length;
await formSeg.locator('button[type="submit"]').click();
await jorge.waitForSelector("[data-enlace-codigos-automaticos]");
ok((await jorge.innerText("[data-enlace-codigos-automaticos]")).includes("bodega@cementos.example")
   && await jorge.locator("[data-enlace-pin]").count() === 0,
   "con su móvil y su correo: el enlace sale por correo y no hay código fijo que pasar");
const enlaceSeg = uno("SELECT * FROM enlaces_privados WHERE pedido_id = ? AND revocado_el IS NULL", pedido.id);
ok(enlaceSeg.modo === "automatico" && enlaceSeg.telefono === "+593987654321" && enlaceSeg.canal === "sms" && !enlaceSeg.pin_hash,
   "el enlace de seguimiento queda con los códigos al móvil del receptor");
ok(await esperar(() => recibido.correos.length === correosSeg + 1), "el correo al receptor sale solo");
const correoSeg = recibido.correos.at(-1);
const urlSeg = urlEn(correoSeg.texto, "seguimiento");
ok(correoSeg.para === "bodega@cementos.example" && urlSeg && !/\$|USD|Cementos|SC-2026/.test(correoSeg.texto.replace(urlSeg, "")),
   "al receptor, con el enlace y sin precios, empresa ni número de pedido");
const r = await pestaña();
await r.goto(urlSeg);
ok(await r.locator("[data-pedir-codigo]").count() === 1 && await r.locator("[data-seguimiento]").count() === 0,
   "el receptor tiene que pedir su código");
const smsAntes = recibido.sms.length;
await pedirCodigo(r, "sms");
ok(await esperar(() => recibido.sms.length === smsAntes + 1), "y le llega por SMS");
const sSeg = recibido.sms.at(-1);
ok(sSeg.para === "+593987654321" && sSeg.texto.includes("seguimiento") && !/https?:|SC-|\$/.test(sSeg.texto),
   "a su móvil, diciendo que es para el seguimiento, sin enlace ni pedido");
await escribirCodigo(r, codigoDe(sSeg.texto));
ok(await r.locator("[data-seguimiento]").count() === 1, "con el código ve la etapa del despacho");

/* ============================================ política y administración === */
console.log("\nLa política y Administración lo dicen");

await v.goto(BASE + "/politica-de-datos");
const politica = await texto(v, "[data-politica]");
ok(politica.includes("Twilio") && politica.includes("Meta"), "configurados, la política nombra a quien entrega los códigos");
const admin = await pestaña();
await entrarAlPortal(admin, BASE, "admin@distrisel.com.ec", "Admin2026!");
await admin.goto(BASE + "/admin/integraciones");
ok(await admin.locator('[data-canal-codigos="sms"][data-configurado="si"]').count() === 1
   && await admin.locator('[data-canal-codigos="whatsapp"][data-configurado="si"]').count() === 1,
   "Integraciones dice que SMS y WhatsApp están configurados");
ok(recibido.rechazos === 0, "ningún proveedor rechazó las credenciales");

/* ================================================ sin proveedor de correo === */
console.log("\nCon SMS y WhatsApp pero sin correo, nada automático");

// El enlace viaja por correo y nadie más lo ve: sin correo se quedaría en la
// bandeja para siempre y el cliente no lo recibiría nunca.
reiniciando = true;
await pararServidor();
await arrancar(MENSAJES);
await v.goto(BASE + "/solicitar-cotizacion");
await v.waitForTimeout(1000);
reiniciando = false;
ok(await v.locator('[data-ayuda-telefono="manual"]').count() === 1,
   "el formulario no promete un código por SMS o WhatsApp: dice que lo da el ejecutivo");
await v.fill("#nombre", "Marta Cedeño");
await v.fill("#correo", "marta@flota.example");
await v.fill("#telefono", "0991112233");
await v.fill("#cantidad", "1500");
await v.fill("#direccionEntrega", "Patio de la flota, Durán");
await v.check('input[name="aceptaPolitica"]');
await v.click('form[data-solicitud-publica] button[type="submit"]');
await v.waitForSelector("[data-solicitud-recibida]");
const cotSinCorreo = uno("SELECT * FROM cotizaciones WHERE code = ?", (await texto(v, "[data-solicitud-recibida]")).match(/COT-\d{4}-\d{4}/)[0]);
await ventas.goto(`${BASE}/portal/cotizaciones/${cotSinCorreo.id}`);
ok(await ventas.locator('[data-envio-automatico="no"]').count() === 1
   && (await texto(ventas, "[data-envio-automatico]")).includes("correo")
   && await ventas.locator("form[data-enviar-enlace-automatico]").count() === 0,
   "la ficha dice que falta el correo y no ofrece el envío automático");
await ventas.locator("form[data-emitir-version] #precioUnitario").fill("2.42");
await ventas.locator('form[data-emitir-version] button[type="submit"]').click();
await ventas.waitForTimeout(1500);
ok(uno("SELECT version_actual FROM cotizaciones WHERE id = ?", cotSinCorreo.id).version_actual === 1
   && !uno("SELECT 1 FROM enlaces_privados WHERE cotizacion_id = ?", cotSinCorreo.id),
   "emitir la oferta no crea un enlace automático que no llegaría a nadie");
await jorge.goto(`${BASE}/cuenta/pedidos/${pedido.id}`);
ok(await jorge.locator('form[data-crear-seguimiento] input[name="telefonoReceptor"]').count() === 1
   && await jorge.locator('form[data-crear-seguimiento] input[name="correoReceptor"]').count() === 0,
   "el seguimiento sigue ofreciendo los códigos al móvil, pero no el correo");

ok(errores.length === 0, `sin errores de página (${errores.slice(0, 3).join(" | ") || "ninguno"})`);

await navegador.close();
db.close();
parar();
console.log(`\n${n - fallos.length}/${n} comprobaciones`);
if (fallos.length) {
  console.log("\nFallaron:\n" + fallos.map((x) => "  · " + x).join("\n"));
  process.exit(1);
}
process.exit(0);
