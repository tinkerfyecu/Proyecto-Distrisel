/**
 * Cotizaciones de punta a punta, en Chromium contra el servidor y la base:
 *
 *  A. Un visitante pide precio sin registrarse, recibe un enlace privado que no
 *     enseña nada sin el código, negocia, acepta con condiciones —sin que se
 *     cree ningún pedido—, crea su cuenta y la cotización pasa a ella al
 *     aprobarla. Distrisel crea el pedido aparte, una sola vez.
 *  B. Un cliente registrado pide desde su cuenta, sin enlaces; los colegas ven,
 *     solo el dueño responde, y otra empresa no ve nada.
 *  C. Distrisel no responde a tiempo: la cotización se vuelve crítica, no se
 *     borra, y abrirla no cuenta como responder.
 *  D/E. Vence, se recupera dentro de la semana sin revivir el precio, o se
 *     borra al terminarla —salvo que una retención lo impida—.
 *
 *   npm run db:reset && PORT=3100 npm start
 *   node scripts/prueba-cotizaciones.mjs
 */
import { createHash } from "node:crypto";
import { chromium } from "playwright";
import Database from "better-sqlite3";
import { cargarEntorno, entrarAlPortal } from "./ayuda-sesion.mjs";
import { calcularImportes, venceEl, deSqlite } from "../src/lib/cotizaciones/reglas.ts";

cargarEntorno();

const BASE = process.env.BASE || "http://localhost:3100";
const RUTA = process.env.DB || "data/distrisel.db";
const db = new Database(RUTA);
const q = (sql, ...p) => db.prepare(sql).all(...p);
const uno = (sql, ...p) => db.prepare(sql).get(...p);

const fallos = [];
const errores = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };

