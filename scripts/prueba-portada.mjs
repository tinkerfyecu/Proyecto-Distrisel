/**
 * La portada: la llegada del autotanque, el botón de llamar y los servicios.
 *
 * Lo que se comprueba de la animación no es que «haya animación» —eso lo dice
 * el CSS y no prueba nada— sino lo que se le pidió: que el camión recorra la
 * escena, que se detenga, que no vuelva a empezar y que quien pide menos
 * movimiento lo encuentre ya estacionado.
 *
 *     node scripts/prueba-portada.mjs
 *
 * Requiere el servidor en marcha (BASE, por defecto http://localhost:3100) y
 * playwright.
 */
import { chromium } from "playwright";
import Database from "better-sqlite3";
import { cargarEntorno, entrarAlPortal } from "./ayuda-sesion.mjs";

cargarEntorno();

const BASE = process.env.BASE || "http://localhost:3100";
const db = new Database(process.env.DB || "data/distrisel.db", { readonly: true });
const ajuste = (clave) =>
  db.prepare("SELECT value FROM settings WHERE key = ?").get(clave)?.value ?? "";

const fallos = [];
const errores = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };

const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const ctx = await navegador.newContext({ viewport: { width: 1280, height: 820 } });
const p = await ctx.newPage();
p.on("pageerror", (e) => errores.push("pageerror: " + e.message));
// Un recurso externo —las tipografías— que no carga porque este entorno
// intercepta el TLS no es un fallo de la página. Se ignora ese caso concreto;
// cualquier otro error de consola sigue contando.
const esRecursoExterno = (t) =>
  /ERR_CERT_AUTHORITY_INVALID|ERR_CONNECTION_RESET|fonts\.(googleapis|gstatic)/.test(t);
p.on("console", (m) => { if (m.type() === "error" && !esRecursoExterno(m.text())) errores.push(m.text()); });

const ESCENA = 'svg[aria-label*="llegando"]';
const CAMION = ".autotanque-llega";

/** Posición del camión dentro de la escena, en píxeles de pantalla. */
const donde = async () => (await p.locator(CAMION).boundingBox())?.x ?? null;

/* ------------------------------------------------------- llamar ahora --- */
console.log("\nLlamar ahora");

await p.goto(BASE + "/", { waitUntil: "load" });

const llamar = p.locator('a[href^="tel:"]').first();
ok(await llamar.count() > 0, "la portada ofrece llamar");
ok((await llamar.innerText()).trim().toLowerCase().includes("llamar"), "el botón dice para qué es");

const celular = ajuste("phone_mobile");
const esperado = "tel:+593" + celular.replace(/\D/g, "").replace(/^0+/, "");
ok(await llamar.getAttribute("href") === esperado,
   `marca el número de los ajustes (${celular} → ${esperado})`);

