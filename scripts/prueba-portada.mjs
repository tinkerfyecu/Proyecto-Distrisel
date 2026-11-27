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

/* ------------------------------ las imágenes del sitio, desde administración --- */
// El recorrido completo: subir, verlo en el sitio, ponerle nombre, quitar y que
// vuelva el dibujo. Es lo que hace un administrador, no lo que hace el script.
console.log("\nLas imágenes del sitio, desde administración");

const ctxAdmin = await navegador.newContext({ viewport: { width: 1280, height: 950 } });
const a = await ctxAdmin.newPage();
await entrarAlPortal(a, BASE, "admin@distrisel.com.ec", "Admin2026!");
await a.waitForTimeout(1000);

// Un administrador que entra en la mesa de ayuda sigue en su panel: antes la
// plantilla de /portal pintaba el menú de un empleado y perdía Usuarios, Ajustes…
await a.goto(BASE + "/portal/tickets?filtro=sin-asignar", { waitUntil: "load" });
const menuAdmin = a.locator("aside").first();
const enlacesAdmin = await menuAdmin.locator("nav a").evaluateAll((as) => as.map((x) => x.getAttribute("href")));
ok(["/admin/usuarios", "/admin/ajustes", "/admin/estado", "/admin/imagenes"].every((h) => enlacesAdmin.includes(h)),
   "en la mesa de ayuda, el administrador conserva su menú (Usuarios, Ajustes, Estado, Imágenes)");
ok((await menuAdmin.locator("nav").getAttribute("aria-label")) === "Administración", "y su nombre: Administración");
ok((await menuAdmin.locator('a[aria-current="page"]').allInnerTexts()).some((t) => t.startsWith("Tickets")),
   "con «Tickets» marcado, aunque su enlace lleve un filtro");
ok(await menuAdmin.locator("[data-grupo-menu]").count() >= 5, "el menú va por grupos");
await a.goto(BASE + "/admin/usuarios", { waitUntil: "load" });
const enlacesEnAdmin = await a.locator("aside").first().locator("nav a").evaluateAll((as) => as.map((x) => x.getAttribute("href")));
ok(JSON.stringify(enlacesEnAdmin) === JSON.stringify(enlacesAdmin), "el mismo menú en /admin y en /portal");

await a.goto(BASE + "/admin/imagenes", { waitUntil: "load" });
ok((await a.locator("h1").innerText()).includes("Imágenes del sitio"), "la pantalla existe");
const carpetas = await a.locator("[data-carpeta]").evaluateAll((s) => s.map((x) => x.dataset.carpeta));
ok(JSON.stringify(carpetas) === JSON.stringify(["portada", "sectores", "equipos", "productos"]),
   `ordenadas en carpetas por dónde se ven (${carpetas.join(", ")})`);
const productosActivos = db.prepare("SELECT COUNT(*) n FROM products").get().n;
ok(await a.locator("[data-carpeta=productos] [data-hueco]").count() === productosActivos,
   `una imagen por producto del catálogo (${productosActivos})`);
ok(await a.locator("[data-carpeta=sectores] [data-hueco]").count() === 2, "una por sector");
// Sin fotografía, la tarjeta enseña el dibujo que se ve hoy: así se sabe cuál es cuál.
ok(await a.locator('[data-hueco="sector-naviero"] svg[role="img"]').count() === 1 &&
   await a.locator('[data-hueco="sector-naviero"] [data-tipo-imagen="dibujo"]').count() === 1,
   "sin fotografía, cada una muestra su dibujo y lo dice");

// Filtrar: por carpeta y buscando.
await a.click('[data-boton-carpeta="sectores"]');
ok(await a.locator("[data-carpeta]").count() === 1 && await a.locator("[data-carpeta=sectores]").count() === 1,
   "al elegir una carpeta solo se ve esa");
await a.click('[data-boton-carpeta="todas"]');
await a.fill("[data-buscar-imagen]", "naviero");
const halladas = await a.locator("[data-hueco]").evaluateAll((t) => t.map((x) => x.dataset.hueco));
ok(halladas.includes("sector-naviero") && halladas.includes("naviero") && !halladas.includes("caldera"),
   `y buscando por nombre (${halladas.join(", ")})`);