const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const esRecursoExterno = (t) => /ERR_CERT_AUTHORITY_INVALID|ERR_CONNECTION_RESET|fonts\.(googleapis|gstatic)|status of 404/.test(t);
async function pestaña() {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 1000 } });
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
  await p.waitForURL("**/cuenta**", { timeout: 15000 });
}
/** Envía un FormAccion por su atributo data-* y espera la respuesta. */
async function enviar(p, datos, rellenar = async () => {}) {
  const f = p.locator(`form[data-${datos}]`).first();
  await rellenar(f);
  await f.locator('button[type="submit"]').click();
  await p.waitForTimeout(1500);
  return f;
}
/** El paso del tiempo, sin esperar al minuto entre pasadas. */
async function mantener(p) {
  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('cotizaciones_mantenimiento', '0')").run();
  await p.goto(BASE + "/portal");
  await p.waitForTimeout(400);
}
const fmt = new Intl.NumberFormat("es-EC", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** ¿Aparece alguno de estos importes, escrito de cualquier forma razonable? */
function muestraImporte(texto, ...importes) {
  return importes.filter((v) => v != null && v !== 0).some((v) =>
    [v.toFixed(2), v.toFixed(2).replace(".", ","), fmt.format(v)].some((s) => texto.includes(s)));
}
const cotDe = (code) => uno("SELECT * FROM cotizaciones WHERE code = ?", code);

/* ======================================================== A. el visitante */
console.log("\nA. Un visitante pide precio sin registrarse");

const v = await pestaña();
await v.goto(BASE + "/productos/diesel-2-industrial");
ok(await v.locator('a[href="/solicitar-cotizacion?producto=diesel-2-industrial"]').count() > 0,
   "la ficha del producto lleva a pedir cotización sin cuenta, con el producto elegido");
await v.goto(BASE + "/solicitar-cotizacion?producto=diesel-2-industrial");
ok(await v.locator("form[data-solicitud-publica]").count() === 1, "el formulario está a la vista de cualquiera");

const antes = uno("SELECT COUNT(*) AS n FROM cotizaciones").n;
// Un programa que rellena el campo trampa: se le responde como si nada y no se guarda.
await v.fill("#nombre", "Robot de Prueba");
await v.fill("#correo", "robot@spam.example");
await v.fill("#cantidad", "500");
await v.fill("#direccionEntrega", "Calle falsa 123, Guayaquil");
await v.check('input[name="aceptaPolitica"]');
await v.evaluate(() => { document.querySelector("#website").value = "http://spam.example"; });
await v.click('form[data-solicitud-publica] button[type="submit"]');
await v.waitForTimeout(1500);
ok(uno("SELECT COUNT(*) AS n FROM cotizaciones").n === antes, "el campo trampa no deja nada en la base");

await v.goto(BASE + "/solicitar-cotizacion?producto=diesel-2-industrial");
await v.fill("#nombre", "Lucía Andrade");
await v.fill("#correo", "lucia@astillero.example");
await v.fill("#telefono", "+593 99 555 1234");
await v.fill("#empresa", "Astillero del Pacífico");
await v.fill("#cantidad", "2000");
await v.fill("#direccionEntrega", "Muelle 3, Puerto Marítimo de Guayaquil");
await v.fill("#instrucciones", "Recepción de 8 a 16 h.");
await v.check('input[name="aceptaPolitica"]');
await v.click('form[data-solicitud-publica] button[type="submit"]');
await v.waitForSelector("[data-solicitud-recibida]", { timeout: 10000 });
const recibo = await v.innerText("[data-solicitud-recibida]");
const codigoA = (recibo.match(/COT-\d{4}-\d{4}/) || [])[0];
ok(Boolean(codigoA), `responde con el código de la solicitud (${codigoA})`);
let cA = cotDe(codigoA);
ok(cA?.estado === "recibida" && cA.origen === "publico" && cA.user_id === null && cA.respuesta_debida_el,
   "queda «recibida», sin cuenta, y con un plazo para que Distrisel responda");
const correoRecibo = uno("SELECT * FROM correos_salientes WHERE clave = ?", `cot:${cA.id}:recibida`);
ok(correoRecibo?.destinatario === "lucia@astillero.example" && correoRecibo.cuerpo.includes(codigoA)
   && !/\$|USD/.test(correoRecibo.cuerpo), "el correo de recibo lleva el código y ningún precio");
ok(q("SELECT * FROM notificaciones WHERE evento = 'nueva' AND titulo LIKE ?", `${codigoA}%`).length >= 2,
   "todo el personal recibe el aviso de la solicitud nueva (no tiene responsable)");
ok(uno("SELECT COUNT(*) AS n FROM consentimientos WHERE correo = 'lucia@astillero.example' AND finalidad = 'cotizacion'").n === 1,
   "y queda su consentimiento, para esa finalidad");

/* ------------------------------------------------- el personal la prepara */
console.log("\nEl personal prepara la oferta");

const ventas = await pestaña();
await entrarAlPortal(ventas, BASE, "ventas@distrisel.com.ec", "Ventas2026!");
await ventas.goto(BASE + "/portal/cotizaciones?cola=nuevas");
ok(await ventas.locator(`tr[data-cotizacion="${codigoA}"]`).count() === 1, "aparece en la bandeja «Nuevas» del personal");
await ventas.goto(`${BASE}/portal/cotizaciones/${cA.id}`);
await enviar(ventas, "emitir-version", async (f) => {
  await f.locator("#precioUnitario").fill("2.4567");
  await f.locator("#cargoEntrega").fill("150");
  await f.locator("#impuestoPorcentaje").fill("15");
  await f.locator("#diasValidez").fill("3");
  await f.locator("#condicionesPago").fill("Contado contra entrega");
});
const v1 = uno("SELECT * FROM cotizacion_versiones WHERE cotizacion_id = ? AND numero = 1", cA.id);
const esperado1 = calcularImportes({ cantidad: 2000, precioUnitario: 2.4567, cargoEntrega: 150, impuestoPorcentaje: 15 });
ok(v1 && v1.subtotal === esperado1.subtotal && v1.impuestos === esperado1.impuestos && v1.total === esperado1.total,
   `la versión 1 guarda los importes calculados al centavo (${v1?.subtotal} + 150 + ${v1?.impuestos} = ${v1?.total})`);
ok(v1 && v1.vence_el === venceEl(deSqlite(v1.emitida_el), 3),
   `vence a los tres días naturales, al final del día en Guayaquil (${v1?.vence_el} UTC)`);
cA = cotDe(codigoA);
ok(cA.estado === "cotizada" && cA.respuesta_debida_el === null && cA.asignada_a,
   "pasa a «cotizada», Distrisel ya no debe nada y queda con responsable");
const correoOferta = uno("SELECT * FROM correos_salientes WHERE clave = ?", `cot:${cA.id}:oferta:v1`);
ok(correoOferta && !muestraImporte(correoOferta.cuerpo, v1.total, v1.subtotal, 2.4567) && !/\$/.test(correoOferta.cuerpo),
   "el aviso de la oferta no lleva el precio");

await enviar(ventas, "enviar-enlace");
const url = (await ventas.innerText("[data-enlace-url]")).trim();
const pin = (await ventas.innerText("[data-enlace-pin]")).trim();
const token = url.split("/cotizacion/")[1];
ok(/^\d{6}$/.test(pin) && token?.length >= 40, "crear el enlace enseña la dirección y un código de seis cifras, una vez");
const enlace = uno("SELECT * FROM enlaces_privados WHERE cotizacion_id = ? AND revocado_el IS NULL", cA.id);
ok(enlace?.token_hash === createHash("sha256").update(token).digest("hex") && !enlace.pin_hash.includes(pin),
   "en la base solo quedan la huella del token y una firma del código, nada legible");
ok(!token.includes(codigoA) && !/^\d+$/.test(token) && new URL(url).pathname === `/cotizacion/${token}`,
   "la dirección no lleva ni el código ni el número de la cotización: solo el token");
const correoEnlace = uno("SELECT * FROM correos_salientes WHERE evento = 'enlace' AND destinatario = 'lucia@astillero.example'");
ok(correoEnlace?.cifrado === 1 && !correoEnlace.cuerpo.includes(token) && !correoEnlace.cuerpo.includes(pin),
   "el correo con el enlace espera cifrado en la bandeja, y no lleva el código");

/* --------------------------------------------------- el enlace, sin código */
console.log("\nEl enlace solo no basta");

const g = await pestaña();
const resp = await g.goto(url);
const sinCodigo = await g.content();
ok(await g.locator("form[data-verificar-codigo]").count() === 1, "abrir el enlace pide el código");
ok(!muestraImporte(sinCodigo, v1.total, v1.subtotal, v1.impuestos) && !sinCodigo.includes(codigoA) && !sinCodigo.includes("Lucía"),
   "y no enseña ni el precio, ni el código de la cotización, ni el nombre del cliente");
const h = resp.headers();
ok(/noindex/.test(h["x-robots-tag"] || "") && h["referrer-policy"] === "no-referrer" && /no-store/.test(h["cache-control"] || ""),
   `la respuesta pide no indexar, no mandar la dirección como referer y no guardarse (${h["referrer-policy"]})`);
await g.fill("#pin", pin === "000000" ? "111111" : "000000");
await g.click('form[data-verificar-codigo] button[type="submit"]');
await g.waitForTimeout(1200);
ok((await g.innerText("[data-error-accion]")).includes("no es correcto") && await g.locator("[data-cotizacion-privada]").count() === 0,
   "un código equivocado da un error neutro y no abre nada");
const otroToken = token.slice(0, -1) + (token.endsWith("A") ? "B" : "A");
await g.goto(`${BASE}/cotizacion/${otroToken}`);
ok(await g.locator("[data-enlace-no-disponible]").count() === 1, "cambiar una letra del token no lleva a ninguna otra cotización");
await g.goto(url);
await g.fill("#pin", pin);
await g.click('form[data-verificar-codigo] button[type="submit"]');
await g.waitForSelector("[data-cotizacion-privada]", { timeout: 10000 });
ok((await g.innerText("[data-total]")).length > 0 && await g.locator('[data-version="1"]').count() === 1,
   "con el código correcto se ve la oferta, con su total");
await g.goto(BASE + "/cuenta");
ok(g.url().includes("/ingresar"), "la sesión del enlace no abre ninguna cuenta");
// La página del enlace no carga la analítica; aun así, si alguien le manda a la
// analítica una vista con el token, no se guarda.
await fetch(BASE + "/api/analitica", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ tipo: "vista", viewId: "vista-prueba-1", visitId: "visita-prueba-1", path: `/cotizacion/${token}` }),
});
ok(!q("SELECT path FROM page_views").some((r) => r.path.includes(token)), "la dirección con el token nunca llega a la analítica");

