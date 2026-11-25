/**
 * Las reglas de las cotizaciones y de los pedidos que no necesitan navegador:
 * fechas de validez y de borrado en hora de Guayaquil, importes al centavo,
 * qué se puede hacer en cada estado, qué protege una cotización del borrado, y
 * las garantías que pone la base (una aceptación por versión, un pedido por
 * cotización, códigos que no se repiten tras borrar, borrado que vuelve a
 * mirar antes de borrar).
 *
 * No necesita servidor: usa una base temporal.
 *
 *   node scripts/prueba-retencion.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const fallos = [];
let n = 0;
function ok(cond, texto) {
  n++;
  console.log(`${cond ? "  ✓" : "  ✗"} ${texto}`);
  if (!cond) fallos.push(texto);
}
function lanza(fn) {
  try { fn(); return false; } catch { return true; }
}

const R = await import("../src/lib/cotizaciones/reglas.ts");

/* ================================================================ fechas == */
console.log("\nValidez y plazos, en hora de Guayaquil");

// 18 de noviembre a las 10:00 en Guayaquil son las 15:00 UTC.
ok(R.venceEl(new Date("2026-11-18T15:00:00Z"), 3) === "2026-11-22 04:59:59",
   "emitida el 18 con tres días, vale hasta el 21 a las 23:59:59 de Guayaquil (04:59:59 UTC del 22)");
// 18 a las 23:30 en Guayaquil ya es 19 en UTC: cuenta el día de Guayaquil.
ok(R.venceEl(new Date("2026-11-19T04:30:00Z"), 3) === "2026-11-22 04:59:59",
   "emitida a las 23:30 del 18 en Guayaquil (ya 19 en UTC) también cuenta desde el 18");
ok(R.venceEl(new Date("2026-11-19T05:00:00Z"), 3) === "2026-11-23 04:59:59",
   "y a medianoche de Guayaquil ya es el 19");
ok(R.venceEl(new Date("2026-12-30T15:00:00Z"), 3) === "2027-01-03 04:59:59",
   "cruzando el año, igual");
ok(R.borrarDesdeTrasVencer("2026-11-11 04:59:59") === "2026-11-18 04:59:59",
   "vencida el 10 al final del día: se recupera del 11 al 17 y se borra tras el final del 17 (el ejemplo de la especificación)");
const ahora = new Date("2026-11-20T12:00:00Z");
ok(R.borrarDesdeAlCerrar("2026-11-25 04:59:59", ahora) === "2026-12-02 04:59:59",
   "rechazada antes de vencer: el plazo sale del vencimiento, no del rechazo");
ok(R.borrarDesdeAlCerrar("2026-11-01 04:59:59", ahora) === "2026-11-27 12:00:00",
   "cerrada con el vencimiento ya lejos: una semana desde hoy");
ok(R.plazoTrasProteccion("2026-11-15 00:00:00", ahora) === "2026-11-27 12:00:00",
   "protegida mientras el plazo pasaba: al levantarse la protección, otra semana completa");
ok(R.plazoTrasProteccion("2026-11-25 00:00:00", ahora) === "2026-11-25 00:00:00",
   "si el plazo aún no pasó, se respeta tal cual");

/* ============================================================== importes == */
console.log("\nImportes al centavo, sin errores de coma flotante");

const i1 = R.calcularImportes({ cantidad: 1234.5, precioUnitario: 2.4567, cargoEntrega: 150, impuestoPorcentaje: 15 });
ok(i1.subtotal === 3032.8 && i1.impuestos === 477.42 && i1.total === 3660.22,
   `1234,5 × 2,4567 + 150 de entrega + 15 %: ${i1.subtotal} / ${i1.impuestos} / ${i1.total}`);
const i2 = R.calcularImportes({ cantidad: 3, precioUnitario: 0.1 });
ok(i2.subtotal === 0.3 && i2.total === 0.3, "3 × 0,10 da 0,30 y no 0,30000000000000004");
const i3 = R.calcularImportes({ cantidad: 1, precioUnitario: 0.005 });
ok(i3.subtotal === 0.01, "medio centavo se redondea hacia arriba");
const i4 = R.calcularImportes({ cantidad: 10_000_000, precioUnitario: 999.9999, impuestoPorcentaje: 15 });
ok(i4.subtotal === 9999999000 && Number.isFinite(i4.total), "diez millones de galones caben sin desbordar");

