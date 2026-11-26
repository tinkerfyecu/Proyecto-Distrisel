/**
 * Integraciones con sistemas externos (Listo Soft): la bandeja de salida, el
 * conector y el aviso firmado de entrada.
 *
 * Como la API real de Listo Soft todavía no está, se levanta un Listo Soft de
 * mentira en el puerto 3999 que contesta como supone el conector, y un segundo
 * servidor de la plataforma en el 3102, con su propia base de demostración y la
 * integración encendida. Así se prueba el camino entero sin tocar nada real.
 *
 *   npm run db:reset && npm run build && PORT=3100 npm start
 *   node scripts/prueba-integraciones.mjs
 */
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import Database from "better-sqlite3";
import { cargarEntorno, entrarAlPortal } from "./ayuda-sesion.mjs";

cargarEntorno();

const BASE = process.env.BASE || "http://localhost:3100";
const BASE_B = "http://localhost:3102";
const RUTA_A = process.env.DB || "data/distrisel.db";
const carpeta = mkdtempSync(join(tmpdir(), "distrisel-integra-"));
const RUTA_B = join(carpeta, "integra.db");

const fallos = [];
const errores = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };

const consulta = (ruta, sql, ...p) => {
  const db = new Database(ruta, { readonly: true });
  try { return db.prepare(sql).all(...p); } finally { db.close(); }
};

const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const esRecursoExterno = (t) => /ERR_CERT_AUTHORITY_INVALID|ERR_CONNECTION_RESET|fonts\.(googleapis|gstatic)/.test(t);
async function pestaña() {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 1000 } });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errores.push("pageerror: " + e.message));
  p.on("console", (m) => { if (m.type() === "error" && !esRecursoExterno(m.text())) errores.push(m.text()); });
  return p;
}

/** Aprobar una cuenta en revisión, desde Usuarios. */
async function activar(p, base, correo, nombre) {
  await p.goto(`${base}/admin/usuarios?q=${encodeURIComponent(correo)}`);
  await p.selectOption(`select[aria-label="Estado de ${nombre}"]`, "active");
  await p.click(`tr:has-text("${correo}") button:has-text("Guardar")`);
  await p.waitForTimeout(1500);
}
/**
 * Cambiar la etapa de una solicitud, desde su ficha del portal. «despachado» es
 * la etapa «en camino». Si el precio aún no lo aprobó el cliente, se registra
 * que lo aprobó por teléfono: sin eso no se despacha.
 */
async function cambiarEstado(p, base, orderId, estado) {
  await p.goto(`${base}/portal/pedidos/${orderId}`);
  const form = p.locator(`form:has(input[name="orderId"][value="${orderId}"])`).first();
  await form.locator('select[name="etapa"]').selectOption(estado === "despachado" ? "en_camino" : estado);
  if (await form.locator('select[name="aprobadoPor"]').count()) {
    await form.locator('select[name="aprobadoPor"]').selectOption("telefono");
  }
  await form.locator('button:has-text("Guardar")').click();
  await p.waitForTimeout(1800);
}

/* ================================================= sin conectar (3100) === */
console.log("\nSin sistema conectado: todo espera en la bandeja");

const a = await pestaña();
await entrarAlPortal(a, BASE, "admin@distrisel.com.ec", "Admin2026!");

await activar(a, BASE, "operaciones@pesqueramanta.com", "Carla Zambrano");
const idCarla = consulta(RUTA_A, "SELECT id FROM users WHERE email = 'operaciones@pesqueramanta.com'")[0].id;
const evCarla = consulta(RUTA_A, "SELECT * FROM integracion_eventos WHERE tipo = 'cliente.enviar' AND referencia = ?", String(idCarla))[0];
const cargaCarla = evCarla ? JSON.parse(evCarla.carga) : {};
ok(evCarla?.estado === "pendiente" && cargaCarla.identificacion === "1391234567001" && cargaCarla.tipoIdentificacion === "RUC",
   "aprobar un cliente lo deja en la bandeja para el sistema de clientes, con su RUC");

