/**
 * Segmentación del acceso: quién puede llegar a qué.
 *
 * Dos partes. La primera lee el código: toda acción de servidor y toda página
 * de las zonas privadas tiene que comprobar quién llama, salvo una lista corta
 * de públicas, cada una con su motivo. La segunda recorre de verdad cada página
 * privada con cada figura —sin sesión, cliente, empleado y administrador— y
 * contrasta el resultado con lo que esa figura puede ver.
 *
 *   npm run db:reset && PORT=3100 npm start
 *   node scripts/prueba-segmentos.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import Database from "better-sqlite3";
import { cargarEntorno, entrarAlPortal } from "./ayuda-sesion.mjs";

cargarEntorno();

const BASE = process.env.BASE || "http://localhost:3100";
const RUTA_BASE = process.env.DB || "data/distrisel.db";
const APP = path.resolve("src/app");

const fallos = [];
const errores = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };

/* ================================================================ el código */
console.log("\nEl código: quién comprueba quién llama");

function archivos(dir) {
  const salida = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) salida.push(...archivos(p));
    else if (/\.tsx?$/.test(e.name)) salida.push(p);
  }
  return salida;
}
const todos = archivos(APP);
const rel = (f) => path.relative(APP, f);

// Lo que cuenta como comprobar quién llama: exigir una figura, leer la sesión
// o el vale del segundo factor, o —para el visitante de una cotización— la
// sesión de su enlace privado, que abre esa cotización y ninguna otra.
const COMPRUEBA = /\b(requireRole|requireStaff|requireUser|getCurrentUser|getSession|verificarPendiente|exigirAccesoCotizacion)\s*\(/;

/** Las acciones que tienen que poder usarse sin sesión, y por qué. */
const ACCIONES_PUBLICAS = {
  "actions/auth.ts#loginAction": "entrar es justo lo que hace quien no tiene sesión",
  "actions/auth.ts#registerAction": "crear una cuenta, igual",
  "actions/contact.ts#contactAction": "el formulario de contacto del sitio público",
  "actions/cotizacion-publica.ts#solicitarCotizacionPublicaAction": "pedir precio no exige cuenta (con cuota por red y campo trampa)",
  "actions/cotizacion-publica.ts#verificarCotizacionAction": "es la que abre la sesión del enlace: comprueba el código, con límite de intentos",
  "actions/cotizacion-publica.ts#salirCotizacionAction": "solo borra la cookie del enlace en este equipo",
  "actions/seguimiento.ts#verificarSeguimientoAction": "abre la sesión del seguimiento: comprueba el código, con límite de intentos",
  "actions/codigos.ts#solicitarCodigoAction": "pide el código antes de tener sesión: la protege el token del enlace, y solo manda al móvil del enlace, con límites",
  "actions/codigos.ts#renovarEnlaceAction": "renueva un enlace vencido: solo manda al correo de la cotización, responde siempre igual y tiene cuota",
};
/** Las rutas que responden sin sesión, y por qué. */
const RUTAS_PUBLICAS = {
  "imagenes/[clave]/route.ts": "las fotografías que sustituyen a los dibujos del sitio, que ve cualquiera",
  "equipos/[clave]/route.ts": "la dirección de antes de esas mismas fotografías, que sirve lo mismo",
  "sesion/latido/route.ts": "no devuelve nada; quien mueve la sesión es el middleware",
  "api/integraciones/listosoft/route.ts": "la llama otro sistema; la protege una firma HMAC, no una sesión",
  "api/whatsapp/route.ts": "la llama Meta o Twilio con los WhatsApp que llegan; la protege su firma, y sin el secreto no existe",
  "api/cotizaciones/mantenimiento/route.ts": "la llama el cron de la plataforma; la protege una clave, y sin ella no existe",
  "api/salud/route.ts": "la comprobación de salud de Docker y del vigía: solo dice {ok}, nada más",
};

const sinComprobar = [];
const publicasVistas = new Set();
let acciones = 0;
for (const f of todos) {
  const texto = fs.readFileSync(f, "utf8");
  if (!/^["']use server["']/.test(texto.trimStart())) continue;
  for (const parte of texto.split(/(?=^export async function )/m).slice(1)) {
    const nombre = parte.match(/^export async function (\w+)/)[1];
    const clave = `${rel(f)}#${nombre}`;
    acciones++;
    if (ACCIONES_PUBLICAS[clave]) { publicasVistas.add(clave); continue; }
    if (!COMPRUEBA.test(parte)) sinComprobar.push(clave);
  }
}
ok(acciones > 30 && sinComprobar.length === 0,
   `las ${acciones} acciones de servidor comprueban quién llama, salvo las públicas (${sinComprobar.join(", ") || "ninguna falta"})`);
ok(Object.keys(ACCIONES_PUBLICAS).every((k) => publicasVistas.has(k)),
   "y la lista de públicas no nombra ninguna que ya no exista");

const paginasPrivadas = todos.filter((f) => /^(admin|portal|cuenta)\//.test(rel(f)) && f.endsWith("page.tsx"));
const paginasSinComprobar = paginasPrivadas.filter((f) => !COMPRUEBA.test(fs.readFileSync(f, "utf8")));
ok(paginasSinComprobar.length === 0,
   `cada una de las ${paginasPrivadas.length} páginas privadas lo comprueba ella misma, no solo su plantilla (${paginasSinComprobar.map(rel).join(", ") || "todas"})`);

const rutas = todos.filter((f) => f.endsWith("route.ts"));
const rutasSueltas = rutas.filter((f) => !COMPRUEBA.test(fs.readFileSync(f, "utf8")) && !RUTAS_PUBLICAS[rel(f)]);
ok(rutasSueltas.length === 0,
   `las rutas que responden sin sesión son solo las previstas (${rutasSueltas.map(rel).join(", ") || "ninguna más"})`);

/* ======================================================== el recorrido === */
console.log("\nCada página privada con cada figura");

const db = new Database(RUTA_BASE);
const id = (sql, ...p) => db.prepare(sql).get(...p)?.id;
const maria = id("SELECT id FROM users WHERE email = 'cliente@navieraguayas.com'");
const jorge = id("SELECT id FROM users WHERE email = 'compras@cementoslitoral.com'");
const ticketMaria = id("SELECT id FROM tickets WHERE user_id = ? ORDER BY id LIMIT 1", maria);
const ticketJorge = id("SELECT id FROM tickets WHERE user_id = ? ORDER BY id LIMIT 1", jorge);
let conversacion = id("SELECT id FROM chat_conversations LIMIT 1");
if (!conversacion) {
  conversacion = Number(db.prepare(
    "INSERT INTO chat_conversations (public_id) VALUES ('prueba-segmentos')",
  ).run().lastInsertRowid);
}
const producto = id("SELECT id FROM products ORDER BY id LIMIT 1");
const pedidoMaria = id("SELECT id FROM orders WHERE user_id = ? ORDER BY id LIMIT 1", maria);
// La siembra no trae cotizaciones: se crea una de María, como la conversación.
let cotizacionMaria = id("SELECT id FROM cotizaciones WHERE user_id = ? LIMIT 1", maria);
if (!cotizacionMaria) {
  cotizacionMaria = Number(db.prepare(
    `INSERT INTO cotizaciones (code, user_id, contacto_nombre, contacto_correo, product_id, cantidad, unidad,
       direccion_entrega, origen)
     VALUES ('COT-PRUEBA-0001', ?, 'María Salazar', 'cliente@navieraguayas.com', ?, 1000, 'galón', 'Planta Naviera', 'cuenta')`,
  ).run(maria, producto).lastInsertRowid);
}
db.close();

/** Cada carpeta dinámica, con un valor que exista en la base sembrada. */
const VALORES = {
  "cuenta/tickets/[id]": ticketMaria,
  "portal/tickets/[id]": ticketMaria,
  "portal/clientes/[id]": maria,
  "admin/conversaciones/[id]": conversacion,
  "admin/productos/[id]": producto,
  "cuenta/cotizaciones/[id]": cotizacionMaria,
  "portal/cotizaciones/[id]": cotizacionMaria,
  "cuenta/pedidos/[id]": pedidoMaria,
  "portal/pedidos/[id]": pedidoMaria,
};
const direcciones = paginasPrivadas.map((f) => {
  let r = "/" + path.dirname(rel(f));
  for (const [patron, valor] of Object.entries(VALORES)) r = r.replace("/" + patron, "/" + patron.replace("[id]", String(valor)));
  return r;
}).sort();
ok(!direcciones.some((d) => d.includes("[")), "todas las páginas dinámicas tienen un valor que probar");

const PERMISOS = { "/cuenta": ["customer"], "/portal": ["employee", "admin"], "/admin": ["admin"] };
const puede = (dir, figura) =>
  Object.entries(PERMISOS).some(([pre, figuras]) => (dir === pre || dir.startsWith(pre + "/")) && figuras.includes(figura));

const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const esRecursoExterno = (t) =>
  /ERR_CERT_AUTHORITY_INVALID|ERR_CONNECTION_RESET|fonts\.(googleapis|gstatic)|404 \(Not Found\)/.test(t);
async function pestaña() {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errores.push("pageerror: " + e.message.slice(0, 60) + " en " + new URL(p.url()).pathname));
  p.on("console", (m) => { if (m.type() === "error" && !esRecursoExterno(m.text())) errores.push(m.text()); });
  return p;
}

const figuras = {};
figuras.anonimo = await pestaña();
figuras.customer = await pestaña();
await figuras.customer.goto(BASE + "/ingresar");
await figuras.customer.fill('input[name="email"]', "cliente@navieraguayas.com");
await figuras.customer.fill('input[name="password"]', "Cliente2026!");
await figuras.customer.click('button[type="submit"]');
await figuras.customer.waitForURL("**/cuenta**");
figuras.employee = await pestaña();
await entrarAlPortal(figuras.employee, BASE, "soporte@distrisel.com.ec", "Soporte2026!");
figuras.admin = await pestaña();
await entrarAlPortal(figuras.admin, BASE, "admin@distrisel.com.ec", "Admin2026!");

const NOMBRE = { anonimo: "sin sesión", customer: "cliente", employee: "empleado", admin: "administrador" };
/**
 * Páginas que ya no existen y llevan a donde está ahora lo suyo, y por qué.
 * Llegar es acabar allí; sin permiso, se cierran igual que las demás.
 */
const REDIRIGEN = {
  "/admin/mensajes": ["/portal/tickets", "«Mensajes web» se unió a los tickets: lleva a los del canal Web"],
  "/admin/equipos": ["/admin/imagenes", "«Fotos de equipos» es ahora una carpeta de «Imágenes del sitio»"],
};
for (const [figura, p] of Object.entries(figuras)) {
  const malas = [];
  for (const dir of direcciones) {
    const respuesta = await p.goto(BASE + dir);
    const final = new URL(p.url()).pathname;
    const llego = final === (REDIRIGEN[dir]?.[0] ?? dir) && respuesta?.status() === 200;
    const debe = figura !== "anonimo" && puede(dir, figura);
    // Sin permiso se acaba en el acceso o en «sin permiso»; nunca en la página.
    const bienCerrada = !llego && ["/ingresar", "/sin-permiso"].includes(final);
    if (debe ? !llego : !bienCerrada) malas.push(`${dir} → ${final} (${respuesta?.status()})`);
  }
  const permitidas = direcciones.filter((d) => figura !== "anonimo" && puede(d, figura)).length;
  ok(malas.length === 0,
     `${NOMBRE[figura]}: llega a sus ${permitidas} páginas y a ninguna de las otras ${direcciones.length - permitidas} (${malas.join("; ") || "todo en orden"})`);
}

/* ------------------------------------------------ un solo formato de campo */
console.log("\nCampos con un solo formato");

/**
 * Fondo, borde, esquinas y letra de cada campo de texto visible. Un campo sin
 * la clase .input sale con el gris del navegador junto a los demás: pasó en la
 * demostración, y se mira aquí en todas las páginas de cada figura.
 */
async function firmasDeCampos(p) {
  await p.mouse.move(1, 1);
  await p.evaluate(() => document.activeElement?.blur?.());
  await p.waitForTimeout(250);
  return p.evaluate(() => {
    const fuera = ["checkbox", "radio", "file", "range", "hidden", "submit", "button", "color"];
    return [...document.querySelectorAll("input, select, textarea")]
      .filter((el) => !fuera.includes(el.type) && el.offsetParent !== null && !el.closest("[data-chat]"))
      .map((el) => {
        const c = getComputedStyle(el);
        return {
          campo: el.id || el.name || el.tagName.toLowerCase(),
          firma: [c.backgroundColor, `${c.borderTopWidth} ${c.borderTopStyle} ${c.borderTopColor}`,
                  c.borderTopLeftRadius, c.fontSize, `relleno ${c.paddingTop}`].join(" · "),
        };
      });
  });
}
const distintos = [];
const cuenta = new Map();
let camposVistos = 0;
const recorrido = [
  ["anonimo", ["/contacto", "/ingresar", "/registro"]],
  ["customer", direcciones.filter((d) => puede(d, "customer"))],
  ["admin", direcciones.filter((d) => puede(d, "admin"))],
];
for (const [figura, rutas] of recorrido) {
  for (const dir of rutas) {
    await figuras[figura].goto(BASE + dir);
    for (const c of await firmasDeCampos(figuras[figura])) {
      camposVistos++;
      cuenta.set(c.firma, (cuenta.get(c.firma) ?? 0) + 1);
      distintos.push({ dir, ...c });
    }
  }
}
// El formato es el que tiene la mayoría; lo que no lo tiene, se nombra.
const formato = [...cuenta].sort((a, b) => b[1] - a[1])[0]?.[0];
const fueraDeFormato = distintos.filter((c) => c.firma !== formato);
ok(camposVistos > 60 && fueraDeFormato.length === 0,
   `los ${camposVistos} campos de las páginas públicas, del cliente y de administración tienen un solo formato` +
   (fueraDeFormato.length ? ` — distintos (${fueraDeFormato.length}): ` +
     fueraDeFormato.slice(0, 8).map((c) => `${c.dir} ${c.campo}: ${c.firma}`).join(" | ") : ""));

// Al pasar por encima, el borde cambia: se ve dónde se puede escribir.
const anon = figuras.anonimo;
await anon.goto(BASE + "/contacto");
await anon.mouse.move(1, 1);
await anon.waitForTimeout(250);
const campoContacto = anon.locator('input[name="name"]');
const bordeQuieto = await campoContacto.evaluate((el) => getComputedStyle(el).borderTopColor);
await campoContacto.hover();
await anon.waitForTimeout(300);
ok(await campoContacto.evaluate((el) => getComputedStyle(el).borderTopColor) !== bordeQuieto,
   "al pasar por encima de un campo, su borde cambia");

// Dentro de su zona, un cliente no llega a lo de otro cambiando el número.
const ajena = await figuras.customer.goto(BASE + `/cuenta/tickets/${ticketJorge}`);
const textoAjena = await figuras.customer.innerText("body");
ok(ajena?.status() === 404 && !textoAjena.includes("Cementos"),
   "un cliente no abre el ticket de otro cambiando el número de la dirección");

// El latido es público a propósito: tiene que serlo, y no revela nada.
const latido = await figuras.anonimo.request.post(BASE + "/sesion/latido");
ok(latido.status() === 204 && (await latido.text()) === "", "el latido no devuelve nada a quien no tiene sesión");

await navegador.close();

console.log(`\n${n - fallos.length}/${n} comprobaciones correctas`);
if (errores.length) {
  console.log("\nErrores de consola:");
  for (const e of [...new Set(errores)]) console.log("  ·", e);
}
if (fallos.length) { console.log("\nFallan:", fallos.join(" | ")); process.exit(1); }
if (errores.length) process.exit(2);