/* =============================================================== estados == */
console.log("\nQué se puede hacer en cada estado");

const en = (estado, extra = {}) => ({ estado, borrar_desde: null, ...extra });
ok(["cotizada", "revisada", "cambios_solicitados"].every((e) => R.permitido("aceptar", en(e))),
   "se acepta una oferta cotizada, revisada o con cambios pedidos");
ok(!["recibida", "vencida", "rechazada", "aceptada", "convertida", "reabierta"].some((e) => R.permitido("aceptar", en(e))),
   "no se acepta sin oferta, vencida, rechazada, ya aceptada, convertida ni reabierta");
ok(R.permitido("pedir_cambios", en("vencida")), "sobre una vencida se puede pedir una oferta nueva");
ok(!R.permitido("emitir", en("vencida")) && R.permitido("emitir", en("reabierta")),
   "una vencida no recibe versión nueva sin reabrirla antes");
const dentro = en("vencida", { borrar_desde: "2026-11-25 00:00:00" });
const fuera = en("vencida", { borrar_desde: "2026-11-19 00:00:00" });
ok(R.permitido("reabrir", dentro, ahora), "dentro de la semana de recuperación se reabre");
ok(!R.permitido("reabrir", fuera, ahora), "pasada la semana, no");
ok(R.permitido("reabrir", { ...fuera, protegida: true }, ahora), "salvo que una retención la proteja");
ok(!R.permitido("reabrir", en("cotizada", { borrar_desde: "2026-11-25 00:00:00" }), ahora),
   "solo se reabre lo vencido, rechazado o cerrado");
ok(R.permitido("crear_pedido", en("aceptada")) && !R.permitido("crear_pedido", en("aceptada_aprobacion"))
   && !R.permitido("crear_pedido", en("aceptada_registro")),
   "solo una aceptación firme deja crear el pedido; las condicionales no");

/* ============================================================ protección == */
console.log("\nQué impide el borrado");

const base = { estado: "vencida", respuesta_debida_el: null, retenciones_activas: 0, cuenta_en_revision: false, pedido_id: null, borrar_desde: "2026-11-19 00:00:00" };
ok(R.borrable(base, ahora), "vencida, sin deudas ni retenciones y con el plazo pasado: se borra");
ok(!R.borrable({ ...base, borrar_desde: "2026-11-25 00:00:00" }, ahora), "dentro del plazo, no");
ok(!R.borrable({ ...base, respuesta_debida_el: "2026-11-18 00:00:00" }, ahora), "si Distrisel debe una respuesta, no");
ok(!R.borrable({ ...base, retenciones_activas: 1 }, ahora), "con una retención, no");
ok(!R.borrable({ ...base, cuenta_en_revision: true }, ahora), "con la cuenta en revisión, no");
ok(!R.borrable({ ...base, pedido_id: 9 }, ahora) && !R.borrable({ ...base, estado: "convertida" }, ahora),
   "con un pedido, nunca");
ok(!R.borrable({ ...base, estado: "reabierta" }, ahora), "en recuperación, no");
ok(!R.borrable({ ...base, borrar_desde: null }, ahora), "sin plazo (nunca tuvo oferta ni se cerró), no");

/* =============================================================== pedidos == */
console.log("\nEtapas de un pedido");

ok(R.tipoDeCambio("confirmado", "en_preparacion") === "normal"
   && R.tipoDeCambio("confirmado", "en_camino") === "normal", "avanzar por el camino es normal, también saltando pasos");
ok(R.tipoDeCambio("entregado", "en_camino") === "correccion", "volver atrás desde entregado es una corrección");
ok(R.tipoDeCambio("cancelado", "en_camino") === "correccion", "revivir uno cancelado es una corrección");
ok(R.tipoDeCambio("en_camino", "cancelado") === "correccion", "cancelar algo que ya salió es una corrección");
ok(R.tipoDeCambio("en_camino", "fallido") === "normal" && R.tipoDeCambio("fallido", "reprogramado") === "normal",
   "una entrega fallida y su reprogramación son normales");
