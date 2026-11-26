/** Comprueba la analítica de punta a punta contra el servidor real. */
import { chromium } from "playwright";
import Database from "better-sqlite3";
import { cargarEntorno, entrarAlPortal } from "./ayuda-sesion.mjs";

cargarEntorno();

const BASE = "http://localhost:3100";
const db = new Database("/home/user/Website-test/data/distrisel.db", { readonly: true });

const fallos = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };

const cuenta = () =>
  db.prepare("SELECT COUNT(*) AS n FROM page_views WHERE visit_id NOT LIKE 'sem-%'").get().n;

const antes = cuenta();
// El id más alto antes de empezar: así cada ejecución mide solo sus propias
// filas y no las que dejó la anterior en la misma base.
const marca =
  db.prepare("SELECT COALESCE(MAX(id), 0) AS id FROM page_views").get().id;
const nuevas = (sql = "") =>
  db.prepare(`SELECT * FROM page_views WHERE id > ? ${sql}`).all(marca);

const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const ctx = await navegador.newContext({ viewport: { width: 1280, height: 900 } });
const p = await ctx.newPage();
const errores = [];
p.on("pageerror", (e) => errores.push(String(e.message)));
// Un recurso externo —las tipografías— que no carga porque este entorno
// intercepta el TLS no es un fallo de la página. Se ignora ese caso concreto;
// cualquier otro error de consola sigue contando.
const esRecursoExterno = (t) =>
  /ERR_CERT_AUTHORITY_INVALID|ERR_CONNECTION_RESET|fonts\.(googleapis|gstatic)/.test(t);
p.on("console", (m) => { if (m.type() === "error" && !esRecursoExterno(m.text())) errores.push(m.text()); });

/* ------------------------------------------------------------ recolección */
console.log("\nRecolección");

// Una visita que llega desde un buscador y recorre tres páginas.
await p.goto(BASE + "/", { referer: "https://www.google.com/search?q=diesel+guayaquil" });
await p.waitForTimeout(900);
await p.click('a[href="/productos"]');
await p.waitForLoadState("networkidle");
await p.waitForTimeout(900);
await p.click('a[href="/productos/diesel-2-industrial"]');
await p.waitForLoadState("networkidle");
await p.waitForTimeout(1200);
await p.goto(BASE + "/contacto");
await p.waitForTimeout(600);

const despues = cuenta();
ok(despues - antes >= 4, `se registran las páginas visitadas (${despues - antes} nuevas)`);

const fila = nuevas("ORDER BY id")[0];
ok(fila.path === "/", "guarda la ruta de entrada");
ok(fila.source === "busqueda", `clasifica la procedencia como buscador (${fila.source})`);
ok(fila.referrer_host === "google.com", `guarda solo el dominio (${fila.referrer_host})`);
ok(fila.device === "escritorio", `deduce el dispositivo (${fila.device})`);

// Las cuatro páginas las vio la misma pestaña, así que comparten visita.
const visitas = new Set(nuevas().map((f) => f.visit_id)).size;
ok(visitas === 1, `agrupa las páginas de una pestaña en una sola visita (${visitas})`);

const conDuracion = nuevas("AND duration_ms > 0").length;
ok(conDuracion >= 2, `mide el tiempo de lectura (${conDuracion} páginas con duración)`);

// Las páginas privadas no se miden.
const marcaPrivada = cuenta();
await p.request.post(BASE + "/api/analitica", {
  data: { tipo: "vista", viewId: "x".repeat(20), visitId: "y".repeat(20), path: "/admin/usuarios" },
});
ok(cuenta() === marcaPrivada, "no mide las páginas privadas del portal ni de administración");

// Peticiones mal formadas se rechazan.
const mala = await p.request.post(BASE + "/api/analitica", { data: { tipo: "vista", path: 5 } });
ok(mala.status() === 400, `rechaza una petición inválida (${mala.status()})`);

