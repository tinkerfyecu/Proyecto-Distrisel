/**
 * La revisión de contenido de Distrisel (noviembre de 2026), punto por punto.
 *
 * Distrisel mandó un documento con capturas y lo que había que quitar y poner
 * en cada una. Este recorrido comprueba cada punto contra el sitio en marcha y
 * la base: la entrada, la tarjeta del catálogo, las fichas de Diesel 2, Fuel
 * Oil y el antiguo MDO2, el catálogo por sectores con la hoja de seguridad de
 * cada producto, los servicios, los equipos (sin transporte pesado), el pie con
 * sus productos y el ministerio nuevo. Y, en una base temporal, que una base de
 * antes de la revisión se pone al día sola sin pisar lo que editó
 * administración.
 *
 * Requiere el servidor en marcha (BASE, por defecto http://localhost:3100) con
 * la base de demostración (DB, por defecto data/distrisel.db).
 *
 *   node scripts/prueba-catalogo.mjs
 */
import { chromium } from "playwright";
import Database from "better-sqlite3";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cargarEntorno, entrarAlPortal } from "./ayuda-sesion.mjs";

cargarEntorno();

const BASE = process.env.BASE || "http://localhost:3100";
const RUTA_DB = process.env.DB || "data/distrisel.db";
const db = new Database(RUTA_DB);

const fallos = [];
const errores = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };

const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const esRecursoExterno = (t) => /ERR_CERT_AUTHORITY_INVALID|ERR_CONNECTION_RESET|fonts\.(googleapis|gstatic)|openstreetmap/.test(t);
async function pestaña(ancho = 1360) {
  const ctx = await navegador.newContext({ viewport: { width: ancho, height: 900 } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  p.on("pageerror", (e) => errores.push("pageerror: " + e.message));
  p.on("console", (m) => { if (m.type() === "error" && !esRecursoExterno(m.text())) errores.push(m.text()); });
  return p;
}
const texto = async (p, sel) => ((await p.locator(sel).count()) ? p.locator(sel).first().innerText() : "");
const plano = (s) => s.replace(/\s+/g, " ").trim();
/** Lo que Distrisel pidió quitar de todo el sitio. */
const PROHIBIDO = /destilado|marine diesel|mdo2|fuel oil no\.? ?4|transporte pesado/i;

const INDUSTRIAL = [
  "Diesel 2 Industrial", "Diesel 2 Camaronero", "Diesel Premium Industrial",
  "Gasolina Extra con Etanol Industrial y Camaronero", "Fuel Oil", "Diesel Premium Camaronero",
];
const NAVIERO = ["Diesel 2 Nacional", "Diesel Premium Marino o Nacional", "Diesel 2 Pesquero", "Diesel 2 Atunero"];

const v = await pestaña();

/* ============================================================ la portada == */
console.log("\nLa portada");
await v.goto(BASE + "/", { waitUntil: "networkidle" });
ok(plano(await texto(v, "h1")) === "Combustible para el sector industrial y naviero nacional del Ecuador",
   "el título: «Combustible para el sector industrial y naviero nacional del Ecuador»");
ok(plano(await v.locator("section").first().innerText()).includes(
  "Distribuimos Diesel, Biocombustibles y sus mezclas, Gasolinas, Crudo Reducido (residuo) y Fuel Oil, al sector industrial y naviero, con asesoría técnica, coordinación logística y acompañamiento en los trámites ante los entes de control."),
   "la entrada nombra Diesel, Biocombustibles y sus mezclas, Gasolinas, Crudo Reducido y Fuel Oil");
const lineas = (await v.locator("[data-destacados] [data-destacado]").allInnerTexts()).map(plano);
ok(JSON.stringify(lineas) === JSON.stringify([
  "Diesel 2 desde 1.000 galones", "Fuel Oil desde 4.000 galones", "Diesel Naviero Nacional desde 2.000 galones",
]), `la tarjeta: Diesel 2 desde 1.000, Fuel Oil desde 4.000, Diesel Naviero Nacional desde 2.000 (${lineas.join(" | ")})`);
const tarjeta = await texto(v, "[data-destacados]");
ok(!/destilado|residual|marino|no\. ?4|mdo2/i.test(tarjeta), "sin «Destilado», «Residual», «Marino», «No. 4» ni «MDO2» en la tarjeta");
ok((await texto(v, "[data-otros-productos]")).includes("Distrisel vende además otros productos")
   && await v.locator("[data-otros-productos] a[href='/productos']").count() === 1,
   "la tarjeta dice que Distrisel vende otros productos y lleva al catálogo");
const total = db.prepare("SELECT COUNT(*) AS n FROM products WHERE active = 1").get().n;
ok((await v.locator("body").innerText()).includes(`${total}\nProductos en catálogo`), `la cifra de productos sale del catálogo (${total})`);
ok(plano(await texto(v, "div.card:has(h3:text-is('Venta de combustible'))")).includes(
  "Combustibles para el sector industrial y naviero, cotizados por volumen"),
   "el servicio «Venta de combustible» dice «Combustibles…» en vez de los tres productos");
ok(await v.locator("section:has(h2:has-text('Los equipos que abastecemos')) h3", { hasText: "transporte pesado" }).count() === 0,
   "ya no hay tarjeta de flota de transporte pesado");
// El catálogo de la portada: en vez de tres tarjetas de producto y los sectores
// debajo, dos tarjetas ilustradas, una por sector, que llevan a su sección.
const sectoresPortada = v.locator("[data-sector-portada]");
ok(await sectoresPortada.count() === 2 && await v.locator("[data-tarjeta-destacada]").count() === 0
   && await sectoresPortada.locator("svg[role='img']").count() === 2,
   "el catálogo de la portada son dos tarjetas ilustradas, una por sector, en lugar de las tres de antes");
const miles = new Intl.NumberFormat("es-EC");
for (const s of ["industrial", "naviero"]) {
  const t = v.locator(`[data-sector-portada='${s}']`);
  const nombres = (await t.locator("li").allInnerTexts()).map(plano);
  const desde = db.prepare("SELECT MIN(min_order) AS m FROM products WHERE sector = ? AND active = 1 AND min_order > 0").get(s).m;
  ok(await t.getAttribute("href") === `/productos#${s}`
     && JSON.stringify(nombres) === JSON.stringify(s === "industrial" ? INDUSTRIAL : NAVIERO)
     && plano(await t.innerText()).includes(`desde ${miles.format(desde)} galones`),
     `la tarjeta del sector ${s} nombra sus productos, su volumen mínimo y lleva a /productos#${s}`);
}
ok(!PROHIBIDO.test(await v.locator("body").innerText()), "nada de lo que se pidió quitar queda en la portada");
const descripcion = await v.locator('meta[name="description"]').getAttribute("content");
ok(!PROHIBIDO.test(descripcion) && /industrial y naviero/.test(descripcion), "ni en la descripción que leen los buscadores");
// Pulsar la tarjeta lleva al catálogo, ya en la sección de ese sector.
await v.locator("[data-sector-portada='naviero']").click();
await v.waitForURL("**/productos#naviero", { timeout: 10000 }).catch(() => {});
await v.waitForTimeout(1200); // el sitio desplaza con suavidad
const alto = await v.evaluate(() => innerHeight);
const arriba = await v.locator("#naviero").evaluate((e) => e.getBoundingClientRect().top).catch(() => null);
ok(new URL(v.url()).pathname === "/productos" && arriba !== null && arriba >= -5 && arriba < alto / 3,
   `pulsar la tarjeta del sector naviero lleva al catálogo, a su sección (${new URL(v.url()).pathname}${new URL(v.url()).hash}, a ${Math.round(arriba)} px)`);

/* ============================================================ el catálogo == */
console.log("\nEl catálogo, por sectores");
await v.goto(BASE + "/productos", { waitUntil: "networkidle" });
const porSector = async (s) => (await v.locator(`[data-sector-catalogo='${s}'] [data-producto-catalogo] h3`).allInnerTexts()).map(plano);
ok(JSON.stringify(await porSector("industrial")) === JSON.stringify(INDUSTRIAL),
   "sector industrial: Diesel 2 Industrial, Diesel 2 Camaronero, Diesel Premium Industrial, Gasolina Extra con Etanol, Fuel Oil, Diesel Premium Camaronero");
ok(JSON.stringify(await porSector("naviero")) === JSON.stringify(NAVIERO),
   "sector naviero: Diesel 2 Nacional, Diesel Premium Marino o Nacional, Diesel 2 Pesquero, Diesel 2 Atunero");
ok(await v.locator("[data-sector-catalogo='otros']").count() === 0, "ningún producto queda sin sector");
const hojas = await v.locator("[data-hoja-seguridad]").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
ok(hojas.length === 9, `nueve productos enlazan su hoja de seguridad desde el catálogo (${hojas.length})`);
let pdfBuenos = 0;
for (const h of new Set(hojas)) {
  const r = await fetch(BASE + h);
  const cuerpo = Buffer.from(await r.arrayBuffer());
  const csp = r.headers.get("content-security-policy") || "";
  if (r.ok && r.headers.get("content-type") === "application/pdf" && cuerpo.subarray(0, 5).toString() === "%PDF-" && !/object-src 'none'/.test(csp)) pdfBuenos++;
}
ok(pdfBuenos === new Set(hojas).size && pdfBuenos === 3,
   "las tres hojas (Diesel 2, Diesel Premium, Gasolina con etanol) son PDF de verdad, sin la política que deja en blanco el visor");
ok(await v.locator("[data-producto-catalogo='fuel-oil'] [data-sin-hoja]").count() === 1,
   "el Fuel Oil, sin hoja publicada por EP PETROECUADOR, dice que se pide");
ok(!PROHIBIDO.test(await v.locator("main, body").first().innerText()), "nada de lo que se pidió quitar queda en el catálogo");

/* ============================================================= las fichas == */
console.log("\nLas fichas");
await v.goto(BASE + "/productos/diesel-2-industrial", { waitUntil: "networkidle" });
ok(plano(await texto(v, "header p.text-lg")) === "Producto de mayor demanda del sector industrial y naviero",
   "Diesel 2: «Producto de mayor demanda del sector industrial y naviero»");
ok(!/destilado/i.test(await v.locator("body").innerText()), "Diesel 2: la palabra «destilado» no aparece en ninguna parte");
ok(await v.locator("#hoja-de-seguridad a[href='/hojas-seguridad/diesel-2.pdf']").count() >= 1,
   "Diesel 2: al entrar aparece su hoja de seguridad");
ok(await v.locator("[data-sector-ficha='industrial']").count() === 1, "Diesel 2: la insignia dice el sector, no «Destilado»");

await v.goto(BASE + "/productos/fuel-oil", { waitUntil: "networkidle" });
const fuel = await v.locator("body").innerText();
ok(plano(await texto(v, "h1")) === "Fuel Oil" && !/No\. ?4/.test(fuel), "Fuel Oil: sin «No. 4»");
ok(/Tipo\s+Combustible líquido pesado y residual/.test(fuel), "Fuel Oil: Tipo «Combustible líquido pesado y residual»");
ok(/Volumen mínimo\s+4\.000 galones/.test(fuel), "Fuel Oil: volumen mínimo 4.000 galones");
ok(!/\bResidual\b/.test(await texto(v, "header")), "Fuel Oil: sin la insignia «Residual»");
ok(await v.locator("[data-hoja-ficha='ninguna']").count() === 1, "Fuel Oil: dice cómo pedir la hoja que no está publicada");

await v.goto(BASE + "/productos/diesel-2-nacional", { waitUntil: "networkidle" });
const nacional = await v.locator("body").innerText();
ok(!/marine diesel oil|destilado marino|mdo2/i.test(nacional), "Diesel naviero: sin «Marine Diesel Oil», «Destilado marino» ni «MDO2»");
ok(/Tipo\s+Combustible líquido\n/.test(nacional), "Diesel naviero: Tipo «Combustible líquido»");
ok(nacional.includes("Combustible líquido destinado al abastecimiento de embarcaciones de bandera nacional: pesca, cabotaje y servicios portuarios"),
   "Diesel naviero: el resumen empieza por «Combustible líquido» y el resto queda");
ok(nacional.includes("Combustible líquido de características intermedias entre el diesel automotriz"),
   "Diesel naviero: las características empiezan por «Combustible líquido»");
ok(/Volumen mínimo\s+2\.000 galones/.test(nacional), "Diesel naviero: desde 2.000 galones");

let conHoja = 0;
const slugs = db.prepare("SELECT slug, hoja_seguridad FROM products WHERE active = 1").all();
for (const { slug, hoja_seguridad } of slugs) {
  await v.goto(`${BASE}/productos/${slug}`, { waitUntil: "load" });
  const marca = await v.locator("#hoja-de-seguridad").getAttribute("data-hoja-ficha");
  if (marca === (hoja_seguridad ?? "ninguna")) conHoja++;
}
ok(conHoja === slugs.length, `cada una de las ${slugs.length} fichas enseña su hoja de seguridad, o cómo pedirla`);

for (const [vieja, nueva] of [["diesel-2", "diesel-2-industrial"], ["mdo2-nacional", "diesel-2-nacional"]]) {
  const r = await fetch(`${BASE}/productos/${vieja}`, { redirect: "manual" });
  ok(r.status === 308 && r.headers.get("location").endsWith(`/productos/${nueva}`),
     `la dirección vieja /productos/${vieja} lleva a la nueva`);
}

/* ===================================================== servicios y el pie == */
console.log("\nServicios y el pie");
await v.goto(BASE + "/servicios", { waitUntil: "networkidle" });
ok((await v.locator("body").innerText()).includes("Combustibles para el sector industrial y naviero, bajo cupo asignado."),
   "servicios: «Combustibles para el sector industrial y naviero, bajo cupo asignado.»");
const pie = v.locator("footer");
const entes = await pie.locator("a[target=_blank]").evaluateAll((as) => as.map((a) => [a.innerText.trim(), a.href]));
ok(entes.some(([t, h]) => t === "Ministerio de Ambiente y Energía" && h === "https://www.ambienteyenergia.gob.ec/"),
   "el pie enlaza al Ministerio de Ambiente y Energía");
ok(!entes.some(([t]) => /Recursos Naturales No Renovables|^Ministerio del Ambiente$/.test(t)),
   "y ya no al Ministerio de Energía y Recursos Naturales ni al del Ambiente");
for (const s of ["industrial", "naviero"]) {
  const enPie = (await pie.locator(`[data-pie-sector='${s}'] li a`).allInnerTexts()).map(plano);
  ok(JSON.stringify(enPie) === JSON.stringify(s === "industrial" ? INDUSTRIAL : NAVIERO), `el pie lista los productos del sector ${s}`);
}
ok(!/No\. ?4|MDO2/.test(await pie.innerText()), "el pie dice «Fuel Oil», sin «No. 4», y sin MDO2");

await v.goto(BASE + "/registro", { waitUntil: "networkidle" });
const sectoresRegistro = await v.locator('select[name="sector"] option').allInnerTexts();
ok(sectoresRegistro.length > 0 && !sectoresRegistro.some((o) => /transporte pesado/i.test(o)) && sectoresRegistro.includes("Camaronero"),
   "al registrarse ya no se ofrece «Transporte pesado», y sí «Camaronero»");

/* ======================================================= administración == */
console.log("\nAdministración elige sector y hoja");
const admin = await pestaña();
await entrarAlPortal(admin, BASE, "admin@distrisel.com.ec", "Admin2026!");
const atunero = db.prepare("SELECT id FROM products WHERE slug = 'diesel-2-atunero'").get();
await admin.goto(`${BASE}/admin/productos/${atunero.id}`, { waitUntil: "networkidle" });
ok(await admin.locator("#sector").inputValue() === "naviero" && await admin.locator("#hojaSeguridad").inputValue() === "diesel-2",
   "la ficha de edición trae el sector y la hoja del producto");
await admin.selectOption("#hojaSeguridad", "");
await admin.click('form:has(#hojaSeguridad) button[type="submit"]');
await admin.waitForTimeout(1200);
ok(db.prepare("SELECT hoja_seguridad, sector FROM products WHERE id = ?").get(atunero.id).hoja_seguridad === null,
   "quitarle la hoja se guarda");
await v.goto(BASE + "/productos", { waitUntil: "networkidle" });
ok(await v.locator("[data-producto-catalogo='diesel-2-atunero'] [data-sin-hoja]").count() === 1,
   "y el catálogo lo refleja al instante");
await admin.goto(`${BASE}/admin/productos/${atunero.id}`, { waitUntil: "networkidle" });
await admin.selectOption("#hojaSeguridad", "diesel-2");
await admin.click('form:has(#hojaSeguridad) button[type="submit"]');
await admin.waitForTimeout(1200);
ok(db.prepare("SELECT hoja_seguridad FROM products WHERE id = ?").get(atunero.id).hoja_seguridad === "diesel-2",
   "y devolvérsela, también");

// Un producto que nadie clasificó no desaparece del catálogo: va a «Otros».
db.prepare("UPDATE products SET sector = NULL WHERE id = ?").run(atunero.id);
await v.goto(BASE + "/productos", { waitUntil: "networkidle" });
ok(await v.locator("[data-sector-catalogo='otros'] [data-producto-catalogo='diesel-2-atunero']").count() === 1,
   "un producto sin sector sale en «Otros productos» en vez de desaparecer");
db.prepare("UPDATE products SET sector = 'naviero' WHERE id = ?").run(atunero.id);

/* ============================================ una base de antes, al día == */
console.log("\nUna base de antes de la revisión se pone al día sola");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "distrisel-catalogo-"));
const vieja = path.join(dir, "anterior.db");
const abrir = () => execFileSync(process.execPath, ["--input-type=module", "-e", 'await import("./src/lib/db.ts");'],
  { env: { ...process.env, DATABASE_PATH: vieja }, stdio: "ignore" });