ok(R.exigePrecioAprobado("confirmado") && R.exigePrecioAprobado("en_camino") && !R.exigePrecioAprobado("cancelado"),
   "confirmar o despachar exige el precio aprobado; cancelar no");
ok(R.precioEditable("pendiente_confirmacion") && !R.precioEditable("confirmado"),
   "el precio se edita hasta confirmar, después queda fijado");
ok(R.estadoDeEtapa("en_camino", true) === "despachado" && R.estadoDeEtapa("vehiculo_asignado", true) === "confirmado"
   && R.estadoDeEtapa("pendiente_confirmacion", false) === "pendiente" && R.estadoDeEtapa("cambios_pendientes", true) === "cotizado",
   "cada etapa escribe el estado de siempre que leen la analítica y la facturación");
ok(R.cancelacionSolicitable("vehiculo_asignado") && !R.cancelacionSolicitable("en_camino"),
   "la cancelación se pide hasta antes de salir");

/* ===================================================== SMS y WhatsApp == */
console.log("\nNúmeros y peticiones a los proveedores de mensajes");

const M = await import("../src/lib/avisos/mensajeria.ts");
ok(["099 555 1234", "0995551234", "593 99 555 1234", "+593 99-555-1234", "00593995551234"].every((t) => M.normalizarMovil(t) === "+593995551234"),
   "un móvil ecuatoriano, como lo escriba la gente, queda en formato internacional");
ok(M.normalizarMovil("(04) 244 0380") === null && M.normalizarMovil("042440380") === null && M.normalizarMovil("+593 4 244 0380") === null,
   "un fijo no recibe SMS ni WhatsApp: se rechaza en vez de mandarle un código que no llega");
ok(M.normalizarMovil("+1 415 555 0100") === "+14155550100" && M.normalizarMovil("415 555 0100") === null,
   "un número de otro país vale con su prefijo, y sin él no se adivina");
ok(M.enmascararTelefono("+593995551234") === "•••• 34", "el número se enseña con sus dos últimas cifras");

const entornoTwilio = { TWILIO_ACCOUNT_SID: "AC123", TWILIO_AUTH_TOKEN: "secreto", TWILIO_SMS_FROM: "+15005550006" };
const cfg = M.configuracionMensajeria(entornoTwilio);
ok(cfg.sms && !cfg.whatsapp && M.canalesConfigurados(entornoTwilio).join() === "sms", "con Twilio y un remitente hay SMS; sin decir el proveedor de WhatsApp, no hay WhatsApp");
ok(M.canalesConfigurados({}).length === 0 && M.configuracionMensajeria({ TWILIO_ACCOUNT_SID: "AC1" }).sms === null,
   "sin credenciales completas no hay ningún canal");
const sms = M.peticionTwilio(cfg.sms.twilio, { canal: "sms", destino: "+593995551234", texto: "Distrisel: 123456", codigo: "123456" });
const camposSms = new URLSearchParams(sms.body);
ok(sms.url === "https://api.twilio.com/2010-04-01/Accounts/AC123/Messages.json"
   && sms.headers.authorization === `Basic ${Buffer.from("AC123:secreto").toString("base64")}`
   && sms.headers["content-type"] === "application/x-www-form-urlencoded",
   "el SMS va a la API de mensajes de Twilio, con autenticación básica y como formulario");
ok(camposSms.get("To") === "+593995551234" && camposSms.get("From") === "+15005550006" && camposSms.get("Body") === "Distrisel: 123456",
   "con el destino, el remitente y el texto");
const conServicio = M.configuracionMensajeria({ ...entornoTwilio, TWILIO_SMS_FROM: "", TWILIO_MESSAGING_SERVICE_SID: "MG9" });
ok(new URLSearchParams(M.peticionTwilio(conServicio.sms.twilio, { canal: "sms", destino: "+593995551234", texto: "x", codigo: "1" }).body).get("MessagingServiceSid") === "MG9",
   "o con un servicio de mensajería en lugar de un número remitente");
