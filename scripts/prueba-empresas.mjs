/**
 * Cuentas de una misma empresa: ven las solicitudes de las demás, se les avisa
 * antes de pedir dos veces lo mismo, y solo administración decide quién entra
 * en una empresa. De punta a punta contra el servidor real y la base.
 *
 *   npm run db:reset && PORT=3100 npm start
 *   node scripts/prueba-empresas.mjs
 */
import { chromium } from "playwright";
import Database from "better-sqlite3";
import { cargarEntorno, entrarAlPortal } from "./ayuda-sesion.mjs";

cargarEntorno();

const BASE = process.env.BASE || "http://localhost:3100";
const RUTA_BASE = process.env.DB || "data/distrisel.db";
const db = new Database(RUTA_BASE, { readonly: true });

const fallos = [];
const errores = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };

const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const esRecursoExterno = (t) =>
  /ERR_CERT_AUTHORITY_INVALID|ERR_CONNECTION_RESET|fonts\.(googleapis|gstatic)/.test(t);

/** Una pestaña en un navegador aparte: cada persona con su sesión. */
async function pestaña() {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 1000 } });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errores.push("pageerror: " + e.message));
  p.on("console", (m) => {
    if (m.type() === "error" && !esRecursoExterno(m.text())) errores.push(m.text());
  });
  return p;
}

/** Los clientes no tienen segundo factor obligatorio: entran con el formulario. */
async function entrarCliente(p, correo, clave = "Cliente2026!") {
  await p.goto(BASE + "/ingresar");
  await p.fill('input[name="email"]', correo);
  await p.fill('input[name="password"]', clave);
  await p.click('button[type="submit"]');
  await p.waitForURL((u) => !u.pathname.startsWith("/ingresar"), { timeout: 10000 });
  await p.waitForTimeout(300);
}

const fila = (sql, ...params) => db.prepare(sql).get(...params);
const usuario = (correo) => fila("SELECT * FROM users WHERE email = ?", correo);
const empresaDe = (correo) =>
  fila("SELECT e.* FROM empresas e JOIN users u ON u.empresa_id = e.id WHERE u.email = ?", correo);
const codigosEnPantalla = (p) =>
  p.$$eval("tr[data-codigo]", (filas) => filas.map((f) => f.dataset.codigo));
const codigosDeEmpresa = (empresaId) =>
  db.prepare(
    `SELECT o.code FROM orders o JOIN users u ON u.id = o.user_id WHERE u.empresa_id = ?`,
  ).all(empresaId).map((r) => r.code);
const cuantasSolicitudes = () => fila("SELECT COUNT(*) AS n FROM orders").n;

/* ======================================================= lo que se comparte */
console.log("\nSolicitudes compartidas dentro de la empresa");

const naviera = empresaDe("cliente@navieraguayas.com");
ok(Boolean(naviera) && naviera.id === usuario("compras@navieraguayas.com").empresa_id,
   "María y Pedro están vinculados a la misma empresa");

const pedro = await pestaña();
await entrarCliente(pedro, "compras@navieraguayas.com");
await pedro.goto(BASE + "/cuenta/pedidos");
const textoPedro = await pedro.innerText("#contenido");
ok(textoPedro.includes("Solicitudes de Naviera Guayas S.A."), "Pedro ve las solicitudes de su empresa");
ok(/Compartidas con\s+María Salazar/.test(textoPedro), "y con quién las comparte");

const enPantalla = await codigosEnPantalla(pedro);
const deLaEmpresa = codigosDeEmpresa(naviera.id);
ok(enPantalla.length === deLaEmpresa.length && deLaEmpresa.every((c) => enPantalla.includes(c)),
   `todas las de la empresa, y solo esas (${enPantalla.length} en pantalla, ${deLaEmpresa.length} en la base)`);
ok(enPantalla.includes("SC-2026-0001"), "incluida la que pidió María");
ok(!enPantalla.includes("SC-2026-0002"), "pero ninguna de otra empresa");

const filaMaria = pedro.locator('tr[data-codigo="SC-2026-0001"]');
ok((await filaMaria.innerText()).includes("María Salazar"), "cada una dice quién la pidió");
ok((await pedro.locator('tr[data-codigo="SC-2026-0005"]').innerText()).includes("Usted"),
   "y las propias, que son suyas");
ok(await filaMaria.locator('button:has-text("Cancelar")').count() === 0,
   "la de una colega no se puede cancelar");