const pedido = consulta(RUTA_A, "SELECT id, quoted_total, quantity FROM orders WHERE code = 'SC-2026-0001'")[0];
await cambiarEstado(a, BASE, pedido.id, "despachado");
const facturas = () => consulta(RUTA_A, "SELECT * FROM integracion_eventos WHERE tipo = 'venta.facturar' AND referencia = 'SC-2026-0001'");
const venta = facturas()[0] ? JSON.parse(facturas()[0].carga) : {};
ok(facturas().length === 1 && facturas()[0].estado === "pendiente", "despachar una solicitud con precio la deja para facturar");
ok(venta.subtotal === pedido.quoted_total && venta.lineas?.[0]?.cantidad === pedido.quantity
   && venta.cliente?.razonSocial === "Naviera Guayas S.A." && venta.cliente?.identificacion === "0991234567001",
   "con el importe, el volumen, y a nombre de la empresa vinculada");
await cambiarEstado(a, BASE, pedido.id, "entregado");
ok(facturas().length === 1, "marcarla entregada después no la anota dos veces");

await a.goto(BASE + "/admin/integraciones");
const paginaA = await a.innerText("#contenido");
ok(/Clientes\s*Sin conectar/.test(paginaA) && /Facturación\s*Sin conectar/.test(paginaA),
   "la página de Integraciones dice que no hay nada conectado");
ok((await a.innerText("[data-bandeja]")).includes("2 pendientes")
   && await a.locator('button:has-text("Enviar lo pendiente")').count() === 0,
   "con lo pendiente a la vista y sin botón para enviar a ninguna parte");
const sinSecreto = await a.request.post(BASE + "/api/integraciones/listosoft", { data: { clientes: [] } });
ok(sinSecreto.status() === 404, "sin secreto configurado, la entrada de avisos no existe");
await a.goto(BASE + "/politica-de-datos");
ok(!(await a.innerText("[data-politica]")).includes("Listo Soft"), "y la política no nombra a un proveedor que no se usa");