/* ------------------------------------------------------- negociación */
console.log("\nNegociación");

await g.goto(url);
await g.click('button:has-text("Pedir cambios")');
await g.fill("form[data-form-cambios] #cuerpo", "Necesitamos 2500 galones y un mejor precio por volumen.");
await g.fill("form[data-form-cambios] #cambioCantidad", "2500 galones");
await g.click('form[data-form-cambios] button[type="submit"]');
await g.waitForTimeout(1500);
cA = cotDe(codigoA);
const pedido = uno("SELECT * FROM cotizacion_mensajes WHERE cotizacion_id = ? AND tipo = 'cambios'", cA.id);
ok(cA.estado === "cambios_solicitados" && cA.respuesta_debida_el && pedido?.autor_tipo === "visitante"
   && JSON.parse(pedido.cambios).cantidad === "2500 galones",
   "pedir cambios sin cuenta: queda en la misma cotización, con el autor, el texto y lo pedido; ahora debe Distrisel");
await g.goto(url);
ok(await g.locator("[data-esperando-distrisel]").count() === 1, "el visitante ve que sus cambios esperan a Distrisel, sin tener que pedir otra vez");
ok(uno("SELECT COUNT(*) AS n FROM cotizaciones").n === antes + 1, "y no se creó ninguna cotización duplicada");

// La sesión de un enlace no abre el de otra persona, aunque se tenga su dirección.
const tokenAjeno = "token-ajeno-de-otra-cotizacion-0123456789abcdef";
const ajena = Number(db.prepare(
  `INSERT INTO cotizaciones (code, contacto_nombre, contacto_correo, product_id, cantidad, unidad, direccion_entrega, origen)
   VALUES ('COT-PRUEBA-AJENA', 'Otra Persona', 'otra@empresa.example', 1, 900, 'galón', 'Otra dirección', 'publico')`,
).run().lastInsertRowid);
db.prepare("INSERT INTO enlaces_privados (tipo, cotizacion_id, token_hash, pin_hash) VALUES ('cotizacion', ?, ?, 'x')")
  .run(ajena, createHash("sha256").update(tokenAjeno).digest("hex"));
await g.goto(`${BASE}/cotizacion/${tokenAjeno}`);
ok(await g.locator("form[data-verificar-codigo]").count() === 1 && !(await g.content()).includes("Otra Persona"),
   "con la sesión de un enlace abierta, la dirección de otro pide su propio código: la sesión es de una cotización");
await g.goto(url);