const wTwilio = M.configuracionMensajeria({ ...entornoTwilio, WHATSAPP_PROVEEDOR: "twilio", TWILIO_WHATSAPP_FROM: "+14155238886", TWILIO_WHATSAPP_CONTENT_SID: "HX42" });
const camposW = new URLSearchParams(M.peticionTwilio(wTwilio.whatsapp.twilio, { canal: "whatsapp", destino: "+593995551234", texto: "texto", codigo: "654321" }).body);
ok(camposW.get("To") === "whatsapp:+593995551234" && camposW.get("From") === "whatsapp:+14155238886"
   && camposW.get("ContentSid") === "HX42" && JSON.parse(camposW.get("ContentVariables"))["1"] === "654321" && !camposW.has("Body"),
   "WhatsApp por Twilio: con el prefijo whatsapp: y la plantilla aprobada, con el código como variable");
const wMeta = M.configuracionMensajeria({ WHATSAPP_PROVEEDOR: "meta", META_WHATSAPP_TOKEN: "EAAG", META_WHATSAPP_PHONE_NUMBER_ID: "1098", META_WHATSAPP_PLANTILLA: "codigo_distrisel" });
const pMeta = M.peticionMeta(wMeta.whatsapp.meta, { destino: "+593995551234", codigo: "777888" });
const cuerpoMeta = JSON.parse(pMeta.body);
ok(pMeta.url === "https://graph.facebook.com/v21.0/1098/messages" && pMeta.headers.authorization === "Bearer EAAG"
   && cuerpoMeta.messaging_product === "whatsapp" && cuerpoMeta.to === "593995551234" && cuerpoMeta.type === "template",
   "WhatsApp por Meta: a la API de WhatsApp Cloud, con el token y el número sin «+»");
ok(cuerpoMeta.template.name === "codigo_distrisel" && cuerpoMeta.template.language.code === "es"
   && cuerpoMeta.template.components[0].parameters[0].text === "777888"
   && cuerpoMeta.template.components[1].sub_type === "url" && cuerpoMeta.template.components[1].parameters[0].text === "777888",
   "con la plantilla de autenticación: el código en el cuerpo y en el botón de copiar");
const texto = M.textoCodigo("123456", "cotizacion", 10);
ok(texto.includes("123456") && texto.includes("10 minutos") && !/https?:|\$|USD|COT-|SC-/.test(texto),
   "el mensaje lleva el código y su vencimiento: ni enlace, ni precio, ni de qué cotización es");

/* ========================================================= con la base == */
console.log("\nLo que asegura la base");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "distrisel-retencion-"));
process.env.DATABASE_PATH = path.join(dir, "prueba.db");
process.env.SESSION_SECRET ??= "clave-de-prueba-de-la-retencion-0123456789";
const { db, nextCode } = await import("../src/lib/db.ts");
const L = await import("../src/lib/cotizaciones/limpieza.ts");

db.prepare("INSERT INTO products (slug, name) VALUES ('diesel-2', 'Diesel 2')").run();
db.prepare("INSERT INTO users (email, password_hash, name, role, status) VALUES ('c@x.ec', 'x', 'Cliente', 'customer', 'active')").run();
db.prepare("INSERT INTO users (email, password_hash, name, role, status) VALUES ('p@x.ec', 'x', 'Pendiente', 'customer', 'pending')").run();

/** Una cotización con lo que haga falta, devuelve su id. */
function cotizacion(datos = {}) {
  const code = nextCode("COT", "cotizaciones");
  const fila = {
    estado: "vencida", borrar_desde: "2026-01-01 00:00:00", respuesta_debida_el: null,
    user_id: null, vinculo_pendiente: null, pedido_id: null, ...datos,
  };
  return Number(db.prepare(
    `INSERT INTO cotizaciones (code, user_id, vinculo_pendiente, contacto_nombre, contacto_correo, product_id,
       cantidad, unidad, direccion_entrega, origen, estado, borrar_desde, respuesta_debida_el, pedido_id)
     VALUES (?, ?, ?, 'X', 'x@x.ec', 1, 100, 'galón', 'Muelle 3', 'publico', ?, ?, ?, ?)`,
  ).run(code, fila.user_id, fila.vinculo_pendiente, fila.estado, fila.borrar_desde, fila.respuesta_debida_el, fila.pedido_id).lastInsertRowid);
}
const existe = (id) => Boolean(db.prepare("SELECT 1 FROM cotizaciones WHERE id = ?").get(id));