/* ======================================================== Listo Soft falso */
// Guarda de verdad lo que recibe, para contar al final cuántos registros hay de
// cada cliente y de cada factura: «sin duplicados» se mide en su lado, no en el nuestro.
const ls = {
  clientes: new Map([
    // Ya estaban en Listo Soft antes de conectar la plataforma.
    ["LS-C-100", { identificacion: "0912345678001", razon_social: "Agrícola del Guayas S.A.", correo: "compras@agricola.ec" }],
    ["LS-C-200", { identificacion: "1391234567001", razon_social: "Pesquera Manta (alta antigua)" }],
  ]),
  facturas: [],
  llamadas: [],
  autorizaciones: new Set(),
  idempotencia: [],
};
let siguienteCliente = 1;
let fallarFacturas = 1;     // la primera emisión falla sin emitir nada
const perderRespuesta = new Set(["SC-2026-0002"]); // esta se emite, pero la respuesta no llega
const mock = createServer((req, res) => {
  let cuerpo = "";
  req.on("data", (c) => (cuerpo += c));
  req.on("end", () => {
    const url = new URL(req.url, "http://x");
    ls.llamadas.push(`${req.method} ${url.pathname}${url.search}`);
    ls.autorizaciones.add(req.headers.authorization);
    const responder = (codigo, datos) => { res.writeHead(codigo, { "Content-Type": "application/json" }); res.end(JSON.stringify(datos)); };
    const conId = ([id, c]) => ({ id, ...c });
    if (url.pathname === "/clientes" && req.method === "GET") {
      const filtro = url.searchParams.get("identificacion");
      const lista = [...ls.clientes].filter(([, c]) => !filtro || c.identificacion === filtro).map(conId);
      return responder(200, { clientes: lista });
    }
    if (url.pathname === "/clientes" && req.method === "POST") {
      const id = `LS-C-${siguienteCliente++}`;
      ls.clientes.set(id, JSON.parse(cuerpo));
      return responder(201, { id });
    }
    const m = url.pathname.match(/^\/clientes\/(.+)$/);
    if (m && req.method === "PUT") {
      if (!ls.clientes.has(m[1])) return responder(404, {});
      ls.clientes.set(m[1], JSON.parse(cuerpo));
      return responder(200, { id: m[1] });
    }
    if (url.pathname === "/facturas" && req.method === "GET") {
      const ref = url.searchParams.get("referencia");
      return responder(200, { facturas: ls.facturas.filter((f) => !ref || f.referencia === ref) });
    }
    if (url.pathname === "/facturas" && req.method === "POST") {
      ls.idempotencia.push(req.headers["idempotency-key"]);
      if (fallarFacturas-- > 0) return responder(500, { error: "servicio no disponible" });
      const f = { ...JSON.parse(cuerpo), id: `LS-F-${ls.facturas.length + 1}`, numero: `001-001-00000012${ls.facturas.length + 1}` };
      ls.facturas.push(f);
      if (perderRespuesta.delete(f.referencia)) return responder(504, { error: "tiempo de espera agotado" });
      return responder(201, { id: f.id, numero: f.numero });
    }
    responder(404, {});
  });
});
await new Promise((r) => mock.listen(3999, "127.0.0.1", r));
const registrosDe = (identificacion) => [...ls.clientes.values()].filter((c) => c.identificacion === identificacion);
const facturasDe = (codigo) => ls.facturas.filter((f) => f.referencia === codigo);
const posts = (ruta) => ls.llamadas.filter((l) => l === `POST ${ruta}`).length;

const sembrar = spawnSync(process.execPath, ["--experimental-strip-types", "scripts/seed.ts"], {
  env: { ...process.env, DATABASE_PATH: RUTA_B, NODE_ENV: "development" }, encoding: "utf8",
});
if (sembrar.status !== 0) console.log(sembrar.stderr);
const SECRETO = "secreto-de-prueba";
const servidor = spawn("npx", ["next", "start", "-p", "3102"], {
  env: {
    ...process.env, DATABASE_PATH: RUTA_B, NODE_ENV: "production",
    INTEGRACION_CLIENTES: "listosoft", INTEGRACION_FACTURACION: "listosoft",
    LISTOSOFT_URL: "http://127.0.0.1:3999", LISTOSOFT_TOKEN: "token-de-prueba",
    LISTOSOFT_WEBHOOK_SECRET: SECRETO,
  },
  detached: true, stdio: "ignore",
});
const parar = () => { try { process.kill(-servidor.pid, "SIGTERM"); } catch { /* ya no está */ } mock.close(); };
process.on("exit", parar);
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(BASE_B + "/ingresar")).ok) break; } catch { /* aún no */ }
  await new Promise((r) => setTimeout(r, 500));
}

/* ================================================== conectado (3102) === */
console.log("\nCon Listo Soft conectado");

const b = await pestaña();
await entrarAlPortal(b, BASE_B, "admin@distrisel.com.ec", "Admin2026!");
await b.goto(BASE_B + "/admin/integraciones");
ok(/Clientes\s*Conectada: Listo Soft/.test(await b.innerText("#contenido")), "la página dice que Listo Soft está conectado");

await activar(b, BASE_B, "operaciones@pesqueramanta.com", "Carla Zambrano");
await b.waitForTimeout(800);
const idCarlaB = consulta(RUTA_B, "SELECT id FROM users WHERE email = 'operaciones@pesqueramanta.com'")[0].id;
const evB = consulta(RUTA_B, "SELECT * FROM integracion_eventos WHERE tipo = 'cliente.enviar' AND referencia = ?", String(idCarlaB))[0];
ok([...ls.autorizaciones].includes("Bearer token-de-prueba"), "Listo Soft recibe la credencial configurada");
ok(ls.llamadas.includes("GET /clientes?identificacion=1391234567001"),
   "antes de crear un cliente, lo busca en Listo Soft por su RUC");