// El visitante tiene abierta la versión 1 mientras Distrisel emite la 2.
await ventas.goto(`${BASE}/portal/cotizaciones/${cA.id}`);
await enviar(ventas, "emitir-version", async (f) => {
  await f.locator("#cantidad").fill("2500");
  await f.locator("#precioUnitario").fill("2.39");
  await f.locator("#motivo").fill("Precio por volumen para 2500 galones.");
});
cA = cotDe(codigoA);
const versiones = q("SELECT * FROM cotizacion_versiones WHERE cotizacion_id = ? ORDER BY numero", cA.id);
ok(versiones.length === 2 && versiones[0].reemplazada_el && !versiones[1].reemplazada_el && cA.version_actual === 2,
   "la versión 2 es nueva; la 1 queda como historia, reemplazada, sin cambiar");
ok(cA.estado === "revisada" && uno("SELECT resuelto_el FROM cotizacion_mensajes WHERE id = ?", pedido.id).resuelto_el,
   "la cotización queda «revisada» y el pedido de cambios, respondido");

await g.click('button:has-text("Aceptar la versión 1")');
await g.check("[data-cerrar-cambios]");
await g.click('dialog[data-confirmar-aceptacion] button:has-text("Confirmar aceptación")');
await g.waitForTimeout(1500);
ok((await g.innerText("dialog[data-confirmar-aceptacion]")).includes("ya no es la vigente")
   && uno("SELECT COUNT(*) AS n FROM aceptaciones WHERE cotizacion_id = ?", cA.id).n === 0,
   "aceptar la versión 1 cuando ya hay una 2 se rechaza: solo vale la versión vigente");

const pedidosAntes = uno("SELECT COUNT(*) AS n FROM orders").n;
await g.goto(url);
await g.click('button:has-text("Aceptar la versión 2")');
ok((await g.innerText("dialog[data-confirmar-aceptacion]")).includes("no crea un pedido"),
   "la confirmación resume lo que se acepta y avisa de que no crea un pedido");
// Dos envíos seguidos, como un doble clic o un reintento.
await g.evaluate(() => {
  const f = document.querySelector("dialog[data-confirmar-aceptacion] form");
  f.requestSubmit(); f.requestSubmit();
});
await g.waitForTimeout(2500);
cA = cotDe(codigoA);
const aceptaciones = q("SELECT * FROM aceptaciones WHERE cotizacion_id = ?", cA.id);
ok(aceptaciones.length === 1 && aceptaciones[0].version === 2 && aceptaciones[0].tipo === "registro",
   "doble envío: una sola aceptación, de la versión 2, condicionada a registrarse");
ok(cA.estado === "aceptada_registro", "estado «Aceptada — requiere registro»");
ok(uno("SELECT COUNT(*) AS n FROM orders").n === pedidosAntes, "aceptar no creó ningún pedido");

/* ------------------------------------------ cuenta: vínculo verificado */
console.log("\nLa cuenta nueva se lleva la cotización, pero solo desde el enlace verificado");

// Alguien sin el enlace se registra con el correo de la solicitud: no se lleva nada.
const intruso = await pestaña();
async function registrar(p, datos) {
  await p.goto(BASE + "/registro");
  await p.fill('input[name="name"]', datos.nombre);
  await p.fill('input[name="email"]', datos.correo);
  await p.fill('input[name="company"]', datos.empresa);
  await p.fill('input[name="ruc"]', datos.ruc);
  await p.fill('input[name="phone"]', "0991234567");
  await p.fill('input[name="password"]', "Registro2026!");
  await p.fill('input[name="confirm"]', "Registro2026!");
  await p.check('input[name="aceptaPolitica"]');
  await p.click('button[type="submit"]');
  await p.waitForURL("**/cuenta**", { timeout: 15000 });
}
await registrar(intruso, { nombre: "Lucía Andrade", correo: "lucia@astillero.example", empresa: "Astillero del Pacífico", ruc: "0990001112001" });
cA = cotDe(codigoA);
ok(cA.user_id === null && cA.vinculo_pendiente === null,
   "registrarse con el mismo correo y empresa de la solicitud, sin el enlace verificado, no vincula nada");

await g.goto(BASE + "/registro?desde=cotizacion");
ok(await g.locator("[data-registro-con-cotizacion]").count() === 1, "desde la sesión verificada, el registro avisa de que la cotización pasará a la cuenta");
await registrar(g, { nombre: "Lucía Andrade", correo: "compras@astillero.example", empresa: "Astillero del Pacífico", ruc: "0990001113001" });
const lucia = uno("SELECT * FROM users WHERE email = 'compras@astillero.example'");
cA = cotDe(codigoA);
ok(lucia?.status === "pending" && cA.vinculo_pendiente === lucia.id && cA.user_id === null && cA.estado === "aceptada_aprobacion",
   "la cuenta nace en revisión; el vínculo queda pendiente y la aceptación pasa a «cuenta en aprobación»");
await g.goto(BASE + "/cuenta/cotizaciones");
ok(await g.locator(`tr[data-cotizacion="${codigoA}"]`).count() === 0,
   "hasta que Distrisel apruebe la cuenta, la cotización no aparece en ella");
