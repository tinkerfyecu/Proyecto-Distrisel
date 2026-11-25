/**
 * Registro de ventas por el personal y analítica del negocio, de punta a punta
 * contra el servidor real.
 */
import { chromium } from "playwright";
import Database from "better-sqlite3";
import { cargarEntorno, entrarAlPortal } from "./ayuda-sesion.mjs";

cargarEntorno();

const BASE = process.env.BASE || "http://localhost:3100";
const db = new Database(process.env.DB || "data/distrisel.db", { readonly: true });

const fallos = [];
const errores = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };

const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const ctx = await navegador.newContext({ viewport: { width: 1280, height: 1000 } });
const p = await ctx.newPage();
p.on("pageerror", (e) => errores.push("pageerror: " + e.message));
// Un recurso externo —las tipografías— que no carga porque este entorno
// intercepta el TLS no es un fallo de la página. Se ignora ese caso concreto;
// cualquier otro error de consola sigue contando.
const esRecursoExterno = (t) =>
  /ERR_CERT_AUTHORITY_INVALID|ERR_CONNECTION_RESET|fonts\.(googleapis|gstatic)/.test(t);
p.on("console", (m) => { if (m.type() === "error" && !esRecursoExterno(m.text())) errores.push(m.text()); });

async function entrar(correo, clave) {
  await ctx.clearCookies();
  // El personal tiene verificación en dos pasos obligatoria: la ayuda enrola
  // la primera vez y teclea el código las siguientes.
  await entrarAlPortal(p, BASE, correo, clave);
  await p.waitForTimeout(300);
}

/* ------------------------------------------------- registrar una venta --- */
console.log("\nRegistro de ventas por el personal");

await entrar("ventas@distrisel.com.ec", "Ventas2026!");
await p.goto(BASE + "/portal/pedidos");
await p.waitForTimeout(300);
ok(await p.locator('a[href="/portal/pedidos/nueva"]').count() > 0,
   "la cola de solicitudes ofrece registrar una venta");

await p.click('a[href="/portal/pedidos/nueva"]');
await p.waitForURL("**/portal/pedidos/nueva");
await p.waitForTimeout(300);

const antes = db.prepare("SELECT COUNT(*) AS n FROM orders").get().n;

// Elegir cliente rellena su dirección guardada.
const opciones = await p.locator('select[name="customerId"] option').allTextContents();
const cliente = opciones.find((o) => /Cementos/.test(o));
ok(!!cliente, "el selector lista los clientes con su empresa");
await p.selectOption('select[name="customerId"]', { label: cliente });
await p.waitForTimeout(200);
const direccion = await p.inputValue('input[name="deliveryAddress"]');
ok(/Daule/.test(direccion), `traer el cliente rellena su punto de entrega (${direccion})`);

await p.fill('input[name="quantity"]', "12000");
await p.fill('input[name="unitPrice"]', "1.48");
await p.waitForTimeout(250);
const totalVisible = await p.innerText("#contenido");
ok(/17\.760|17,760/.test(totalVisible), "el total se calcula a la vista antes de guardar");

await p.selectOption('select[name="channel"]', "whatsapp");
await p.selectOption('select[name="status"]', "confirmado");
await p.click('#contenido form button[type="submit"]');
await p.waitForTimeout(1000);

const despues = db.prepare("SELECT COUNT(*) AS n FROM orders").get().n;
ok(despues === antes + 1, `se guarda una solicitud nueva (${antes} → ${despues})`);

const venta = db.prepare("SELECT * FROM orders ORDER BY id DESC LIMIT 1").get();
ok(venta.quantity === 12000, `guarda el volumen (${venta.quantity})`);
ok(Math.abs(venta.quoted_total - 17760) < 0.5, `calcula el total en el servidor (${venta.quoted_total})`);
ok(Math.abs(venta.unit_price - 1.48) < 0.001, `guarda el precio unitario (${venta.unit_price})`);
ok(venta.channel === "whatsapp", `guarda el canal (${venta.channel})`);
ok(venta.status === "confirmado", `respeta el estado inicial (${venta.status})`);
ok(!!venta.created_by, "deja constancia de quién la registró");

const bitacora = db
  .prepare("SELECT * FROM audit_log WHERE entity_id = ? ORDER BY id DESC LIMIT 1")
  .get(venta.code);
ok(bitacora?.action === "order.created_by_staff", "la bitácora registra la venta");
ok(/whatsapp/.test(bitacora?.detail ?? ""), "y anota por dónde entró");

ok(/registrada/i.test(await p.innerText("#contenido")), "la pantalla confirma con el código");