// El enlace se construía a mano en contacto y en el pie: cambiar el teléfono
// desde administración cambiaba lo que se lee pero seguía marcando el anterior.
await p.goto(BASE + "/contacto", { waitUntil: "load" });
const enlaces = await p.locator('a[href^="tel:"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")));
const pbx = "tel:+593" + ajuste("phone_pbx").split("/")[0].replace(/\D/g, "").replace(/^0+/, "");
ok(enlaces.includes(pbx), `contacto marca el PBX de los ajustes (${pbx})`);
ok(enlaces.includes(esperado), "y el celular de los ajustes");

/* ------------------------------------------------------------ servicios --- */
console.log("\nTanques en sitio");

await p.goto(BASE + "/", { waitUntil: "load" });
ok((await p.locator("body").innerText()).includes("Tanques en sitio"),
   "la portada lo lista entre los servicios");

await p.goto(BASE + "/servicios", { waitUntil: "load" });
const servicios = await p.locator("body").innerText();
ok(servicios.includes("Tanques en sitio"), "la página de servicios lo desarrolla");
ok(/frente de obra/i.test(servicios), "y dice dónde se instala el tanque");

/* ------------------------------------------------------------- equipos --- */
console.log("\nLos equipos que abastecemos");

await p.goto(BASE + "/", { waitUntil: "load" });
const rejilla = p.locator('section:has(h2:has-text("Los equipos que abastecemos"))');
const tarjetas = rejilla.locator("a[href^='/productos/']");
const cuantas = await tarjetas.count();
ok(cuantas >= 6, `la rejilla lista los equipos (${cuantas})`);

// Cada tarjeta tiene que llevar a una ficha que exista y esté publicada: el
// nombre del equipo se escribe a mano, el producto se lee del catálogo.
const publicados = db.prepare("SELECT slug FROM products WHERE active = 1").all().map((x) => x.slug);
const destinos = await tarjetas.evaluateAll((as) =>
  as.map((a) => a.getAttribute("href").replace("/productos/", "")));
ok(destinos.length > 0 && destinos.every((d) => publicados.includes(d)),
   `todas llevan a un producto publicado (${[...new Set(destinos)].join(", ")})`);

// La caldera es el ejemplo que usa el asistente: la página tiene que decir lo
// mismo que el chat, o el visitante recibe dos respuestas distintas.
const caldera = rejilla.locator("a", { hasText: "Calderas de vapor" }).first();
ok(await caldera.count() > 0, "la caldera está entre los equipos");
ok((await caldera.getAttribute("href")) === "/productos/fuel-oil",
   "y lleva al Fuel Oil, igual que recomienda el asistente");

const fuel = db.prepare("SELECT name, min_order FROM products WHERE slug = 'fuel-oil'").get();
const textoCaldera = await caldera.innerText();
ok(textoCaldera.includes(fuel.name), `la tarjeta nombra el producto (${fuel.name})`);
ok(textoCaldera.replace(/\./g, "").includes(String(fuel.min_order)),
   `y su volumen mínimo (${fuel.min_order})`);

// Cada tarjeta enseña una imagen: la fotografía si se preparó con
// `scripts/fotos-equipos.mjs`, y si no la ilustración del producto. Ninguna
// puede quedarse sin ninguna de las dos.
const conFoto = await rejilla.locator("a[href^='/productos/'] img").count();
const conDibujo = await rejilla.locator("a[href^='/productos/'] svg[role='img']").count();
ok(conFoto + conDibujo === cuantas,
   `cada tarjeta tiene imagen (${conFoto} foto(s) + ${conDibujo} ilustración(es) = ${cuantas})`);
ok(await rejilla.locator("a[href^='/productos/'] h3").count() === cuantas,
   "y el nombre del equipo encima de ella");

await caldera.click();
// Navegación del lado del cliente: esperar la carga no sirve, porque no hay
// carga; hay que esperar a que cambie la dirección.
const abrio = await p.waitForURL("**/productos/fuel-oil", { timeout: 5000 }).then(() => true, () => false);
ok(abrio, `al pulsarla se abre la ficha (${p.url()})`);
ok((await p.locator("h1").innerText()).includes(fuel.name), "que es la del producto anunciado");

/* ------------------------------ cambiar las fotos desde administración --- */
// El recorrido completo: subir, verlo en la portada, quitar y que vuelva el
// dibujo. Es lo que hace un administrador, no lo que hace el script.
console.log("\nCambiar las fotografías desde administración");

const ctxAdmin = await navegador.newContext({ viewport: { width: 1280, height: 950 } });
const a = await ctxAdmin.newPage();
await entrarAlPortal(a, BASE, "admin@distrisel.com.ec", "Admin2026!");
await a.waitForTimeout(1000);
await a.goto(BASE + "/admin/equipos", { waitUntil: "load" });
ok((await a.locator("h1").innerText()).includes("Fotografías"), "la pantalla existe");

// «industrial» viene sin fotografía, así que sirve para ver el antes y el después.
const CLAVE = "industrial";
const antes = db.prepare("SELECT COUNT(*) n FROM equipment_photos WHERE key = ?").get(CLAVE).n;
ok(antes === 0, "el equipo de prueba empieza sin fotografía");

await a.setInputFiles(`input[type=file][data-equipo="${CLAVE}"]`, "seed/equipos/caldera.jpg");
await a.waitForSelector("text=La fotografía se guardó", { timeout: 15000 });
ok(true, "administración acepta la imagen y avisa");

const guardada = db.prepare("SELECT mime, length(bytes) n, updated_by FROM equipment_photos WHERE key = ?").get(CLAVE);
ok(Boolean(guardada), "queda guardada en la base");
ok(guardada.mime === "image/jpeg", `se guarda como JPEG (${guardada?.mime})`);
ok(guardada.n > 10000 && guardada.n < 2 * 1024 * 1024,
   `con un peso razonable (${Math.round(guardada.n / 1024)} KB)`);
ok(guardada.updated_by.length > 0, `y anotado quién la cambió (${guardada?.updated_by})`);

// El navegador recorta antes de subir: lo que llega ya tiene la medida de la tarjeta.
const medida = await a.evaluate(async (url) => {
  const img = new Image();
  img.src = url;
  await img.decode();
  return { w: img.naturalWidth, h: img.naturalHeight };
}, `${BASE}/equipos/${CLAVE}?v=${Date.now()}`);
ok(medida.w === 1200 && medida.h === 675, `recortada a la medida de la tarjeta (${medida.w}×${medida.h})`);

// Y se ve en la portada, sin recompilar nada.
await p.goto(BASE + "/", { waitUntil: "load" });
// Por el título del equipo: la tarjeta ilustrada del Fuel Oil, más arriba, también
// enlaza ahí y también dice «Sector industrial» (es su sector).
const tarjetaSinFoto = p.locator(`a[href="/productos/fuel-oil"]:has(h3:text-is("Sector industrial"))`);
ok(await tarjetaSinFoto.locator("img").count() === 1, "la portada ya la muestra");
const src = await tarjetaSinFoto.locator("img").getAttribute("src");
ok((src || "").startsWith(`/equipos/${CLAVE}?v=`),
   "la dirección lleva la fecha del cambio, para que no se vea la anterior");

const registro = db.prepare(
  "SELECT action FROM audit_log WHERE entity = 'equipo' AND entity_id = ? ORDER BY id DESC").all(CLAVE);
ok(registro[0]?.action === "equipo.foto.actualizada", "queda en la bitácora");

// Quitarla devuelve la ilustración.
await a.goto(BASE + "/admin/equipos", { waitUntil: "load" });
const tarjetaAdmin = a.locator(".card", { hasText: "Sector industrial" });
await tarjetaAdmin.getByRole("button", { name: "Quitar" }).click();
await a.waitForTimeout(1200);
ok(db.prepare("SELECT COUNT(*) n FROM equipment_photos WHERE key = ?").get(CLAVE).n === 0,
   "quitarla la borra de la base");

await p.goto(BASE + "/", { waitUntil: "load" });
ok(await tarjetaSinFoto.locator("img").count() === 0 &&
   await tarjetaSinFoto.locator("svg[role='img']").count() === 1,
   "y la portada vuelve a su ilustración");

// Un empleado no cambia las fotografías del sitio.
const ctxEmpleado = await navegador.newContext();
const e = await ctxEmpleado.newPage();
await entrarAlPortal(e, BASE, "soporte@distrisel.com.ec", "Soporte2026!");
await e.waitForTimeout(900);
await e.goto(BASE + "/admin/equipos", { waitUntil: "load" });
ok(!e.url().includes("/admin/equipos"), `un empleado no entra (${e.url().replace(BASE, "")})`);
await ctxEmpleado.close();
await ctxAdmin.close();

/* --------------------------------------------------------- la llegada --- */
// El camión va atado al desplazamiento: no se comprueba que «haya animación»
// sino que avanza lo que avanza quien lee, que retrocede al subir y que al
// final del recorrido está estacionado.
console.log("\nLa llegada del autotanque");

await p.goto(BASE + "/", { waitUntil: "load" });
ok(await p.locator(ESCENA).count() === 1, "la escena cierra el hero");
ok((await p.locator(ESCENA).getAttribute("aria-label") || "").length > 30,
   "se describe para quien no la ve");

/** Lleva la franja a una fracción de su recorrido por la ventana y mide. */
async function enAvance(objetivo) {
  await p.evaluate((meta) => {
    const marco = document.querySelector("[data-llegada]");
    const alto = window.innerHeight;
    const caja = marco.getBoundingClientRect();
    const arribaDoc = caja.top + window.scrollY;
    // Se despeja la posición de desplazamiento que deja el avance pedido.
    // `instant` es obligatorio: el sitio usa `scroll-behavior: smooth`, así que
    // un salto normal se animaría y se mediría el camión a medio camino.
    window.scrollTo({ top: arribaDoc - alto + meta * (alto + caja.height), behavior: "instant" });
  }, objetivo);
  await p.waitForTimeout(90);
  const marco = p.locator("[data-llegada]");
  return {
    avance: await marco.evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue("--avance"))),
    x: await donde(),
    rueda: await p.locator(".autotanque-rueda").first().evaluate((el) => getComputedStyle(el).transform),
  };
}