const libre = cotizacion();
db.prepare("INSERT INTO enlaces_privados (tipo, cotizacion_id, token_hash) VALUES ('cotizacion', ?, 'huella-libre')").run(libre);
db.prepare(`INSERT INTO cotizacion_versiones (cotizacion_id, numero, product_id, cantidad, unidad, precio_unitario, subtotal, total, vence_el)
            VALUES (?, 1, 1, 100, 'galón', 2.5, 250, 250, '2025-12-25 04:59:59')`).run(libre);
const debida = cotizacion({ respuesta_debida_el: "2025-12-31 00:00:00" });
const retenida = cotizacion();
db.prepare("INSERT INTO retenciones (cotizacion_id, motivo, revisar_el) VALUES (?, 'auditoría', '2027-01-01 00:00:00')").run(retenida);
const enRevision = cotizacion({ vinculo_pendiente: 2 });
const futura = cotizacion({ borrar_desde: "2099-01-01 00:00:00" });
const reabrirla = cotizacion();

const candidatas = L.candidatasABorrar(new Date());
ok(candidatas.includes(libre) && candidatas.includes(reabrirla) && !candidatas.includes(futura),
   "las candidatas son las que pasaron su plazo");

// Entre elegir candidatas y borrarlas, alguien la reabre: la limpieza tiene
// que verlo y no borrarla.
db.prepare("UPDATE cotizaciones SET estado = 'reabierta', borrar_desde = NULL WHERE id = ?").run(reabrirla);
const borradas = L.limpiarCotizaciones(new Date(), candidatas);

ok(!existe(libre), "la que no tiene protección se borra");
ok(!db.prepare("SELECT 1 FROM enlaces_privados WHERE cotizacion_id = ?").get(libre)
   && !db.prepare("SELECT 1 FROM cotizacion_versiones WHERE cotizacion_id = ?").get(libre),
   "y con ella sus enlaces —el token deja de abrir nada— y sus versiones");
ok(existe(debida), "la que espera una respuesta de Distrisel, no");
ok(existe(retenida), "la retenida, no");
ok(existe(enRevision), "la que espera la aprobación de la cuenta que la pidió, no");
ok(existe(futura), "la que aún está en su semana, no");
ok(existe(reabrirla), "la que se reabrió después de elegir candidatas, no: se vuelve a mirar antes de borrar");
ok(borradas.length === 1, `una sola borrada (${borradas.join(", ")})`);
const bitacora = db.prepare("SELECT * FROM audit_log WHERE action = 'cotizacion.eliminada'").all();
ok(bitacora.length === 1 && bitacora[0].entity_id === borradas[0] && bitacora[0].sello,
   "en la bitácora queda el código, sellado, y nada más del cliente");

// Códigos que no se repiten aunque se borre la última.
const año = new Date().getFullYear();
const ultimo = db.prepare("SELECT MAX(code) AS c FROM cotizaciones").get().c;
db.prepare("DELETE FROM cotizaciones WHERE code = ?").run(ultimo);
const siguiente = nextCode("COT", "cotizaciones");
ok(siguiente > ultimo && siguiente.startsWith(`COT-${año}-`),
   `borrar la última no hace que se repita su código (${ultimo} borrada → ${siguiente})`);
db.prepare("INSERT INTO orders (code, user_id, product_id, quantity) VALUES ('SC-2026-0120', 1, 1, 10)").run();
ok(nextCode("SC", "orders") === `SC-${año}-${año === 2026 ? "0121" : "0001"}`,
   "con huecos en la serie, sigue al código más alto y no al número de filas");

// Una aceptación por versión.
db.prepare("INSERT INTO aceptaciones (cotizacion_id, version, tipo, por) VALUES (?, 1, 'registro', 'visitante')").run(debida);
ok(lanza(() => db.prepare("INSERT INTO aceptaciones (cotizacion_id, version, tipo, por) VALUES (?, 1, 'registro', 'visitante')").run(debida)),
   "dos aceptaciones de la misma versión: la base rechaza la segunda");