/* ------------------------------------------------------------ móvil y red */
console.log("\nClasificación");
const movil = await navegador.newContext({
  viewport: { width: 390, height: 780 },
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
});
const pm = await movil.newPage();
await pm.goto(BASE + "/servicios", { referer: "https://www.facebook.com/" });
await pm.waitForTimeout(900);
const desdeMovil = nuevas("AND path = '/servicios' ORDER BY id DESC")[0];
ok(desdeMovil?.device === "movil", `reconoce un teléfono (${desdeMovil?.device})`);
ok(desdeMovil?.source === "redes", `reconoce una red social (${desdeMovil?.source})`);
ok(
  desdeMovil && desdeMovil.visit_id !== fila.visit_id,
  "otro navegador cuenta como otra visita",
);
await movil.close();

/* ------------------------------------------------------------ panel admin */
console.log("\nPanel de analítica");
await entrarAlPortal(p, BASE, "admin@distrisel.com.ec", "Admin2026!");
await p.waitForURL("**/admin", { timeout: 15000 });

await p.click('a[href="/admin/analitica"]');
await p.waitForURL("**/admin/analitica");
await p.waitForTimeout(400);
const texto = await p.innerText("#contenido");
ok(/Visitas/.test(texto), "el panel carga");
ok(/Tiempo medio por visita/.test(texto), "muestra el tiempo medio de visita");
ok(/Buscadores/.test(texto), "muestra de dónde llegan las visitas");
ok(/google\.com/.test(texto), "lista los sitios que nos enlazan");
ok(/Escritorio/.test(texto) && /Móvil/.test(texto), "reparte por dispositivo");
ok(/\/productos\/diesel-2/.test(texto), "lista las páginas más vistas");
ok(!/—\s*—/.test(texto), "las baldosas traen números, no huecos");

// El gráfico responde al cursor.
const caja = await p.locator("svg[aria-label*='Visitas diarias']").boundingBox();
await p.mouse.move(caja.x + caja.width * 0.45, caja.y + caja.height / 2);
await p.waitForTimeout(250);
const emergente = await p.locator("main .absolute").first().innerText().catch(() => "");
ok(/visitas/.test(emergente), `el gráfico muestra el detalle al pasar el cursor (${emergente.replace(/\n/g, " ")})`);

// Rangos de tiempo.
for (const dias of [7, 90]) {
  await p.click(`a[href="/admin/analitica?dias=${dias}"]`);
  await p.waitForURL(`**dias=${dias}`);
  await p.waitForTimeout(350);
  const t = await p.innerText("#contenido");
  ok(t.includes(`últimos ${dias} días`), `el rango de ${dias} días carga`);
}

// Corte de acceso.
await ctx.clearCookies();
await entrarAlPortal(p, BASE, "soporte@distrisel.com.ec", "Soporte2026!");
await p.waitForTimeout(800);
await p.goto(BASE + "/admin/analitica");
await p.waitForTimeout(400);
ok(!p.url().includes("/admin/analitica"), `un empleado no ve la analítica (${p.url()})`);

// Móvil: sin desbordamiento.
await ctx.clearCookies();
await entrarAlPortal(p, BASE, "admin@distrisel.com.ec", "Admin2026!");
await p.waitForTimeout(800);
await p.setViewportSize({ width: 390, height: 780 });
await p.goto(BASE + "/admin/analitica");
await p.waitForTimeout(500);
const desborde = await p.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
);
ok(desborde <= 1, `sin desbordamiento horizontal en móvil (${desborde}px)`);

// Capturas para revisar a ojo, solo si se pide una carpeta: CAPTURAS=/ruta node …
const CAPTURAS = process.env.CAPTURAS;
await p.setViewportSize({ width: 1280, height: 1400 });
await p.goto(BASE + "/admin/analitica");
await p.waitForTimeout(500);
if (CAPTURAS) await p.screenshot({ path: `${CAPTURAS}/analitica-claro.png`, fullPage: false });
await p.emulateMedia({ colorScheme: "dark" });
await p.reload();
await p.waitForTimeout(500);
if (CAPTURAS) await p.screenshot({ path: `${CAPTURAS}/analitica-oscuro.png`, fullPage: false });

await navegador.close();
db.close();

console.log(`\n${n - fallos.length}/${n} comprobaciones correctas`);
if (errores.length) {
  console.log("\nErrores de consola:");
  for (const e of [...new Set(errores)]) console.log("  ·", e);
}
if (fallos.length) { console.log("\nFallan:", fallos.join(" | ")); process.exit(1); }