ok(await pedro.locator('tr[data-codigo="SC-2026-0005"] button:has-text("Cancelar")').count() === 1,
   "la propia, sí");

await pedro.click('a:has-text("Solo las mías")');
await pedro.waitForURL("**/cuenta/pedidos?de=mias");
const soloSuyas = await codigosEnPantalla(pedro);
const deVerdadSuyas = db.prepare("SELECT code FROM orders WHERE user_id = ?")
  .all(usuario("compras@navieraguayas.com").id).map((r) => r.code);
ok(soloSuyas.length === deVerdadSuyas.length && soloSuyas.every((c) => deVerdadSuyas.includes(c)),
   `«Solo las mías» deja las suyas (${soloSuyas.join(", ")})`);

// Que no se pueda cancelar la de María no es solo un botón escondido: el
// servidor tampoco lo acepta si se le manda su número. Se cambia en la
// petición, camino del servidor, que es lo que haría quien lo intentara:
// tocar el formulario no sirve, porque la página lo vuelve a pintar.
await pedro.goto(BASE + "/cuenta/pedidos");
const idMaria = fila("SELECT id, status FROM orders WHERE code = 'SC-2026-0001'");
const propia = fila("SELECT id, status FROM orders WHERE code = 'SC-2026-0005'");
let cambiada = false;
await pedro.route(BASE + "/cuenta/pedidos", async (ruta) => {
  const cuerpo = ruta.request().postData();
  if (ruta.request().method() !== "POST" || !cuerpo) return ruta.continue();
  const nuevo = cuerpo.replace(
    new RegExp(`(orderId"\r\n\r\n)${propia.id}(\r\n)`),
    `$1${idMaria.id}$2`,
  );
  cambiada = nuevo !== cuerpo;
  await ruta.continue({ postData: nuevo });
});
await pedro.click('tr[data-codigo="SC-2026-0005"] button:has-text("Cancelar")');
await pedro.waitForTimeout(1200);
await pedro.unroute(BASE + "/cuenta/pedidos");
ok(cambiada, "(la petición llevaba el número de la de María)");
ok(fila("SELECT status FROM orders WHERE id = ?", idMaria.id).status === idMaria.status,
   "ni mandando el número de la de María se cancela");
ok(fila("SELECT status FROM orders WHERE id = ?", propia.id).status === propia.status,
   "(ni la propia, que no era la que se pidió)");

await pedro.goto(BASE + "/cuenta");
const panel = await pedro.innerText("#contenido");
ok(panel.includes("Panel de Naviera Guayas S.A."), "el resumen lleva el nombre de la empresa");
const activas = fila(
  `SELECT COUNT(*) AS n FROM orders o JOIN users u ON u.id = o.user_id
    WHERE u.empresa_id = ? AND o.status IN ('pendiente','cotizado','confirmado','despachado')`,
  naviera.id,
).n;
ok(new RegExp(`Solicitudes activas de la empresa\\s*${activas}\\b`, "i").test(panel),
   `y cuenta las activas de toda la empresa (${activas})`);

/* ============================================================ el aviso === */
console.log("\nAntes de pedir dos veces lo mismo");

const maria = await pestaña();
await entrarCliente(maria, "cliente@navieraguayas.com");
await maria.goto(BASE + "/cuenta/pedidos/nuevo");
const enCurso = await maria.locator("[data-en-curso]").innerText().catch(() => "");
ok(enCurso.includes("SC-2026-0005") && enCurso.includes("Pedro Álava"),
   "la pantalla de nueva solicitud enseña lo que ya está en curso en la empresa");

const enSeisDias = new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10);
const idDiesel = fila("SELECT id FROM products WHERE slug = 'diesel-2-industrial'").id;
const idMdo = fila("SELECT id FROM products WHERE slug = 'diesel-2-nacional'").id;

async function pedir(p, { producto, cantidad, fecha }) {
  await p.selectOption('select[name="productId"]', String(producto));
  await p.fill('input[name="quantity"]', String(cantidad));
  await p.fill('input[name="deliveryAddress"]', "Muelle 3, Puerto Marítimo de Guayaquil");
  await p.fill('input[name="deliveryDate"]', fecha);
  await p.click('button:has-text("Enviar solicitud")');
  await p.waitForTimeout(1200);
}