const entrando = await enAvance(0.02);
ok(entrando.avance < 0.12, `al asomar la franja, el viaje no ha empezado (avance ${entrando.avance.toFixed(2)})`);

const mitad = await enAvance(0.5);
ok(mitad.x < entrando.x, `a media pantalla ya ha entrado (${Math.round(entrando.x)} → ${Math.round(mitad.x)})`);

// Monótono: cada tramo de desplazamiento adelanta el camión, sin saltos atrás.
const muestras = [];
for (const meta of [0.2, 0.4, 0.6, 0.8, 0.98]) muestras.push((await enAvance(meta)).x);
ok(muestras.every((v, i) => i === 0 || v < muestras[i - 1]),
   `avanza a cada tramo (${muestras.map(Math.round).join(" → ")})`);

const final = await enAvance(0.99);
ok(final.avance > 0.9, `al salir la franja el viaje está hecho (avance ${final.avance.toFixed(2)})`);
// El giro es proporcional a lo que falta: a un 1 % del final quedan unos 14°,
// no cero. Cero solo se alcanza cuando la franja termina de salir.
const grados = (matriz) => {
  const [a, b] = matriz.replace(/matrix\(|\)/g, "").split(",").map(Number);
  return Math.abs((Math.atan2(b, a) * 180) / Math.PI);
};
ok(grados(final.rueda) < 25, `al final las ruedas quedan casi verticales (${grados(final.rueda).toFixed(0)}°)`);