await g.goto(url);
ok(await g.locator("[data-vinculo-pendiente]").count() === 1, "y el enlace sigue sirviendo mientras tanto");

const admin = await pestaña();
await entrarAlPortal(admin, BASE, "admin@distrisel.com.ec", "Admin2026!");
await admin.goto(`${BASE}/admin/usuarios?q=${encodeURIComponent(lucia.email)}`);
await admin.selectOption(`select[aria-label="Estado de ${lucia.name}"]`, "active");
await admin.click(`tr:has-text("${lucia.email}") button:has-text("Guardar")`);
await admin.waitForTimeout(1800);
cA = cotDe(codigoA);
ok(cA.user_id === lucia.id && cA.vinculo_pendiente === null && cA.estado === "aceptada" && cA.respuesta_debida_el,
   "al aprobar la cuenta, la cotización pasa a ella con su aceptación, que ahora es firme y espera el pedido");
ok(uno("SELECT COUNT(*) AS n FROM enlaces_privados WHERE cotizacion_id = ? AND revocado_el IS NULL", cA.id).n === 0,
   "y el enlace de visitante deja de valer");
await g.goto(url);
ok(await g.locator("[data-enlace-no-disponible]").count() === 1, "el enlace viejo ya no abre nada");
await g.goto(BASE + "/cuenta/cotizaciones");
ok(await g.locator(`tr[data-cotizacion="${codigoA}"]`).count() === 1, "la cotización está en «Mis cotizaciones», sin enlace ni código");
await g.goto(`${BASE}/cuenta/cotizaciones/${cA.id}`);
ok(await g.locator('[data-mensaje="cambios"]').count() === 1 && await g.locator('[data-version-anterior="1"]').count() === 1,
   "con su negociación y sus versiones anteriores");
ok(uno("SELECT COUNT(*) AS n FROM pedido_eventos").n >= 0 && uno("SELECT COUNT(*) AS n FROM orders").n === pedidosAntes,
   "aprobar la cuenta tampoco creó ningún pedido");

/* ------------------------------------------------- el pedido, una vez */
console.log("\nDistrisel crea el pedido, una sola vez");

const v2 = versiones[1];
const ventas2 = await ventas.context().newPage();
await ventas.goto(`${BASE}/portal/cotizaciones/${cA.id}`);
await ventas2.goto(`${BASE}/portal/cotizaciones/${cA.id}`);
await enviar(ventas, "crear-pedido");
await enviar(ventas2, "crear-pedido");
const delaCot = q("SELECT * FROM orders WHERE cotizacion_id = ?", cA.id);
ok(delaCot.length === 1, "crear el pedido desde dos pestañas a la vez deja un solo pedido");
ok((await ventas2.innerText("form[data-crear-pedido]")).match(/ya tiene|Solo se crea/i) !== null,
   "la segunda pestaña recibe un aviso, no otro pedido");
const pedidoA = delaCot[0];
ok(pedidoA.etapa === "pendiente_confirmacion" && pedidoA.status === "cotizado" && pedidoA.quoted_total === v2.subtotal
   && pedidoA.unit_price === v2.precio_unitario && pedidoA.precio_aprobado_el && pedidoA.user_id === lucia.id,
   "nace pendiente de confirmación, con el precio aceptado y la aprobación del cliente");
cA = cotDe(codigoA);
ok(cA.estado === "convertida" && cA.pedido_id === pedidoA.id && cA.respuesta_debida_el === null,
   "la cotización queda «convertida en pedido» y enlazada a él");
await g.goto(BASE + "/cuenta/pedidos");
ok(await g.locator(`tr[data-codigo="${pedidoA.code}"]`).count() === 1, "el pedido aparece en los pedidos del cliente");
ok(q("SELECT * FROM notificaciones WHERE user_id = ? AND evento = 'pedido_creado'", lucia.id).length === 1,
   "y en sus avisos");

/* ===================================== B. cliente registrado y empresas */
console.log("\nB. Un cliente registrado pide desde su cuenta");

const maria = await pestaña();
await entrarCliente(maria, "cliente@navieraguayas.com");
await maria.goto(BASE + "/cuenta/cotizaciones/nueva");
await maria.fill("#cantidad", "8000");
await maria.fill("#direccionEntrega", "Planta Naviera, km 5 vía a la Costa");
await maria.click('form[data-nueva-cotizacion] button[type="submit"]');
await maria.waitForSelector("[data-solicitud-recibida]");
const codigoB = (await maria.innerText("[data-solicitud-recibida]")).match(/COT-\d{4}-\d{4}/)[0];
let cB = cotDe(codigoB);
const mariaId = uno("SELECT id FROM users WHERE email = 'cliente@navieraguayas.com'").id;
ok(cB.user_id === mariaId && cB.origen === "cuenta", "queda a nombre de la cuenta, sin enlace privado");
await ventas.goto(`${BASE}/portal/cotizaciones/${cB.id}`);
ok(await ventas.locator("[data-enlace-privado]").count() === 0, "a un cliente con cuenta no se le ofrece enlace de visitante");
await enviar(ventas, "emitir-version", async (f) => { await f.locator("#precioUnitario").fill("2.31"); });
cB = cotDe(codigoB);
ok(q("SELECT * FROM notificaciones WHERE user_id = ? AND evento = 'oferta'", mariaId).length === 1,
   "la oferta le llega a la campana de su cuenta");