const antes = cuantasSolicitudes();
await pedir(maria, { producto: idDiesel, cantidad: 3000, fecha: enSeisDias });
const aviso = await maria.locator("[data-parecidas]").innerText().catch(() => "");
ok(aviso.includes("SC-2026-0005") && aviso.includes("pedida por Pedro Álava"),
   "Diesel 2 para esos días: le avisa de la que pidió Pedro");
ok(cuantasSolicitudes() === antes, "y no la registra hasta que confirme");
ok(await maria.inputValue('input[name="quantity"]') === "3000"
   && await maria.inputValue('input[name="deliveryDate"]') === enSeisDias,
   "sin perder lo que había escrito");

// La confirmación vale para lo que se vio. Si cambia el producto antes de
// pulsar, el servidor vuelve a mirar en vez de dar por buena la otra.
await maria.selectOption('select[name="productId"]', String(idMdo));
await maria.click('button:has-text("Enviar de todos modos")');
await maria.waitForTimeout(1200);
const aviso2 = await maria.locator("[data-parecidas]").innerText().catch(() => "");
ok(cuantasSolicitudes() === antes && aviso2.includes("SC-2026-0001"),
   "confirmar Diesel 2 y enviar Diesel 2 Nacional no cuela: avisa de la que ya existe");

await maria.selectOption('select[name="productId"]', String(idDiesel));
await maria.click('button:has-text("Enviar solicitud")');
await maria.waitForTimeout(1200);
await maria.click('button:has-text("Enviar de todos modos")');
await maria.waitForTimeout(1200);
ok(cuantasSolicitudes() === antes + 1, "si confirma, se envía");
ok((await maria.innerText("#contenido")).includes("registrada"), "y se lo dice");
const anotada = fila(
  "SELECT detail FROM audit_log WHERE action = 'order.created' ORDER BY id DESC LIMIT 1",
);
ok(/pese a otra en curso/.test(anotada?.detail ?? ""),
   "la bitácora dice que se envió sabiendo que había otra");

// Lo que no se parece pasa sin preguntar: otra fecha de entrega, lejos.
const enUnMes = new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10);
await maria.goto(BASE + "/cuenta/pedidos/nuevo");
await pedir(maria, { producto: idDiesel, cantidad: 3000, fecha: enUnMes });
ok(cuantasSolicitudes() === antes + 2 && (await maria.locator("[data-parecidas]").count()) === 0,
   "con una entrega lejos de las demás no pregunta nada");

/* ================================================ fuera de la empresa === */
console.log("\nFuera de la empresa");

const jorge = await pestaña();
await entrarCliente(jorge, "compras@cementoslitoral.com");
await jorge.goto(BASE + "/cuenta/pedidos");
const deJorge = await codigosEnPantalla(jorge);
ok(!deJorge.some((c) => deLaEmpresa.includes(c)), "otra empresa no ve ninguna de Naviera Guayas");
ok((await jorge.innerText("#contenido")).includes("única persona de su empresa"),
   "y quien está solo en su empresa lo sabe");

const carla = await pestaña();
await entrarCliente(carla, "operaciones@pesqueramanta.com");
await carla.goto(BASE + "/cuenta/pedidos");
const deCarla = await codigosEnPantalla(carla);
const suyasCarla = db.prepare("SELECT code FROM orders WHERE user_id = ?")
  .all(usuario("operaciones@pesqueramanta.com").id).map((r) => r.code);
ok((await carla.innerText("#contenido")).includes("Mis solicitudes")
   && deCarla.length === suyasCarla.length,
   "una cuenta sin empresa ve solo las suyas, como antes");

/* ================================================ la decide administración */
console.log("\nUnirse por el RUC, con aprobación");

const pedidoDe = (correo) =>
  fila(
    `SELECT p.*, e.nombre AS empresa FROM pedidos_empresa p
       JOIN empresas e ON e.id = p.empresa_id JOIN users u ON u.id = p.user_id
      WHERE u.email = ? ORDER BY p.id DESC LIMIT 1`,
    correo,
  );

async function registrar(p, { nombre, correo, ruc }) {
  await p.goto(BASE + "/registro");
  await p.fill('input[name="name"]', nombre);
  await p.fill('input[name="company"]', "Naviera Guayas S.A.");
  await p.fill('input[name="ruc"]', ruc);
  await p.fill('input[name="email"]', correo);
  await p.fill('input[name="phone"]', "0990000000");
  await p.selectOption('select[name="sector"]', { index: 1 });
  await p.fill('input[name="password"]', "OtraClave2026!");
  await p.fill('input[name="confirm"]', "OtraClave2026!");
  await p.check('input[name="aceptaPolitica"]');
  await p.click('button[type="submit"]');
  await p.waitForURL("**/cuenta**", { timeout: 10000 });
}