// Sin precio no puede quedar cotizada: no hay nada que el cliente acepte.
await p.goto(BASE + "/portal/pedidos/nueva");
await p.waitForTimeout(300);
await p.selectOption('select[name="customerId"]', { label: cliente });
await p.fill('input[name="quantity"]', "3000");
await p.fill('input[name="deliveryAddress"]', "Planta Norte, portón 2");
await p.selectOption('select[name="status"]', "cotizado");
await p.click('#contenido form button[type="submit"]');
await p.waitForTimeout(900);
const sinPrecio = db.prepare("SELECT * FROM orders ORDER BY id DESC LIMIT 1").get();
ok(sinPrecio.status === "pendiente" && sinPrecio.quoted_total === null,
   `sin precio la venta queda pendiente (${sinPrecio.status})`);

/* El cliente ve en su panel la venta que registró el ejecutivo. */
await entrar("compras@cementoslitoral.com", "Cliente2026!");
await p.goto(BASE + "/cuenta/pedidos");
await p.waitForTimeout(400);
ok((await p.innerText("#contenido")).includes(venta.code),
   "el cliente ve en su panel la venta que registró el ejecutivo");

/* Un cliente no puede registrar ventas a nombre de nadie. */
await p.goto(BASE + "/portal/pedidos/nueva");
await p.waitForTimeout(400);
ok(!p.url().includes("/portal/pedidos/nueva"), `un cliente no accede al registro (${p.url()})`);

/* ------------------------------------------------- analítica del negocio -- */
console.log("\nAnalítica del negocio");

// Un ejecutivo registra ventas, pero no ve las cifras del negocio.
await entrar("ventas@distrisel.com.ec", "Ventas2026!");
await p.goto(BASE + "/admin/negocio");
await p.waitForTimeout(500);
ok(!p.url().includes("/admin/negocio"), `un empleado no ve la analítica del negocio (${p.url()})`);
ok(!(await p.innerText("body")).includes("Ventas cerradas"),
   "y la pantalla no filtra ninguna cifra");
ok(await p.locator('a[href="/admin/negocio"]').count() === 0,
   "su barra lateral tampoco la ofrece");
await p.goto(BASE + "/portal/pedidos/nueva");
await p.waitForTimeout(400);
ok(p.url().includes("/portal/pedidos/nueva") &&
   (await p.innerText("body")).includes("Registrar una venta"),
   "pero sigue pudiendo registrar ventas");

await entrar("admin@distrisel.com.ec", "Admin2026!");
await p.goto(BASE + "/admin/negocio");
await p.waitForTimeout(500);
const t = await p.innerText("#contenido");
ok(/Analítica del negocio/.test(t), "el panel carga para la dirección");
ok(/Ventas cerradas/.test(t), "muestra la facturación del periodo");
ok(/Volumen despachado/.test(t), "muestra el volumen despachado");
ok(/Venta media/.test(t), "muestra la venta media");
ok(/Cotizaciones que cierran/.test(t), "muestra la tasa de cierre");
ok(/Fuel Oil|Diesel 2|MDO2/.test(t), "reparte las ventas por producto");
ok(/WhatsApp|Teléfono|Visita comercial/.test(t), "reparte los pedidos por canal");
ok(/Recibidas[\s\S]*Entregadas/.test(t), "dibuja el embudo del pedido al despacho");
ok(/Cementos del Litoral|Naviera Guayas/.test(t), "lista los mejores clientes");
ok(/Luis Chávez/.test(t), "lista el rendimiento del equipo");
ok(!/\bNaN\b|undefined|\$NaN/.test(t), "sin huecos ni NaN en las cifras");

// El dinero solo cuenta cuando la venta está cerrada.
const esperado = db
  .prepare(`SELECT COALESCE(SUM(quoted_total), 0) AS s FROM orders
            WHERE status IN ('confirmado','despachado','entregado')
              AND created_at >= datetime('now', '-12 months')`)
  .get().s;
const crudo = await p.locator('[data-kpi="Ventas cerradas"]').innerText();
const mostrado = Number(crudo.replace(/[^\d,]/g, "").replace(/,/, ".").replace(/\.(?=.*\.)/g, ""));
ok(Math.abs(mostrado - Math.round(esperado)) <= Math.max(2, esperado * 0.01),
   `la facturación cuadra con la base (panel ${mostrado} · base ${Math.round(esperado)})`);