abrir(); // el esquema de hoy, sin productos: así nace una base vacía
const antes = new Database(vieja);
// Lo que sembraba la versión anterior, con el Fuel Oil ya renombrado a mano
// por administración, un pedido que apunta al MDO2 y el lema de siempre.
antes.exec(`
  INSERT INTO products (id, slug, name, tagline, category, summary, min_order, sort_order)
  VALUES (1, 'diesel-2', 'Diesel 2', 'El destilado medio de mayor demanda industrial y naviera', 'Destilado', 'x', 1000, 1),
         (2, 'fuel-oil', 'Fuel Oil Pesado (editado)', 't', 'Residual', 'x', 5000, 2),
         (3, 'mdo2-nacional', 'MDO2 Nacional', 'Marine Diesel Oil para consumo de naves de bandera nacional', 'Marino', 'x', 2000, 3);
  INSERT INTO users (id, email, password_hash, name, role) VALUES (1, 'c@x.ec', 'h', 'C', 'customer');
  INSERT INTO orders (code, user_id, product_id, quantity, status) VALUES ('SC-OLD-9', 1, 3, 2500, 'entregado');
  INSERT INTO settings (key, value) VALUES ('tagline', 'Combustible para la industria y el mar del Ecuador');`);
antes.close();
abrir();
const despues = new Database(vieja);
const fila = (slug) => despues.prepare("SELECT * FROM products WHERE slug = ?").get(slug);
ok(fila("diesel-2-industrial")?.id === 1 && fila("diesel-2-industrial").name === "Diesel 2 Industrial" && !fila("diesel-2"),
   "el Diesel 2 sembrado pasa a Diesel 2 Industrial, con el mismo número");