// Alguien se registra con el RUC de Naviera Guayas. Queda pedido unirse, pero
// pedirlo no abre nada: el RUC lo escribe quien se registra.
const intruso = await pestaña();
await registrar(intruso, {
  nombre: "Persona Ajena", correo: "ajena@correo-cualquiera.ec", ruc: "0991234567001",
});
ok(pedidoDe("ajena@correo-cualquiera.ec")?.estado === "pendiente"
   && pedidoDe("ajena@correo-cualquiera.ec")?.empresa === "Naviera Guayas S.A.",
   "registrarse con el RUC de una empresa deja pedido unirse a ella");
ok(usuario("ajena@correo-cualquiera.ec").empresa_id === null, "pero no la vincula");
await intruso.goto(BASE + "/cuenta/pedidos");
ok((await codigosEnPantalla(intruso)).length === 0, "ni deja ver una sola de sus solicitudes");
ok(await intruso.locator('[data-pedido-estado="pendiente"]').count() === 1,
   "y le dice que lo tiene que aprobar Distrisel");

// Otra persona, esta sí de la empresa.
const colega = await pestaña();
await registrar(colega, {
  nombre: "Nuevo Colega", correo: "colega@navieraguayas.com", ruc: "0991234567001",
});
ok(pedidoDe("colega@navieraguayas.com")?.estado === "pendiente",
   "cada cuenta con ese RUC deja su propio pedido");

// Quienes ya están en la empresa ven quién espera, que es quien mejor sabe si
// esa persona trabaja ahí.
await maria.goto(BASE + "/cuenta/pedidos");
const esperan = await maria.locator("[data-esperando]").innerText().catch(() => "");
ok(esperan.includes("Persona Ajena") && esperan.includes("Nuevo Colega"),
   "las personas de la empresa ven quién pidió unirse");

const admin = await pestaña();
await entrarAlPortal(admin, BASE, "admin@distrisel.com.ec", "Admin2026!");
await admin.goto(BASE + "/admin/empresas");
await admin.waitForTimeout(400);
ok(await admin.locator('tr[data-pedido="ajena@correo-cualquiera.ec"]').count() === 1
   && await admin.locator('tr[data-pedido="colega@navieraguayas.com"]').count() === 1,
   "administración los ve en «Pedidos para unirse»");
ok(await admin.locator('tr[data-cuenta="ajena@correo-cualquiera.ec"]').count() === 0,
   "y no repetidos entre las cuentas sin empresa");

await admin.locator('tr[data-pedido="ajena@correo-cualquiera.ec"] button:has-text("Rechazar")').click();
await admin.waitForTimeout(1000);
ok(pedidoDe("ajena@correo-cualquiera.ec").estado === "rechazado"
   && usuario("ajena@correo-cualquiera.ec").empresa_id === null,
   "rechazar lo deja fuera");
await intruso.goto(BASE + "/cuenta/pedidos");
ok((await codigosEnPantalla(intruso)).length === 0
   && await intruso.locator('[data-pedido-estado="rechazado"]').count() === 1,
   "sigue sin ver nada, y se le dice");
ok(await intruso.locator("[data-puede-pedir]").count() === 0,
   "sin poder volver a pedirlo hasta que alguien se canse de rechazar");

await admin.locator('tr[data-pedido="colega@navieraguayas.com"] button:has-text("Aprobar")').click();
await admin.waitForTimeout(1000);
ok(usuario("colega@navieraguayas.com").empresa_id === naviera.id
   && pedidoDe("colega@navieraguayas.com").estado === "aprobado",
   "aprobar lo vincula");
const aprobado = fila(
  "SELECT * FROM audit_log WHERE action = 'empresa.pedido_aprobado' ORDER BY id DESC LIMIT 1",
);
ok(aprobado?.actor_id === usuario("admin@distrisel.com.ec").id && /colega@/.test(aprobado.detail),
   "y la bitácora dice quién lo aprobó");
await colega.goto(BASE + "/cuenta/pedidos");
ok((await codigosEnPantalla(colega)).includes("SC-2026-0005"),
   "desde ese momento ve las solicitudes de la empresa");