// Los rangos cambian las cifras.
for (const meses of [3, 6]) {
  await p.click(`a[href="/admin/negocio?meses=${meses}"]`);
  await p.waitForURL(`**meses=${meses}`);
  await p.waitForTimeout(400);
  ok((await p.innerText("#contenido")).includes(`últimos ${meses} meses`),
     `el rango de ${meses} meses carga`);
}

// El gráfico responde al cursor.
await p.goto(BASE + "/admin/negocio");
await p.waitForTimeout(500);
const svg = await p.locator("svg[aria-label='Ventas por mes']").boundingBox();
await p.mouse.move(svg.x + svg.width * 0.6, svg.y + svg.height * 0.7);
await p.waitForTimeout(300);
const globo = await p.locator("#contenido .absolute").first().innerText().catch(() => "");
ok(/solicitudes/.test(globo), `el gráfico muestra el detalle del mes (${globo.replace(/\n/g, " ")})`);

// Un cliente no ve el panel del negocio.
await entrar("compras@cementoslitoral.com", "Cliente2026!");
await p.goto(BASE + "/admin/negocio");
await p.waitForTimeout(400);
ok(!p.url().includes("/admin/negocio"), `un cliente tampoco (${p.url()})`);

// Móvil.
await entrar("admin@distrisel.com.ec", "Admin2026!");
await p.setViewportSize({ width: 390, height: 780 });
await p.goto(BASE + "/admin/negocio");
await p.waitForTimeout(500);
const desborde = await p.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
);
ok(desborde <= 1, `sin desbordamiento horizontal en móvil (${desborde}px)`);

/* --------------------------------------- las cifras del portal son atajos --- */
console.log("\nAtajos del portal");

await p.goto(BASE + "/portal");
await p.waitForTimeout(400);
const tarjetas = p.locator("#contenido a.tarjeta-atajo");
ok(await tarjetas.count() === 4, `las cuatro cifras del portal son enlaces (${await tarjetas.count()})`);
const porCotizar = tarjetas.filter({ hasText: "Por cotizar" });
const contornoAntes = await porCotizar.evaluate((el) => getComputedStyle(el).outlineStyle);
await porCotizar.hover();
await p.waitForTimeout(300);
const contornoEncima = await porCotizar.evaluate((el) => getComputedStyle(el).outlineStyle);
ok(contornoAntes === "none" && contornoEncima === "solid", "al pasar por encima se dibuja el contorno");

/** Pulsa la tarjeta y cuenta lo que hay en la lista a la que lleva. */
async function atajo(etiqueta, ruta, filas) {
  await p.goto(BASE + "/portal");
  await p.waitForTimeout(300);
  const t = p.locator("#contenido a.tarjeta-atajo").filter({ hasText: etiqueta });
  const cifra = Number((await t.locator("p.text-3xl").innerText()).replace(/\D/g, ""));
  await t.click();
  await p.waitForURL((u) => u.pathname === ruta, { timeout: 10000 });
  await p.waitForTimeout(400);
  const enLista = await p.locator(filas).count();
  ok(enLista === cifra, `«${etiqueta}» lleva a su lista, y suma lo mismo (${cifra} → ${enLista})`);
}
await atajo("Por cotizar", "/portal/pedidos", 'input[name="orderId"]');
await atajo("Sin asignar", "/portal/tickets", "#contenido table tbody tr");
await atajo("Urgentes", "/portal/tickets", "#contenido table tbody tr");

await p.setViewportSize({ width: 1280, height: 1500 });
await p.goto(BASE + "/admin/negocio");
await p.waitForTimeout(600);
await p.screenshot({ path: "/tmp/claude-0/-home-user-Website-test/4e41e737-7318-5f91-a387-8f44c97b80a4/scratchpad/negocio-claro.png" });
await p.emulateMedia({ colorScheme: "dark" });
await p.reload();
await p.waitForTimeout(600);
await p.screenshot({ path: "/tmp/claude-0/-home-user-Website-test/4e41e737-7318-5f91-a387-8f44c97b80a4/scratchpad/negocio-oscuro.png" });
await p.emulateMedia({ colorScheme: "light" });
await p.goto(BASE + "/portal/pedidos/nueva");
await p.waitForTimeout(400);
await p.screenshot({ path: "/tmp/claude-0/-home-user-Website-test/4e41e737-7318-5f91-a387-8f44c97b80a4/scratchpad/venta-nueva.png" });

await navegador.close();
db.close();

console.log(`\n${n - fallos.length}/${n} comprobaciones correctas`);
if (errores.length) {
  console.log("\nErrores de consola:");
  for (const e of [...new Set(errores)]) console.log("  ·", e);
}
if (fallos.length) { console.log("\nFallan:", fallos.join(" | ")); process.exit(1); }
