/**
 * Pedidos y seguimiento, en Chromium contra el servidor y la base:
 *
 *  - un precio no se confirma sin que el cliente lo apruebe, y después queda
 *    fijado aunque se intente cambiar saltándose la pantalla;
 *  - las etapas avanzan a mano y cada cambio queda en el historial; ir hacia
 *    atrás es una corrección y exige el motivo;
 *  - el cliente pide la cancelación y Distrisel decide;
 *  - el enlace de seguimiento pide su código, enseña solo la etapa —nunca
 *    precios, empresa, dirección ni notas internas—, no abre ninguna cuenta,
 *    no sirve como enlace de cotización, se bloquea al quinto código equivocado
 *    y muere al revocarlo.
 *
 *   npm run db:reset && PORT=3100 npm start
 *   node scripts/prueba-pedidos.mjs
 */
import { createHash } from "node:crypto";
import { chromium } from "playwright";
import Database from "better-sqlite3";
import { cargarEntorno, entrarAlPortal } from "./ayuda-sesion.mjs";

cargarEntorno();

const BASE = process.env.BASE || "http://localhost:3100";
const db = new Database(process.env.DB || "data/distrisel.db");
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
const pedido = (code) => uno("SELECT * FROM orders WHERE code = ?", code);
const fmt = new Intl.NumberFormat("es-EC", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Cambia el pedido desde su ficha del portal. */
async function controlar(p, id, { etapa, total, aprobado, motivo, interno } = {}) {
  await p.goto(`${BASE}/portal/pedidos/${id}`);
  const f = p.locator(`form:has(input[name="orderId"][value="${id}"])`).first();
  if (etapa) await f.locator('select[name="etapa"]').selectOption(etapa);
  if (total !== undefined) await f.locator('input[name="quotedTotal"]').fill(String(total));
  if (aprobado) await f.locator('select[name="aprobadoPor"]').selectOption(aprobado);
  if (motivo) await f.locator('input[name="motivo"]').fill(motivo);
  if (interno) await f.locator('input[name="interno"]').fill(interno);
  await f.locator('button:has-text("Guardar")').click();
  await p.waitForTimeout(1600);
  return (await f.innerText()).trim();
}

const ventas = await pestaña();
await entrarAlPortal(ventas, BASE, "ventas@distrisel.com.ec", "Ventas2026!");
const maria = await pestaña();
await entrarCliente(maria, "cliente@navieraguayas.com");

/* ====================================================== precio aprobado */
console.log("\nEl precio lo aprueba el cliente antes de confirmar");

let o1 = pedido("SC-2026-0001");
ok(o1.etapa === "pendiente_confirmacion" && o1.status === "cotizado" && o1.quoted_total === 24800 && !o1.precio_aprobado_el,
   "una solicitud anterior a las etapas recibió la suya sin cambiar su estado (cotizada, sin aprobar)");
let texto = await controlar(ventas, o1.id, { etapa: "confirmado" });
o1 = pedido("SC-2026-0001");
ok(/aprobar el precio/.test(texto) && o1.status === "cotizado", "confirmar sin que el cliente aprobara el precio se rechaza");
texto = await controlar(ventas, o1.id, { total: 25000 });
o1 = pedido("SC-2026-0001");
ok(o1.quoted_total === 25000 && o1.etapa === "cambios_pendientes" && !o1.precio_aprobado_el,
   "un precio nuevo deja el pedido en «Cambios por aprobar»");
ok(q("SELECT * FROM notificaciones WHERE evento = 'pedido_cambios_pendientes' AND enlace = ?", `/cuenta/pedidos/${o1.id}`).length === 1,
   "y se avisa al cliente");
const pedro = await pestaña();
await entrarCliente(pedro, "compras@navieraguayas.com");
await pedro.goto(`${BASE}/cuenta/pedidos/${o1.id}`);
ok((await pedro.innerText("[data-aprobar-precio]")).includes("Lo aprueba quien hizo el pedido")
   && await pedro.locator("[data-aprobar-precio] button").count() === 0,
   "un colega lo ve, pero lo aprueba quien hizo el pedido");
await maria.goto(`${BASE}/cuenta/pedidos/${o1.id}`);
await maria.locator('[data-aprobar-precio] button[type="submit"]').click();
await maria.waitForTimeout(1500);
o1 = pedido("SC-2026-0001");
ok(o1.etapa === "pendiente_confirmacion" && o1.precio_aprobado_el && o1.precio_aprobado_por.includes("María"),
   "el cliente aprueba el precio desde su cuenta");
texto = await controlar(ventas, o1.id, { etapa: "confirmado" });
o1 = pedido("SC-2026-0001");
ok(o1.etapa === "confirmado" && o1.status === "confirmado", "ahora sí se confirma");

await ventas.goto(`${BASE}/portal/pedidos/${o1.id}`);
ok(await ventas.locator(`input[name="quotedTotal"]`).count() === 0, "confirmado, el precio ya no se puede editar en la pantalla");
// Saltándose la pantalla: se añade el campo a mano.
await ventas.evaluate((id) => {
  const f = document.querySelector(`form:has(input[name="orderId"][value="${id}"])`);
  const i = document.createElement("input");
  i.name = "quotedTotal"; i.value = "1"; i.type = "hidden"; f.appendChild(i);
}, o1.id);
await ventas.locator(`form:has(input[name="orderId"][value="${o1.id}"]) button:has-text("Guardar")`).first().click();
await ventas.waitForTimeout(1500);
ok(pedido("SC-2026-0001").quoted_total === 25000
   && (await ventas.innerText(`form:has(input[name="orderId"][value="${o1.id}"])`)).includes("fijado"),
   "y el servidor lo rechaza aunque se le mande: el precio quedó fijado al confirmar");

// Un responsable tiene que ser alguien del personal.
const idMaria = uno("SELECT id FROM users WHERE email = 'cliente@navieraguayas.com'").id;
await ventas.goto(`${BASE}/portal/pedidos/${o1.id}`);
await ventas.evaluate(([id, cliente]) => {
  const s = document.querySelector(`form:has(input[name="orderId"][value="${id}"]) select[name="assignedTo"]`);
  const o = document.createElement("option"); o.value = String(cliente); o.textContent = "cliente"; s.appendChild(o); s.value = String(cliente);
}, [o1.id, idMaria]);
await ventas.locator(`form:has(input[name="orderId"][value="${o1.id}"]) button:has-text("Guardar")`).first().click();
await ventas.waitForTimeout(1500);
ok(pedido("SC-2026-0001").assigned_to !== idMaria
   && (await ventas.innerText(`form:has(input[name="orderId"][value="${o1.id}"])`)).includes("personal"),
   "asignar un pedido a una cuenta que no es del personal se rechaza");

/* ================================================= seguimiento privado */
console.log("\nEl enlace de seguimiento");

await maria.goto(`${BASE}/cuenta/pedidos/${o1.id}`);
await maria.locator('form[data-crear-seguimiento] button[type="submit"]').click();
await maria.waitForSelector("[data-enlace-url]");
const url = (await maria.innerText("[data-enlace-url]")).trim();
const pin = (await maria.innerText("[data-enlace-pin]")).trim();
const token = url.split("/seguimiento/")[1];
ok(/^\d{6}$/.test(pin) && token?.length >= 40, "el cliente crea el enlace de su pedido, con código");
const e1 = uno("SELECT * FROM enlaces_privados WHERE pedido_id = ? AND revocado_el IS NULL", o1.id);
ok(e1?.tipo === "seguimiento" && e1.token_hash === createHash("sha256").update(token).digest("hex") && e1.pin_hash && e1.vence_el === null,
   "guardado por su huella, con código, y sin fecha de fin mientras el despacho no termine");

const r = await pestaña();
await r.goto(`${BASE}/cotizacion/${token}`);
ok(await r.locator("[data-enlace-no-disponible]").count() === 1, "un token de seguimiento no abre nada como cotización");
const resp = await r.goto(url);
ok(await r.locator("form[data-verificar-codigo]").count() === 1 && !(await r.content()).includes("SC-2026-0001"),
   "sin el código no se ve ni la referencia del pedido");
ok(/noindex/.test(resp.headers()["x-robots-tag"] || "") && resp.headers()["referrer-policy"] === "no-referrer",
   "ni lo indexan los buscadores, ni sale como referer");
await r.fill("#pin", pin === "000000" ? "111111" : "000000");
await r.click('form[data-verificar-codigo] button[type="submit"]');
await r.waitForTimeout(1200);
ok(await r.locator("[data-error-accion]").count() === 1 && await r.locator("[data-seguimiento]").count() === 0,
   "con un código equivocado, nada");
await r.fill("#pin", pin);
await r.click('form[data-verificar-codigo] button[type="submit"]');
await r.waitForSelector("[data-seguimiento]");
ok(await r.locator('[data-seguimiento-etapa="confirmado"]').count() === 1, "con el código, se ve la etapa: confirmado");
const visto = await r.innerText("body");
const empresa = uno("SELECT e.nombre FROM empresas e JOIN users u ON u.empresa_id = e.id WHERE u.id = ?", o1.user_id).nombre;
ok(!/\$|USD|precio|factura|total/i.test(visto) && ![25000, o1.unit_price].some((x) => x && (visto.includes(fmt.format(x)) || visto.includes(String(x)))),
   "ni precios, ni facturas, ni totales");
ok(!visto.includes(empresa) && !visto.includes(o1.delivery_address) && !visto.includes("María"),
   "ni la empresa, ni la dirección, ni el nombre del cliente");
await r.goto(BASE + "/cuenta");
ok(r.url().includes("/ingresar"), "quien sigue el despacho no entra a ninguna cuenta");

/* ======================================================== las etapas */
console.log("\nLas etapas, a mano y con historial");

await controlar(ventas, o1.id, { etapa: "en_preparacion", interno: "Placa GBA-1234, chofer Luis Mora" });
await r.goto(url);
const preparando = await r.innerText("body");
ok(preparando.includes("En preparación") && !preparando.includes("GBA-1234") && !preparando.includes("Luis Mora"),
   "el seguimiento muestra la etapa nueva y nunca las notas internas (vehículo, chofer)");
await maria.goto(`${BASE}/cuenta/pedidos/${o1.id}`);
ok(!(await maria.innerText("body")).includes("GBA-1234"), "tampoco el cliente las ve");
await ventas.goto(`${BASE}/portal/pedidos/${o1.id}`);
ok((await ventas.innerText("[data-historial-pedido]")).includes("GBA-1234"), "el personal sí, en su historial");

await controlar(ventas, o1.id, { etapa: "vehiculo_asignado" });
await controlar(ventas, o1.id, { etapa: "en_camino" });
o1 = pedido("SC-2026-0001");
ok(o1.status === "despachado", "«en camino» escribe «despachado», que es lo que leen la analítica y la facturación");
const facturas = () => q("SELECT * FROM integracion_eventos WHERE tipo = 'venta.facturar' AND referencia = 'SC-2026-0001'");
ok(facturas().length === 1, "y deja la venta para facturar, una vez");
await controlar(ventas, o1.id, { etapa: "entregado" });
o1 = pedido("SC-2026-0001");
const e1b = uno("SELECT * FROM enlaces_privados WHERE id = ?", e1.id);
ok(o1.etapa === "entregado" && o1.entregado_el && e1b.vence_el > uno("SELECT datetime('now', '+6 days') AS d").d,
   "al entregarlo, el seguimiento pasa a tener fecha de fin: unos días después de la entrega");
await r.goto(url);
ok(await r.locator('[data-seguimiento-etapa="entregado"]').count() === 1, "y el receptor lo ve entregado");
const eventos = q("SELECT * FROM pedido_eventos WHERE pedido_id = ? ORDER BY id", o1.id);
ok(eventos.length >= 6 && eventos.every((e) => e.actor_nombre && e.creado),
   `cada cambio quedó en el historial con quién y cuándo (${eventos.length} eventos)`);

texto = await controlar(ventas, o1.id, { etapa: "en_camino" });
ok(/corrección/.test(texto) && pedido("SC-2026-0001").etapa === "entregado",
   "volver de «entregado» a «en camino» sin motivo se rechaza: es una corrección");
await controlar(ventas, o1.id, { etapa: "en_camino", motivo: "Se marcó entregado por error; la descarga sigue en curso" });
const correccion = uno("SELECT * FROM pedido_eventos WHERE pedido_id = ? ORDER BY id DESC LIMIT 1", o1.id);
ok(pedido("SC-2026-0001").etapa === "en_camino" && correccion.correccion === 1 && correccion.motivo.includes("por error"),
   "con el motivo sí, y queda marcada como corrección en el historial");
ok(facturas().length === 1, "volver a pasar por «despachado» no factura dos veces");
ok(q("SELECT * FROM audit_log WHERE action = 'order.etapa_corregida' AND entity_id = 'SC-2026-0001'").length === 1,
   "y la corrección está en la bitácora");

await controlar(ventas, o1.id, { etapa: "fallido", motivo: "Muelle cerrado por marea" });
await controlar(ventas, o1.id, { etapa: "reprogramado" });
o1 = pedido("SC-2026-0001");
ok(o1.etapa === "reprogramado" && o1.status === "confirmado", "una entrega fallida se reprograma y vuelve a prepararse");

/* ==================================================== revocar y bloquear */
console.log("\nRevocar y limitar intentos");

await maria.goto(`${BASE}/cuenta/pedidos/${o1.id}`);
await maria.locator('form[data-revocar-seguimiento] button[type="submit"]').click();
await maria.waitForTimeout(1500);
await r.goto(url);
ok(await r.locator("[data-enlace-no-disponible]").count() === 1, "revocado, el enlace deja de abrir nada al instante, aunque haya sesión");

await maria.goto(`${BASE}/cuenta/pedidos/${o1.id}`);
await maria.locator('form[data-crear-seguimiento] button[type="submit"]').click();
await maria.waitForSelector("[data-enlace-url]");
const url2 = (await maria.innerText("[data-enlace-url]")).trim();
const pin2 = (await maria.innerText("[data-enlace-pin]")).trim();
const r2 = await pestaña();
for (let i = 0; i < 5; i++) {
  await r2.goto(url2);
  await r2.fill("#pin", String((Number(pin2) + 1 + i) % 1000000).padStart(6, "0"));
  await r2.click('form[data-verificar-codigo] button[type="submit"]');
  await r2.waitForTimeout(700);
}
await r2.goto(url2);
await r2.fill("#pin", pin2);
await r2.click('form[data-verificar-codigo] button[type="submit"]');
await r2.waitForTimeout(1200);
ok((await r2.innerText("body")).includes("Demasiados intentos") && await r2.locator("[data-seguimiento]").count() === 0,
   "tras cinco códigos equivocados, ni el correcto abre: el enlace queda bloqueado un rato");

/* ======================================================= cancelaciones */
console.log("\nCancelaciones");

const jorge = await pestaña();
await entrarCliente(jorge, "compras@cementoslitoral.com");
const o2 = pedido("SC-2026-0002");
ok(o2.etapa === "confirmado" && o2.precio_aprobado_el, "lo confirmado antes de las etapas se da por aprobado");
const r404 = await jorge.goto(`${BASE}/cuenta/pedidos/${o1.id}`);
ok(r404.status() === 404, "un cliente no abre el pedido de otra empresa");
await jorge.goto(`${BASE}/cuenta/pedidos/${o2.id}`);
await jorge.fill("form[data-pedir-cancelacion] textarea", "Paramos la planta esa semana");
await jorge.locator('form[data-pedir-cancelacion] button[type="submit"]').click();
await jorge.waitForTimeout(1500);
ok(pedido("SC-2026-0002").cancelacion_pedida_el && pedido("SC-2026-0002").etapa === "confirmado",
   "un pedido confirmado no se cancela solo: queda pedida la cancelación");
await ventas.goto(`${BASE}/portal/pedidos/${o2.id}`);
await ventas.fill("form[data-rechazar-cancelacion] input[name=motivo]", "El combustible ya está cargado en el autotanque");
await ventas.locator('form[data-rechazar-cancelacion] button[type="submit"]').click();
await ventas.waitForTimeout(1500);
ok(!pedido("SC-2026-0002").cancelacion_pedida_el && pedido("SC-2026-0002").etapa === "confirmado"
   && q("SELECT * FROM notificaciones WHERE evento = 'cancelacion_rechazada'").length === 1,
   "Distrisel puede no aprobarla, con su motivo, y se le avisa al cliente");
await jorge.goto(`${BASE}/cuenta/pedidos/${o2.id}`);
await jorge.fill("form[data-pedir-cancelacion] textarea", "Insistimos: no hay quien reciba");
await jorge.locator('form[data-pedir-cancelacion] button[type="submit"]').click();
await jorge.waitForTimeout(1500);
await ventas.goto(`${BASE}/portal/pedidos/${o2.id}`);
await ventas.locator('form[data-aprobar-cancelacion] button[type="submit"]').click();
await ventas.waitForTimeout(1500);
ok(pedido("SC-2026-0002").etapa === "cancelado" && pedido("SC-2026-0002").status === "cancelado",
   "o aprobarla, y el pedido queda cancelado");

const o3 = pedido("SC-2026-0003");
await maria.goto(BASE + "/cuenta/pedidos");
await maria.locator(`tr[data-codigo="SC-2026-0003"] button:has-text("Cancelar")`).click();
await maria.waitForTimeout(1500);
ok(pedido("SC-2026-0003").etapa === "cancelado", "antes de confirmar, el cliente cancela por sí mismo");
ok(q("SELECT * FROM pedido_eventos WHERE pedido_id = ? AND nueva = 'cancelado'", o3.id).length === 1, "y queda en el historial");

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