const pedro = await pestaña();
await entrarCliente(pedro, "compras@navieraguayas.com");
await pedro.goto(`${BASE}/cuenta/cotizaciones/${cB.id}`);
ok(await pedro.locator("[data-cotizacion-cuenta]").count() === 1 && await pedro.locator("[data-respuesta-cliente]").count() === 0,
   "un colega de la misma empresa la ve, pero no la puede aceptar ni negociar");
const jorge = await pestaña();
await entrarCliente(jorge, "compras@cementoslitoral.com");
const r404 = await jorge.goto(`${BASE}/cuenta/cotizaciones/${cB.id}`);
ok(r404.status() === 404, "alguien de otra empresa no la ve: para él no existe");
await jorge.goto(BASE + "/cuenta/cotizaciones");
ok(await jorge.locator(`tr[data-cotizacion="${codigoB}"]`).count() === 0, "ni en su lista");

/* ===================================== cuenta en revisión: condicional */
console.log("\nUna cuenta en revisión negocia y acepta, pero no hay pedido");

const carla = await pestaña();
await entrarCliente(carla, "operaciones@pesqueramanta.com");
await carla.goto(BASE + "/cuenta/cotizaciones/nueva");
await carla.fill("#cantidad", "1200");
await carla.fill("#direccionEntrega", "Muelle pesquero de Manta");
await carla.click('form[data-nueva-cotizacion] button[type="submit"]');
await carla.waitForSelector("[data-solicitud-recibida]");
const codigoCarla = (await carla.innerText("[data-solicitud-recibida]")).match(/COT-\d{4}-\d{4}/)[0];
let cC = cotDe(codigoCarla);
ok(Boolean(cC), "con la cuenta en revisión puede pedir cotizaciones");
await ventas.goto(`${BASE}/portal/cotizaciones/${cC.id}`);
await enviar(ventas, "emitir-version", async (f) => { await f.locator("#precioUnitario").fill("2.5"); });
await carla.goto(`${BASE}/cuenta/cotizaciones/${cC.id}`);
await carla.click('button:has-text("Aceptar la versión 1")');
ok((await carla.innerText("dialog[data-confirmar-aceptacion]")).includes("en revisión"), "la confirmación avisa de que es condicional");
await carla.click('dialog[data-confirmar-aceptacion] button:has-text("Confirmar aceptación")');
await carla.waitForTimeout(1500);
cC = cotDe(codigoCarla);
ok(cC.estado === "aceptada_aprobacion" && uno("SELECT tipo FROM aceptaciones WHERE cotizacion_id = ?", cC.id)?.tipo === "aprobacion",
   "queda «Aceptada — cuenta en aprobación»");
await ventas.goto(`${BASE}/portal/cotizaciones/${cC.id}`);
ok(await ventas.locator("[data-crear-pedido]").count() === 0, "y el personal no puede crear el pedido todavía");

/* =================================================== C. sin respuesta */
console.log("\nC. Distrisel no responde a tiempo");

await maria.goto(`${BASE}/cuenta/cotizaciones/${cB.id}`);
await maria.click('button:has-text("Pedir cambios")');
await maria.fill("form[data-form-cambios] #cuerpo", "¿Pueden entregar el jueves en lugar del lunes?");
await maria.click('form[data-form-cambios] button[type="submit"]');
await maria.waitForTimeout(1500);
cB = cotDe(codigoB);
ok(cB.estado === "cambios_solicitados" && cB.respuesta_debida_el, "pide cambios: Distrisel debe responder");
// Pasa el plazo sin respuesta.
db.prepare("UPDATE cotizaciones SET respuesta_debida_el = datetime('now', '-2 hours') WHERE id = ?").run(cB.id);
const avisosAntes = uno("SELECT COUNT(*) AS n FROM notificaciones WHERE evento = 'critica'").n;
await mantener(ventas);
cB = cotDe(codigoB);
ok(cB.escalada_el, "pasado el plazo se marca como crítica");
const personal = uno("SELECT COUNT(*) AS n FROM users WHERE role IN ('employee','admin') AND status = 'active'").n;
ok(uno("SELECT COUNT(*) AS n FROM notificaciones WHERE evento = 'critica'").n - avisosAntes === personal,
   `y se avisa a todo el personal (${personal}), no solo al responsable`);