await admin.goto(BASE + "/admin/empresas");
await admin.locator('[data-empresa="Naviera Guayas S.A."] button[aria-label="Desvincular a Nuevo Colega"]').click();
await admin.waitForTimeout(1000);
ok(usuario("colega@navieraguayas.com").empresa_id === null, "desvincular lo saca");
await colega.goto(BASE + "/cuenta/pedidos");
ok(!(await codigosEnPantalla(colega)).includes("SC-2026-0005"),
   "y deja de ver las de la empresa en el acto");

// Una cuenta que se registró antes de que su empresa existiera en la plataforma.
await admin.goto(BASE + "/admin/empresas");
const filaCarla = admin.locator('tr[data-cuenta="operaciones@pesqueramanta.com"]');
ok(/Nueva: Pesquera Manta/.test(
   await filaCarla.locator("select").evaluate((s) => s.selectedOptions[0]?.textContent ?? "")),
   "para una empresa que aún no existe propone crearla");
await admin.fill("#empresa-nombre", "Pesquera Manta S.A.");
await admin.fill("#empresa-ruc", "1391234567-001");
await admin.click('button:has-text("Crear empresa")');
await admin.waitForTimeout(1000);
const pesquera = fila("SELECT * FROM empresas WHERE nombre = 'Pesquera Manta S.A.'");
ok(pesquera?.ruc === "1391234567001", "crear la empresa a mano guarda el RUC solo en dígitos");
ok(usuario("operaciones@pesqueramanta.com").empresa_id === null,
   "y no mete a nadie en ella por tener el mismo RUC");

await carla.goto(BASE + "/cuenta/pedidos");
const puede = await carla.locator("[data-puede-pedir]").innerText().catch(() => "");
ok(puede.includes("Pedir unirme a Pesquera Manta S.A."),
   "la cuenta con ese RUC puede pedir unirse, con un botón");
await carla.click('[data-puede-pedir] button');
await carla.waitForTimeout(1000);
ok(pedidoDe("operaciones@pesqueramanta.com")?.estado === "pendiente"
   && usuario("operaciones@pesqueramanta.com").empresa_id === null,
   "pedirlo deja el pedido pendiente, sin vincular");
await carla.goto(BASE + "/cuenta/pedidos");
ok(await carla.locator('[data-pedido-estado="pendiente"]').count() === 1
   && await carla.locator("[data-puede-pedir]").count() === 0,
   "y el botón deja paso al aviso de que está pendiente");

await admin.goto(BASE + "/admin/empresas");
await admin.locator('tr[data-pedido="operaciones@pesqueramanta.com"] button:has-text("Aprobar")').click();
await admin.waitForTimeout(1000);
ok(usuario("operaciones@pesqueramanta.com").empresa_id === pesquera.id,
   "y al aprobarlo queda en su empresa");

// El personal ve con quién comparte cada cliente.
await admin.goto(BASE + `/portal/clientes/${usuario("cliente@navieraguayas.com").id}`);
const ficha = await admin.innerText("#contenido");
ok(/Empresa vinculada\s*Naviera Guayas S\.A\./.test(ficha)
   && /Comparte solicitudes con\s*Pedro Álava/.test(ficha),
   "la ficha del cliente dice su empresa y con quién comparte");

// Quien deja de ser cliente deja la empresa: el personal ya lo ve todo, y si
// volviera a ser cliente no debe recuperar el acceso sin que nadie lo decida.
await admin.goto(BASE + "/admin/usuarios?q=compras@navieraguayas.com");
await admin.selectOption('select[aria-label="Rol de Pedro Álava"]', "employee");
await admin.click('tr:has-text("compras@navieraguayas.com") button:has-text("Guardar")');
await admin.waitForTimeout(1000);
ok(usuario("compras@navieraguayas.com").role === "employee"
   && usuario("compras@navieraguayas.com").empresa_id === null,
   "pasar una cuenta a personal la saca de su empresa");

await navegador.close();
db.close();

console.log(`\n${n - fallos.length}/${n} comprobaciones correctas`);
if (errores.length) {
  console.log("\nErrores de consola:");
  for (const e of [...new Set(errores)]) console.log("  ·", e);
}
if (fallos.length) { console.log("\nFallan:", fallos.join(" | ")); process.exit(1); }
if (errores.length) process.exit(2);