ok(registrosDe("1391234567001").length === 1 && ls.clientes.get("LS-C-200")?.razon_social === "Pesquera Manta S.A.",
   "y como ya existía, actualiza ese registro en lugar de crear otro");
ok(evB?.estado === "enviado" && (evB.id_externo ?? "").startsWith("LS-C-200") && /actualizado/.test(evB.id_externo),
   "la bandeja guarda qué registro es y que se actualizó");

// Dos colegas de Naviera Guayas cambian sus datos: son un solo cliente que facturar.
const colega = await pestaña();
for (const correo of ["cliente@navieraguayas.com", "compras@navieraguayas.com", "cliente@navieraguayas.com"]) {
  await colega.context().clearCookies();
  await colega.goto(BASE_B + "/ingresar");
  await colega.fill('input[name="email"]', correo);
  await colega.fill('input[name="password"]', "Cliente2026!");
  await colega.click('button[type="submit"]');
  await colega.waitForURL((u) => !u.pathname.startsWith("/ingresar"), { timeout: 10000 });
  await colega.goto(BASE_B + "/cuenta/perfil");
  await colega.fill('input[name="phone"]', `04 ${Math.floor(1000000 + Math.random() * 8999999)}`);
  await colega.click('button:has-text("Guardar cambios")');
  await colega.waitForTimeout(1500);
}
ok(registrosDe("0991234567001").length === 1,
   `tres envíos de dos cuentas de la misma empresa dejan un solo cliente en Listo Soft (${registrosDe("0991234567001").length})`);
ok(posts("/clientes") === 1, "se creó una vez y las otras dos se actualizó");
const enlace = consulta(RUTA_B, "SELECT id_externo FROM clientes_enlazados WHERE identificacion = '0991234567001'")[0];
ok(enlace?.id_externo === "LS-C-1", "la plataforma recuerda qué registro es, para no tener que buscarlo otra vez");

// Si lo borran en Listo Soft, se vuelve a crear en vez de fallar para siempre.
ls.clientes.delete("LS-C-1");
await colega.goto(BASE_B + "/cuenta/perfil");
await colega.fill('input[name="phone"]', "04 2999999");
await colega.click('button:has-text("Guardar cambios")');
await colega.waitForTimeout(1500);
ok(registrosDe("0991234567001").length === 1 && consulta(RUTA_B, "SELECT id_externo FROM clientes_enlazados WHERE identificacion = '0991234567001'")[0]?.id_externo !== "LS-C-1",
   "si lo borraron allí, lo vuelve a crear una vez y recuerda el registro nuevo");
await colega.context().close();

const pedidoB = consulta(RUTA_B, "SELECT id FROM orders WHERE code = 'SC-2026-0001'")[0];
await cambiarEstado(b, BASE_B, pedidoB.id, "despachado");
const factB = (codigo = "SC-2026-0001") => consulta(RUTA_B, "SELECT * FROM integracion_eventos WHERE tipo = 'venta.facturar' AND referencia = ?", codigo)[0];
ok(factB()?.estado === "error" && /500/.test(factB().ultimo_error ?? "") && factB().intentos === 1,
   "si Listo Soft falla, la factura queda con el error y no se pierde");
const ahoraEnLaBase = () => consulta(RUTA_B, "SELECT datetime('now') AS t")[0].t;
ok((factB().siguiente_intento ?? "") > ahoraEnLaBase(),
   "y no se reintenta en la pasada siguiente: espera unos minutos, más cada vez que falla");
ok(ls.idempotencia.includes("factura-SC-2026-0001"), "cada emisión lleva el código de la solicitud como clave de idempotencia");