await a.fill("[data-buscar-imagen]", "");

// «industrial» viene sin fotografía, así que sirve para ver el antes y el después.
const CLAVE = "industrial";
const antes = db.prepare("SELECT COUNT(*) n FROM equipment_photos WHERE key = ?").get(CLAVE).n;
ok(antes === 0, "el equipo de prueba empieza sin fotografía");

await a.setInputFiles(`input[type=file][data-imagen="${CLAVE}"]`, "seed/equipos/caldera.jpg");
await a.waitForSelector(`[data-hueco="${CLAVE}"] [role=status]`, { timeout: 15000 });
ok((await a.locator(`[data-hueco="${CLAVE}"] [role=status]`).innerText()).includes("se guardó"),
   "administración acepta la imagen y avisa en su tarjeta");

const guardada = db.prepare("SELECT mime, length(bytes) n, updated_by, etiqueta FROM equipment_photos WHERE key = ?").get(CLAVE);
ok(Boolean(guardada), "queda guardada en la base");
ok(guardada.mime === "image/jpeg", `se guarda como JPEG (${guardada?.mime})`);
ok(guardada.n > 10000 && guardada.n < 2 * 1024 * 1024,
   `con un peso razonable (${Math.round(guardada.n / 1024)} KB)`);
ok(guardada.updated_by.length > 0, `y anotado quién la cambió (${guardada?.updated_by})`);
ok(guardada.etiqueta === "caldera", `con el nombre del archivo como primer nombre propio («${guardada?.etiqueta}»)`);

// La dirección de la primera imagen dentro de algo, o null si no hay ninguna: con
// `getAttribute` a secas, una imagen que falta se queda esperando y rompe el
// recorrido en vez de contar como fallo.
const srcDe = async (loc) => ((await loc.locator("img").count()) ? loc.locator("img").first().getAttribute("src") : null);

// El navegador recorta antes de subir: lo que llega ya tiene la medida de la tarjeta.
const medir = (url) => a.evaluate(async (u) => {
  const img = new Image();
  img.src = u;
  await img.decode();
  return { w: img.naturalWidth, h: img.naturalHeight };
}, url);
const medida = await medir(`${BASE}/imagenes/${CLAVE}?v=${Date.now()}`);
ok(medida.w === 1200 && medida.h === 675, `recortada a la medida de la tarjeta (${medida.w}×${medida.h})`);
// La dirección de antes sigue sirviendo lo mismo: hay páginas en cachés que la usan.
const vieja = await a.request.get(`${BASE}/equipos/${CLAVE}`);
ok(vieja.status() === 200 && (await vieja.body()).length === guardada.n, "y la dirección de antes (/equipos/…) sigue sirviéndola");
ok((await a.request.get(`${BASE}/imagenes/no-existe`)).status() === 404 &&
   (await a.request.get(`${BASE}/imagenes/..%2Fpackage.json`)).status() === 404,
   "una clave que no existe, o que no tiene forma de clave, da 404");

// Y se ve en la portada, sin recompilar nada.
await p.goto(BASE + "/", { waitUntil: "load" });
// Por el título del equipo: la tarjeta ilustrada del Fuel Oil, más arriba, también
// enlaza ahí y también dice «Sector industrial» (es su sector).
const tarjetaSinFoto = p.locator(`a[href="/productos/fuel-oil"]:has(h3:text-is("Sector industrial"))`);
ok(await tarjetaSinFoto.locator("img").count() === 1, "la portada ya la muestra");
const src = await srcDe(tarjetaSinFoto);
ok((src || "").startsWith(`/imagenes/${CLAVE}?v=`),
   "la dirección lleva la fecha del cambio, para que no se vea la anterior");
ok(await tarjetaSinFoto.locator("img").count() === 1 &&
   (await tarjetaSinFoto.locator("img").getAttribute("alt")) === "", "sin descripción, decorativa");

const registro = db.prepare(
  "SELECT action FROM audit_log WHERE entity = 'imagen' AND entity_id = ? ORDER BY id DESC").all(CLAVE);
ok(registro[0]?.action === "imagen.actualizada", "queda en la bitácora");