ok(fila("diesel-2-nacional")?.id === 3 && fila("diesel-2-nacional").sector === "naviero" && !/destilado/i.test(fila("diesel-2-nacional").tagline),
   "el MDO2 Nacional pasa a Diesel 2 Nacional, en el sector naviero");
ok(despues.prepare("SELECT p.slug FROM orders o JOIN products p ON p.id = o.product_id WHERE o.code = 'SC-OLD-9'").get().slug === "diesel-2-nacional",
   "su pedido sigue apuntando a él: el historial no se pierde");
const editado = despues.prepare("SELECT * FROM products WHERE id = 2").get();
ok(editado.name === "Fuel Oil Pesado (editado)" && editado.min_order === 5000 && editado.sector === null,
   "el producto que administración ya había editado no se toca");
ok(despues.prepare("SELECT COUNT(*) AS n FROM products").get().n === 10,
   "se añaden los productos nuevos (el Fuel Oil editado conserva su dirección y no se duplica)");
ok(despues.prepare("SELECT value FROM settings WHERE key = 'tagline'").get().value === "Combustible para el sector industrial y naviero nacional del Ecuador",
   "y el lema sin tocar se actualiza");
despues.close();
abrir();
const otraVez = new Database(vieja);
ok(otraVez.prepare("SELECT COUNT(*) AS n FROM products").get().n === 10, "volver a abrirla no repite nada");
otraVez.close();
fs.rmSync(dir, { recursive: true, force: true });

ok(errores.length === 0, `sin errores de página (${errores.slice(0, 3).join(" | ") || "ninguno"})`);

await navegador.close();
db.close();
console.log(`\n${n - fallos.length}/${n} comprobaciones`);
if (fallos.length) {
  console.log("\nFallaron:\n" + fallos.map((x) => "  · " + x).join("\n"));
  process.exit(1);
}