await ventas.goto(BASE + "/portal/cotizaciones?cola=criticas");
ok(await ventas.locator(`tr[data-cotizacion="${codigoB}"][data-critica="si"]`).count() === 1, "aparece en la bandeja «Críticas»");
await ventas.goto(`${BASE}/portal/cotizaciones/${cB.id}`);
ok(await ventas.locator("[data-critica]").count() === 1, "con la marca CRÍTICA en la ficha");
ok(cotDe(codigoB).respuesta_debida_el !== null, "abrir la ficha no cuenta como responder");
// Una crítica no se borra aunque su precio venza y pase la semana.
db.prepare("UPDATE cotizacion_versiones SET vence_el = datetime('now', '-10 days') WHERE cotizacion_id = ?").run(cB.id);
await mantener(ventas);
cB = cotDe(codigoB);
ok(cB && cB.estado === "cambios_solicitados" && cB.borrar_desde && cB.borrar_desde < uno("SELECT datetime('now') AS d").d,
   "aunque el precio venció y el plazo de borrado ya pasó, sigue ahí: se le debe una respuesta");
await ventas.goto(`${BASE}/portal/cotizaciones/${cB.id}`);
await enviar(ventas, "rechazar-cambios", async (f) => {
  await f.locator("textarea").fill("No tenemos unidades el jueves; mantenemos el lunes.");
});
cB = cotDe(codigoB);
ok(cB.respuesta_debida_el === null && cB.estado === "vencida",
   "responder quita la deuda; como el precio venció mientras tanto, queda vencida (no se revive)");
ok(cB.borrar_desde > uno("SELECT datetime('now', '+6 days') AS d").d,
   "y tiene otra semana entera de recuperación desde la respuesta, no se borra en el acto");

/* ============================================= D/E. vencer y recuperar */
console.log("\nD/E. Vencer, recuperar dentro de la semana y borrar después");

// E: el cliente llama a los cuatro días; se recupera con precio nuevo.
await ventas.goto(BASE + "/portal/cotizaciones?cola=recuperables");
ok(await ventas.locator(`tr[data-cotizacion="${codigoB}"]`).count() === 1, "la vencida aparece en «Recuperables»");
await maria.goto(`${BASE}/cuenta/cotizaciones/${cB.id}`);
ok(await maria.locator('button:has-text("Aceptar la versión")').count() === 0, "el cliente ya no puede aceptar el precio vencido");
await ventas.goto(`${BASE}/portal/cotizaciones/${cB.id}`);
await ventas.locator("[data-reabrir] input[name=motivo]").fill("El cliente llamó: sigue interesado.");
await ventas.locator('[data-reabrir] button[type="submit"]').click();
await ventas.waitForTimeout(1500);
cB = cotDe(codigoB);
ok(cB.estado === "reabierta" && cB.borrar_desde === null && cB.version_actual === 1,
   "reabrir la deja en recuperación, sin plazo de borrado, y sin revivir el precio: la versión 1 sigue vencida");
ok(uno("SELECT cuerpo FROM cotizacion_mensajes WHERE cotizacion_id = ? AND tipo = 'reapertura'", cB.id)?.cuerpo.includes("llamó"),
   "con el motivo anotado");
await enviar(ventas, "emitir-version", async (f) => { await f.locator("#precioUnitario").fill("2.45"); });
cB = cotDe(codigoB);
ok(cB.estado === "revisada" && cB.version_actual === 2, "la versión nueva, con precio revalidado, es la única aceptable");

// D: otra vence y nadie la recupera.
const crearSolicitud = async (p, cantidad) => {
  await p.goto(BASE + "/cuenta/cotizaciones/nueva");
  await p.fill("#cantidad", String(cantidad));
  await p.fill("#direccionEntrega", "Planta Naviera, km 5 vía a la Costa");
  await p.click('form[data-nueva-cotizacion] button[type="submit"]');
  await p.waitForSelector("[data-solicitud-recibida]");
  return (await p.innerText("[data-solicitud-recibida]")).match(/COT-\d{4}-\d{4}/)[0];
};
const codigoD = await crearSolicitud(maria, 3000);
const codigoH = await crearSolicitud(maria, 3100);
for (const code of [codigoD, codigoH]) {
  await ventas.goto(`${BASE}/portal/cotizaciones/${cotDe(code).id}`);
  await enviar(ventas, "emitir-version", async (f) => { await f.locator("#precioUnitario").fill("2.4"); });
}
const idD = cotDe(codigoD).id;
const idH = cotDe(codigoH).id;
// La de H tiene una retención documentada.
await ventas.goto(`${BASE}/portal/cotizaciones/${idH}`);
await enviar(ventas, "retener", async (f) => {
  await f.locator("#motivoRetencion").fill("Reclamo abierto del cliente sobre la entrega anterior");
  await f.locator("#revisarEl").fill(new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10));
});
ok(uno("SELECT COUNT(*) AS n FROM retenciones WHERE cotizacion_id = ? AND estado = 'activa'", idH).n === 1,
   "una retención se registra con motivo, responsable y fecha de revisión");