// Las ruedas giran con el recorrido: sin esto el camión se desliza.
ok(mitad.rueda !== final.rueda, "las ruedas giran con el avance");

// Y al subir, el camión vuelve: va donde va el dedo.
const volviendo = await enAvance(0.3);
ok(volviendo.x > final.x, `al subir retrocede (${Math.round(final.x)} → ${Math.round(volviendo.x)})`);

/* ------------------------------------------------- movimiento reducido --- */
console.log("\nCon movimiento reducido");

const ctxQuieto = await navegador.newContext({
  viewport: { width: 1280, height: 820 },
  reducedMotion: "reduce",
});
const q = await ctxQuieto.newPage();
await q.goto(BASE + "/", { waitUntil: "load" });
await q.locator(ESCENA).scrollIntoViewIfNeeded();
await q.waitForTimeout(200);
// No se escribe `--avance`, así que manda el valor de reserva del CSS: 1, el
// camión aparcado. Con 0 se vería una carretera vacía.
const quieto = await q.locator(CAMION).evaluate((el) => getComputedStyle(el).transform);
ok(quieto === "none" || quieto === "matrix(1, 0, 0, 1, 0, 0)",
   `aparece ya estacionado, sin viaje (${quieto})`);
const sinVariable = await q.locator("[data-llegada]")
  .evaluate((el) => el.style.getPropertyValue("--avance"));
ok(sinVariable === "", "y no se engancha ningún oyente de desplazamiento");
await ctxQuieto.close();

/* -------------------------------------------------------------- móvil --- */
console.log("\nEn el móvil");

const ctxMovil = await navegador.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const m = await ctxMovil.newPage();
await m.goto(BASE + "/", { waitUntil: "load" });
ok(await m.locator('a[href^="tel:"]').first().isVisible(), "el botón de llamar se ve");
const desborde = await m.evaluate(() =>
  Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));
ok(desborde === 0, `sin desbordamiento horizontal (${desborde}px)`);
await ctxMovil.close();

await navegador.close();
db.close();

if (errores.length) console.log("Errores de consola:\n" + errores.map((e) => "  · " + e).join("\n"));
console.log(
  fallos.length === 0 && errores.length === 0
    ? `\n${n}/${n} comprobaciones correctas`
    : `\n${n - fallos.length}/${n}${fallos.length ? " — fallan:\n" + fallos.map((f) => "  · " + f).join("\n") : ""}`,
);
process.exit(fallos.length || errores.length ? 1 : 0);