// Nombre y descripción: el nombre se ve en administración, la descripción la lee
// el lector de pantalla en la portada.
await a.goto(BASE + "/admin/imagenes", { waitUntil: "load" });
await a.locator(`[data-hueco="${CLAVE}"] [data-editar-imagen]`).click();
const formDatos = a.locator(`[data-datos-imagen="${CLAVE}"]`);
await formDatos.locator('input[name="etiqueta"]').fill("Horno de la planta de Durán");
await formDatos.locator('textarea[name="descripcion"]').fill("Horno de proceso de una planta industrial abastecido por Distrisel");
await formDatos.getByRole("button", { name: "Guardar" }).click();
await a.waitForSelector(`[data-hueco="${CLAVE}"] [role=status]:has-text("Nombre y descripción")`, { timeout: 10000 });
ok((await a.locator(`[data-hueco="${CLAVE}"] [data-etiqueta-imagen]`).innerText()).includes("Horno de la planta de Durán"),
   "el nombre propio se ve en su tarjeta");
const conDatos = db.prepare("SELECT etiqueta, descripcion, updated_at FROM equipment_photos WHERE key = ?").get(CLAVE);
ok(conDatos.etiqueta === "Horno de la planta de Durán" && conDatos.descripcion.startsWith("Horno de proceso"),
   "nombre y descripción quedan en la base");
await a.fill("[data-buscar-imagen]", "duran");
ok(await a.locator(`[data-hueco="${CLAVE}"]`).count() === 1 && await a.locator("[data-hueco]").count() === 1,
   "y se encuentra buscando por su nombre, sin tildes");
await a.fill("[data-buscar-imagen]", "");
await p.goto(BASE + "/", { waitUntil: "load" });
ok(await tarjetaSinFoto.locator("img").count() === 1 &&
   ((await tarjetaSinFoto.locator("img").getAttribute("alt")) || "").startsWith("Horno de proceso"),
   "la portada usa la descripción como texto alternativo");

// Cambiar la fotografía conserva el nombre que ya tenía.
await a.setInputFiles(`input[type=file][data-imagen="${CLAVE}"]`, "seed/equipos/naviero.jpg");
await a.waitForSelector(`[data-hueco="${CLAVE}"] [role=status]:has-text("se guardó")`, { timeout: 15000 });
ok(db.prepare("SELECT etiqueta FROM equipment_photos WHERE key = ?").get(CLAVE).etiqueta === "Horno de la planta de Durán",
   "al cambiar la fotografía, el nombre se conserva");

// Un sector y un producto: los dibujos que antes no se podían cambiar.
const sectorNav = "sector-naviero";
await a.setInputFiles(`input[type=file][data-imagen="${sectorNav}"]`, "seed/equipos/naviero.jpg");
await a.waitForSelector(`[data-hueco="${sectorNav}"] [role=status]`, { timeout: 15000 });
const prod = db.prepare("SELECT id, slug, name FROM products WHERE slug = 'diesel-2-nacional'").get();
const claveProd = `producto-${prod.id}`;
await a.setInputFiles(`input[type=file][data-imagen="${claveProd}"]`, "seed/equipos/pesquero.jpg");
await a.waitForSelector(`[data-hueco="${claveProd}"] [role=status]`, { timeout: 15000 });
const mSector = await medir(`${BASE}/imagenes/${sectorNav}?v=1`);
const mProd = await medir(`${BASE}/imagenes/${claveProd}?v=1`);
ok(mSector.w === 1200 && mSector.h === 450 && mProd.w === 1200 && mProd.h === 450,
   `sectores y productos se recortan a su propia medida (${mSector.w}×${mSector.h}, ${mProd.w}×${mProd.h})`);

await p.goto(BASE + "/", { waitUntil: "load" });
const tarjetaSector = p.locator('[data-sector-portada="naviero"]');
ok(((await srcDe(tarjetaSector)) || "").startsWith(`/imagenes/${sectorNav}?v=`) &&
   await tarjetaSector.locator('svg[role="img"]').count() === 0,
   "la tarjeta del sector naviero muestra la fotografía en vez del barco");