// Un pedido por cotización.
db.prepare("INSERT INTO orders (code, user_id, product_id, quantity, cotizacion_id) VALUES ('SC-X-1', 1, 1, 10, ?)").run(debida);
ok(lanza(() => db.prepare("INSERT INTO orders (code, user_id, product_id, quantity, cotizacion_id) VALUES ('SC-X-2', 1, 1, 10, ?)").run(debida)),
   "dos pedidos de la misma cotización: la base rechaza el segundo");

// Un enlace es de un tipo y de un recurso.
ok(lanza(() => db.prepare("INSERT INTO enlaces_privados (tipo, cotizacion_id, pedido_id, token_hash) VALUES ('seguimiento', ?, NULL, 'h2')").run(debida)),
   "un enlace de seguimiento no puede apuntar a una cotización");

// Las solicitudes viejas reciben su etapa al abrir la base, sin tocar su estado.
db.prepare("INSERT INTO orders (code, user_id, product_id, quantity, status, updated_at) VALUES ('SC-OLD-1', 1, 1, 10, 'despachado', '2026-01-01 00:00:00')").run();
db.prepare("UPDATE orders SET etapa = NULL WHERE code = 'SC-OLD-1'").run();
const { execFileSync } = await import("node:child_process");
execFileSync(process.execPath, ["--input-type=module", "-e", 'await import("./src/lib/db.ts");'],
  { env: { ...process.env }, stdio: "ignore" });
const vieja = db.prepare("SELECT status, etapa, precio_aprobado_el FROM orders WHERE code = 'SC-OLD-1'").get();
ok(vieja.etapa === "en_camino" && vieja.status === "despachado" && vieja.precio_aprobado_el === "2026-01-01 00:00:00",
   "una solicitud anterior a las etapas recibe la suya (despachado → en camino) sin cambiar su estado");

// Una base de antes de las cotizaciones: su tabla de consentimientos no admite
// la finalidad «cotizacion». Al abrirla se rehace la tabla sin perder una fila.
const Database = (await import("better-sqlite3")).default;
const vieja2 = path.join(dir, "anterior.db");
const antigua = new Database(vieja2);
antigua.exec(`CREATE TABLE consentimientos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, correo TEXT,
  finalidad TEXT NOT NULL CHECK (finalidad IN ('cuenta','contacto','asistente_ia','comunicaciones')),
  otorgado INTEGER NOT NULL, version TEXT NOT NULL, creado TEXT NOT NULL DEFAULT (datetime('now')));
  INSERT INTO consentimientos (id, correo, finalidad, otorgado, version, creado) VALUES
    (7, 'a@x.ec', 'contacto', 1, '2026-11-12', '2026-11-13 10:00:00'),
    (9, 'b@x.ec', 'cuenta', 0, '2026-11-12', '2026-11-14 11:00:00');`);
antigua.close();
execFileSync(process.execPath, ["--input-type=module", "-e", 'await import("./src/lib/db.ts");'],
  { env: { ...process.env, DATABASE_PATH: vieja2 }, stdio: "ignore" });
const reabierta = new Database(vieja2);
const filas = reabierta.prepare("SELECT id, correo, finalidad, otorgado, creado FROM consentimientos ORDER BY id").all();
ok(filas.length === 2 && filas[0].id === 7 && filas[1].id === 9 && filas[1].otorgado === 0 && filas[0].creado === "2026-11-13 10:00:00",
   "abrir una base anterior conserva cada consentimiento tal cual, con su número y su fecha");
ok(!lanza(() => reabierta.prepare("INSERT INTO consentimientos (correo, finalidad, otorgado, version) VALUES ('c@x.ec', 'cotizacion', 1, 'v')").run()),
   "y la tabla ya admite la finalidad de las cotizaciones");
ok(!reabierta.prepare("SELECT 1 FROM sqlite_master WHERE name = 'consentimientos_anterior'").get(),
   "sin dejar la copia vieja por ahí");
reabierta.close();

db.close();
fs.rmSync(dir, { recursive: true, force: true });

console.log(`\n${n - fallos.length}/${n} comprobaciones`);
if (fallos.length) {
  console.log("\nFallaron:\n" + fallos.map((f) => "  · " + f).join("\n"));
  process.exit(1);
}
assert.ok(true);