await b.goto(BASE_B + "/admin/integraciones");
await b.click('button:has-text("Enviar lo pendiente ahora")');
await b.waitForTimeout(1500);
ok(factB()?.estado === "enviado" && (factB().id_externo ?? "").includes("001-001-"),
   "al reintentar se factura, y queda el número de factura");
await cambiarEstado(b, BASE_B, pedidoB.id, "entregado");
await b.goto(BASE_B + "/admin/integraciones");
await b.click('button:has-text("Enviar lo pendiente ahora")');
await b.waitForTimeout(1000);
ok(facturasDe("SC-2026-0001").length === 1,
   "y una sola vez, aunque después se marque entregada y se vuelva a enviar lo pendiente");

// La peor: Listo Soft emite la factura pero la respuesta no llega.
const pedido2 = consulta(RUTA_B, "SELECT id FROM orders WHERE code = 'SC-2026-0002'")[0];
await cambiarEstado(b, BASE_B, pedido2.id, "despachado");
ok(factB("SC-2026-0002")?.estado === "error" && facturasDe("SC-2026-0002").length === 1,
   "si la factura se emite pero la respuesta se pierde, la plataforma la cree fallida");
const postsAntes = posts("/facturas");
await b.goto(BASE_B + "/admin/integraciones");
await b.click('button:has-text("Enviar lo pendiente ahora")');
await b.waitForTimeout(1500);
ok(ls.llamadas.includes("GET /facturas?referencia=SC-2026-0002") && posts("/facturas") === postsAntes,
   "al reintentar pregunta primero si ya existe, y no la emite otra vez");
ok(facturasDe("SC-2026-0002").length === 1 && factB("SC-2026-0002")?.estado === "enviado"
   && (factB("SC-2026-0002").id_externo ?? "").includes(facturasDe("SC-2026-0002")[0].numero),
   "queda una sola factura, y la bandeja la da por enviada con su número");

// Listo Soft cae y vuelve: lo que se rindió durante la caída recibe otro intento
// en cuanto algo vuelve a salir bien, sin esperar a que nadie pulse el botón.
{
  const escribir = new Database(RUTA_B);
  escribir.prepare("UPDATE integracion_eventos SET estado = 'error', intentos = 5, ultimo_error = 'caído' WHERE id = ?").run(evB.id);
  escribir.prepare(
    `INSERT INTO servicios_estado (servicio, fallos_seguidos, ultimo_fallo) VALUES ('listosoft', 4, datetime('now'))
     ON CONFLICT(servicio) DO UPDATE SET fallos_seguidos = 4, ultimo_fallo = datetime('now')`,
  ).run();
  escribir.close();
}
const rendido = () => consulta(RUTA_B, "SELECT * FROM integracion_eventos WHERE id = ?", evB.id)[0];
ok(rendido().estado === "error" && rendido().intentos === 5, "un envío que agotó sus intentos durante una caída se queda quieto…");
const vuelve = await pestaña();
await vuelve.goto(BASE_B + "/ingresar");
await vuelve.fill('input[name="email"]', "cliente@navieraguayas.com");
await vuelve.fill('input[name="password"]', "Cliente2026!");
await vuelve.click('button[type="submit"]');
await vuelve.waitForURL((u) => !u.pathname.startsWith("/ingresar"), { timeout: 10000 });
await vuelve.goto(BASE_B + "/cuenta/perfil");
await vuelve.fill('input[name="phone"]', "04 2777777");
await vuelve.click('button:has-text("Guardar cambios")');
await vuelve.waitForTimeout(2000);
await vuelve.context().close();
ok(rendido().estado === "enviado" && rendido().intentos === 5,
   "…hasta que Listo Soft vuelve a contestar: entonces se reintenta una vez, solo, y sale");