// Las dos vencieron hace diez días: su semana terminó hace tres.
db.prepare("UPDATE cotizacion_versiones SET vence_el = datetime('now', '-10 days') WHERE cotizacion_id IN (?, ?)").run(idD, idH);
const enlaceD = await (async () => {
  // Para comprobar que su enlace muere con ella, se le da uno a mano.
  db.prepare("INSERT INTO enlaces_privados (tipo, cotizacion_id, token_hash) VALUES ('cotizacion', ?, ?)")
    .run(idD, createHash("sha256").update("token-de-prueba-de-la-cotizacion-d-0123456789").digest("hex"));
  return "token-de-prueba-de-la-cotizacion-d-0123456789";
})();
await mantener(ventas);
ok(!cotDe(codigoD), "la que venció hace diez días sin nada que la proteja se borró");
ok(q("SELECT * FROM audit_log WHERE action = 'cotizacion.eliminada' AND entity_id = ?", codigoD).length === 1,
   "y en la bitácora queda solo su código");
await v.goto(`${BASE}/cotizacion/${enlaceD}`);
ok(await v.locator("[data-enlace-no-disponible]").count() === 1, "su enlace ya no abre nada");
await ventas.goto(`${BASE}/portal/cotizaciones/${idH}`);
ok(Boolean(cotDe(codigoH)) && cotDe(codigoH).estado === "vencida", "la retenida venció pero no se borró");
ok((await ventas.innerText("[data-proteccion]")).includes("retención"), "y la ficha dice por qué");
ok(await ventas.locator("[data-reabrir]").count() === 1, "fuera de la semana, la retención deja recuperarla");
ok(cotDe(codigoH).version_actual === 1 && uno("SELECT vence_el FROM cotizacion_versiones WHERE cotizacion_id = ? AND numero = 1", idH).vence_el < uno("SELECT datetime('now') AS d").d,
   "la retención no alarga el precio: sigue vencido");
// Al liberarla, otra semana desde hoy; no se borra en el acto.
await ventas.locator('[data-retencion="activa"] input[name="resolucion"]').fill("Reclamo resuelto");
await ventas.locator('[data-retencion="activa"] button[type="submit"]').click();
await ventas.waitForTimeout(1500);
await mantener(ventas);
const cH = cotDe(codigoH);
ok(cH && cH.borrar_desde > uno("SELECT datetime('now', '+6 days') AS d").d,
   "al liberar la retención con el plazo ya pasado, tiene otra semana: no se borra en el mismo minuto");

// Reabrir algo que ya se borró: la operación lo dice, no lo resucita.
// Se cambia el campo oculto con la página ya hidratada: si React la pinta
// después, devuelve el campo a su valor y se reabriría la otra.
await ventas.goto(`${BASE}/portal/cotizaciones/${idH}`);
await ventas.waitForLoadState("networkidle");
await ventas.waitForTimeout(500);
await ventas.locator("[data-reabrir] input[name=motivo]").fill("Intento de recuperar una borrada");
await ventas.evaluate((id) => {
  document.querySelector('[data-reabrir] input[name="cotizacionId"]').value = String(id);
}, idD);
ok(await ventas.locator('[data-reabrir] input[name="cotizacionId"]').inputValue() === String(idD),
   "el formulario de reabrir apunta ahora a la cotización borrada");
await ventas.locator('[data-reabrir] button[type="submit"]').click();
await ventas.waitForTimeout(1500);
ok((await ventas.innerText("[data-reabrir]")).match(/ya no existe|no existe/) !== null && !cotDe(codigoD)
   && cotDe(codigoH).estado === "vencida",
   "reabrir una cotización borrada no se puede: hace falta una solicitud nueva");

/* ============================================================== avisos */
console.log("\nAvisos");

await maria.goto(BASE + "/cuenta/notificaciones");
const avisos = await maria.locator('[data-aviso][data-leido="no"]').count();
ok(avisos > 0, `la campana de la cuenta tiene sus avisos (${avisos} sin leer)`);
await maria.click('button:has-text("Marcar todo como leído")');
await maria.waitForTimeout(1200);
ok(await maria.locator('[data-aviso][data-leido="no"]').count() === 0, "y se marcan como leídos");
const correos = q("SELECT * FROM correos_salientes WHERE cifrado = 0");
const importes = q("SELECT total, subtotal, impuestos FROM cotizacion_versiones").flatMap((r) => [r.total, r.subtotal]);
ok(correos.length > 5 && correos.every((c) => !/\$|USD/.test(c.cuerpo) && !muestraImporte(c.cuerpo, ...importes)),
   `ninguno de los ${correos.length} correos lleva un precio`);
ok(q("SELECT clave, COUNT(*) AS n FROM correos_salientes GROUP BY clave HAVING n > 1").length === 0,
   "y ninguno está dos veces");

/* ================================================= mantenimiento externo */
console.log("\nLa ruta para el cron");
const sinClave = await fetch(BASE + "/api/cotizaciones/mantenimiento", { method: "POST" });
ok(sinClave.status === 404, "sin MANTENIMIENTO_CLAVE configurada, la ruta de mantenimiento no existe");

/* ============================================================ errores */
console.log("\nSin errores en la consola");
ok(errores.length === 0, `sin errores de página (${errores.slice(0, 3).join(" | ") || "ninguno"})`);

await navegador.close();
db.close();
console.log(`\n${n - fallos.length}/${n} comprobaciones`);
if (fallos.length) {
  console.log("\nFallaron:\n" + fallos.map((f) => "  · " + f).join("\n"));
  process.exit(1);
}