ok(await p.locator('[data-sector-portada="industrial"] svg[role="img"]').count() === 1,
   "y la del industrial sigue con su dibujo");

await p.goto(BASE + "/productos", { waitUntil: "load" });
const enCatalogo = p.locator(`[data-imagen-hueco="${claveProd}"]`);
ok(((await srcDe(enCatalogo)) || "").startsWith(`/imagenes/${claveProd}?v=`),
   `el catálogo muestra la fotografía de ${prod.name}`);
await p.goto(BASE + `/productos/${prod.slug}`, { waitUntil: "load" });
ok(((await srcDe(p.locator(`[data-imagen-hueco="${claveProd}"]`))) || "").startsWith(`/imagenes/${claveProd}?v=`),
   "y la cabecera de su ficha, la misma");

// La franja de la portada: con fotografía, la animación deja su sitio.
await a.setInputFiles(`input[type=file][data-imagen="portada-llegada"]`, "seed/equipos/naviero.jpg");
await a.waitForSelector(`[data-hueco="portada-llegada"] [role=status]`, { timeout: 15000 });
await p.goto(BASE + "/", { waitUntil: "load" });
ok(await p.locator('[data-imagen-hueco="portada-llegada"] img').count() === 1 && await p.locator(ESCENA).count() === 0,
   "la franja de la portada admite fotografía en lugar del autotanque");

// Quitarla devuelve la ilustración, en todas.
for (const clave of [CLAVE, sectorNav, claveProd, "portada-llegada"]) {
  const tarjeta = a.locator(`[data-hueco="${clave}"]`);
  await tarjeta.getByRole("button", { name: "Quitar" }).click();
  await tarjeta.getByRole("button", { name: "Sí, quitarla" }).click();
  await a.waitForSelector(`[data-hueco="${clave}"] [data-tipo-imagen="dibujo"]`, { timeout: 10000 });
}
ok(db.prepare(`SELECT COUNT(*) n FROM equipment_photos WHERE key IN (?, ?, ?, ?)`).get(CLAVE, sectorNav, claveProd, "portada-llegada").n === 0,
   "quitarlas las borra de la base");
ok(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action = 'imagen.retirada' AND entity_id IN (?, ?, ?, ?)")
     .get(CLAVE, sectorNav, claveProd, "portada-llegada").n === 4, "y cada retirada queda en la bitácora");

await p.goto(BASE + "/", { waitUntil: "load" });
ok(await tarjetaSinFoto.locator("img").count() === 0 &&
   await tarjetaSinFoto.locator("svg[role='img']").count() === 1 &&
   await tarjetaSector.locator('svg[role="img"]').count() === 1 &&
   await p.locator(ESCENA).count() === 1,
   "y la portada vuelve a sus dibujos, autotanque incluido");

// La dirección de antes lleva a la carpeta de los equipos.
await a.goto(BASE + "/admin/equipos", { waitUntil: "load" });
ok(a.url().endsWith("/admin/imagenes?carpeta=equipos") &&
   await a.locator("[data-carpeta]").count() === 1 && await a.locator("[data-carpeta=equipos]").count() === 1,
   "«Fotos de equipos» lleva a su carpeta");

// Un empleado no cambia las imágenes del sitio, y su menú no tiene administración.
const ctxEmpleado = await navegador.newContext();
const e = await ctxEmpleado.newPage();
await entrarAlPortal(e, BASE, "soporte@distrisel.com.ec", "Soporte2026!");
await e.waitForTimeout(900);
await e.goto(BASE + "/portal/tickets", { waitUntil: "load" });
const enlacesEmpleado = await e.locator("aside").first().locator("nav a").evaluateAll((as) => as.map((x) => x.getAttribute("href")));
ok(enlacesEmpleado.length > 0 && !enlacesEmpleado.some((h) => h.startsWith("/admin")) &&
   (await e.locator("aside nav").first().getAttribute("aria-label")) === "Portal interno",
   "el menú de un empleado sigue siendo el del portal, sin administración");
await e.goto(BASE + "/admin/imagenes", { waitUntil: "load" });
ok(!e.url().includes("/admin/imagenes"), `un empleado no entra (${e.url().replace(BASE, "")})`);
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