ok(consulta(RUTA_B, "SELECT fallos_seguidos FROM servicios_estado WHERE servicio = 'listosoft'")[0]?.fallos_seguidos === 0,
   "y el estado del sistema lo ve: Listo Soft vuelve a contestar");

/* ============================================== avisos que llegan === */
console.log("\nClientes que llegan de Listo Soft");

const aviso = JSON.stringify({ clientes: [{ identificacion: "0991234567001", razon_social: "Naviera Guayas S.A.", correo: "pagos@navieraguayas.com" }] });
const ahora = () => String(Math.floor(Date.now() / 1000));
const firmar = (marca, cuerpo) => createHmac("sha256", SECRETO).update(`${marca}.${cuerpo}`).digest("hex");
const enviarAviso = (cuerpo, marca, firma) =>
  b.request.post(BASE_B + "/api/integraciones/listosoft", {
    data: cuerpo,
    headers: { "content-type": "application/json", "x-marca-tiempo": marca, "x-firma": firma },
  });
const guardados = () => consulta(RUTA_B, "SELECT COUNT(*) AS n FROM clientes_externos")[0].n;

const mala = await enviarAviso(aviso, ahora(), "0".repeat(64));
ok(mala.status() === 401, "un aviso con la firma mal se rechaza");
ok(guardados() === 0, "sin guardar nada");
// Firmado como antes, sin la hora dentro: ya no vale.
const sinHora = await enviarAviso(aviso, ahora(), createHmac("sha256", SECRETO).update(aviso).digest("hex"));
ok(sinHora.status() === 401, "una firma que no incluye la hora no vale");
const viejo = String(Math.floor(Date.now() / 1000) - 600);
const caducado = await enviarAviso(aviso, viejo, firmar(viejo, aviso));
ok(caducado.status() === 401 && guardados() === 0,
   "un aviso bien firmado pero de hace diez minutos se rechaza: uno capturado no sirve para siempre");
const marcaBuena = ahora();
const buena = await enviarAviso(aviso, marcaBuena, firmar(marcaBuena, aviso));
ok(buena.status() === 200 && consulta(RUTA_B, "SELECT COUNT(*) AS n FROM clientes_externos WHERE identificacion = '0991234567001'")[0].n === 1,
   "con la firma buena y la hora al día, el cliente se guarda");
const repetido = await enviarAviso(aviso, marcaBuena, firmar(marcaBuena, aviso));
ok(repetido.status() === 409, "el mismo aviso enviado otra vez se rechaza, aunque siga dentro de los cinco minutos");
const maria = consulta(RUTA_B, "SELECT email FROM users WHERE email = 'cliente@navieraguayas.com'")[0];
ok(maria?.email === "cliente@navieraguayas.com", "sin tocar ninguna cuenta de la plataforma");
await b.goto(BASE_B + "/admin/integraciones");
ok((await b.innerText('[data-cliente-externo="0991234567001"]')).includes("Naviera Guayas S.A."),
   "y administración lo ve, con la empresa de la plataforma que tiene su RUC");

await b.click('button:has-text("Traer la lista ahora")');
await b.waitForTimeout(1200);
ok(consulta(RUTA_B, "SELECT COUNT(*) AS n FROM clientes_externos WHERE identificacion = '0912345678001'")[0].n === 1,
   "«Traer la lista» pide los clientes a Listo Soft y los guarda");

await b.goto(BASE_B + "/politica-de-datos");
ok((await b.innerText("[data-politica]")).includes("Listo Soft"), "con Listo Soft conectado, la política lo nombra como encargado");

await navegador.close();
parar();
rmSync(carpeta, { recursive: true, force: true });

console.log(`\n${n - fallos.length}/${n} comprobaciones correctas`);
if (errores.length) {
  console.log("\nErrores de consola:");
  for (const e of [...new Set(errores)]) console.log("  ·", e);
}
if (fallos.length) { console.log("\nFallan:", fallos.join(" | ")); process.exit(1); }
if (errores.length) process.exit(2);
