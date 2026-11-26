/**
 * Cómo se encuentra y cómo se comparte el sitio, contra el servidor real.
 *
 * Cubre lo que solo se ve desde fuera: el `robots.txt`, el `sitemap.xml`, las
 * direcciones canónicas y la tarjeta que aparece al pegar un enlace en
 * WhatsApp o en LinkedIn. Son las piezas que nadie mira durante una
 * demostración y que se rompen en silencio —una etiqueta de más en una página
 * basta para que la ficha de un producto se comparta sin imagen—.
 *
 *     node scripts/prueba-difusion.mjs
 *
 * Requiere el servidor en marcha (BASE, por defecto http://localhost:3100) y
 * playwright.
 */
import { chromium } from "playwright";
import Database from "better-sqlite3";
import { execFileSync } from "node:child_process";

const BASE = process.env.BASE || "http://localhost:3100";
const db = new Database(process.env.DB || "data/distrisel.db", { readonly: true });

const fallos = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };

/* --------------------------------------------------------------- robots --- */
console.log("\nrobots.txt");

const rRobots = await fetch(`${BASE}/robots.txt`);
ok(rRobots.status === 200, `responde (${rRobots.status})`);
ok((rRobots.headers.get("content-type") || "").includes("text/plain"), "se sirve como texto");

const robots = await rRobots.text();
ok(/^User-Agent:\s*\*/im.test(robots), "se dirige a todos los rastreadores");
ok(/^Allow:\s*\/$/im.test(robots), "permite el sitio público");

for (const ruta of ["/cuenta/", "/portal/", "/admin/", "/api/", "/sin-permiso", "/cotizacion/", "/seguimiento/"]) {
  ok(new RegExp(`^Disallow:\\s*${ruta.replace(/\//g, "\\/")}$`, "im").test(robots),
     `no ofrece a los buscadores ${ruta}`);
}

const host = (robots.match(/^Host:\s*(\S+)$/im) || [])[1];
ok(Boolean(host && /^https?:\/\//.test(host)), `declara el dominio del sitio (${host})`);
ok(robots.includes(`Sitemap: ${host}/sitemap.xml`), "anuncia el mapa del sitio con dirección absoluta");

/* -------------------------------------------------------------- sitemap --- */
console.log("\nsitemap.xml");

const rMapa = await fetch(`${BASE}/sitemap.xml`);
ok(rMapa.status === 200, `responde (${rMapa.status})`);
ok((rMapa.headers.get("content-type") || "").includes("xml"), "se sirve como XML");

const mapa = await rMapa.text();
ok(mapa.startsWith('<?xml version="1.0" encoding="UTF-8"?>'), "es un XML bien formado");

const locs = [...mapa.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
ok(locs.length > 0 && locs.every((u) => u.startsWith(host)), "todas las direcciones son absolutas");
ok(new Set(locs).size === locs.length, "sin direcciones repetidas");

for (const ruta of ["", "/productos", "/servicios", "/contacto", "/nosotros",
                    "/preguntas-frecuentes", "/registro", "/politica-de-datos", "/solicitar-cotizacion"]) {
  ok(locs.includes(`${host}${ruta}`), `incluye ${ruta || "la portada"}`);
}

// El catálogo sale de la base: lo que esté activo tiene que estar en el mapa.
const activos = db.prepare("SELECT slug FROM products WHERE active = 1").all().map((p) => p.slug);
ok(activos.length > 0, `hay catálogo que publicar (${activos.length} productos)`);
ok(activos.every((slug) => locs.includes(`${host}/productos/${slug}`)),
   "incluye la ficha de cada producto activo");

const inactivos = db.prepare("SELECT slug FROM products WHERE active = 0").all().map((p) => p.slug);
ok(inactivos.every((slug) => !locs.includes(`${host}/productos/${slug}`)),
   `no publica los productos retirados (${inactivos.length})`);

ok(!locs.some((u) => /\/(cuenta|portal|admin|api|sin-permiso|cotizacion|seguimiento)(\/|$)/.test(u)),
   "no filtra ninguna ruta con sesión ni ningún enlace privado");

const fechas = [...mapa.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]);
ok(fechas.length >= activos.length, "las fichas traen fecha de última modificación");
ok(fechas.every((f) => !Number.isNaN(Date.parse(f))), "y todas son fechas válidas");

/* ------------------------------------------------- la dirección del sitio --- */
console.log("\nLa dirección del sitio");

// Render publica RENDER_EXTERNAL_URL en cada servicio: la plataforma desplegada
// tiene que acertar su propia dirección sin que nadie configure nada.
const leerSiteUrl = (env) =>
  execFileSync(process.execPath,
    ["--experimental-strip-types", "--input-type=module", "-e",
     'import { SITE_URL } from "./src/lib/site-url.ts"; console.log(SITE_URL);'],
    { env: { ...process.env, NEXT_PUBLIC_SITE_URL: "", RENDER_EXTERNAL_URL: "", ...env },
      encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

ok(leerSiteUrl({ RENDER_EXTERNAL_URL: "https://distrisel.onrender.com" })
     === "https://distrisel.onrender.com",
   "en Render se toma la dirección que asigna la plataforma");
ok(leerSiteUrl({ NEXT_PUBLIC_SITE_URL: "https://www.distrisel.com.ec/" })
     === "https://www.distrisel.com.ec",
   "una dirección configurada a mano manda sobre esa, y se limpia la barra final");
ok(leerSiteUrl({ NEXT_PUBLIC_SITE_URL: "no es una dirección" }) === "https://www.distrisel.com",
   "un valor inservible cae en el dominio de la empresa en vez de romper el sitio");

/* ------------------------------------------- la tarjeta del enlace --- */
console.log("\nLa tarjeta que se ve al compartir");

const rImagen = await fetch(`${BASE}/opengraph-image.jpg`);
ok(rImagen.status === 200, `la imagen responde (${rImagen.status})`);
ok((rImagen.headers.get("content-type") || "").includes("image/jpeg"), "es un JPEG");

const bytes = (await rImagen.arrayBuffer()).byteLength;
ok(bytes < 300 * 1024, `pesa poco para el previsualizador (${(bytes / 1024).toFixed(0)} KB < 300 KB)`);

const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const ctx = await navegador.newContext({ viewport: { width: 1280, height: 900 } });
const p = await ctx.newPage();

const medida = await p.evaluate(async (url) => {
  const img = new Image();
  img.src = url;
  await img.decode();
  return { w: img.naturalWidth, h: img.naturalHeight };
}, `${BASE}/opengraph-image.jpg`).catch(() => ({ w: 0, h: 0 }));
ok(medida.w === 1200 && medida.h === 630, `mide lo que esperan las redes (${medida.w}×${medida.h})`);

const meta = async (ruta) => {
  await p.goto(BASE + ruta, { waitUntil: "domcontentloaded" });
  return p.evaluate(() => {
    const c = (sel) => document.querySelector(sel)?.getAttribute("content") ?? null;
    return {
      canonica: document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? null,
      imagen: c('meta[property="og:image"]'),
      ancho: c('meta[property="og:image:width"]'),
      alto: c('meta[property="og:image:height"]'),
      alt: c('meta[property="og:image:alt"]'),
      tarjeta: c('meta[name="twitter:card"]'),
      titulo: c('meta[property="og:title"]'),
      descripcion: c('meta[name="description"]'),
      sitio: c('meta[property="og:site_name"]'),
    };
  });
};

const portada = await meta("/");
ok(portada.imagen?.startsWith(`${host}/opengraph-image.jpg`), "la portada declara la imagen con dirección absoluta");
ok(portada.ancho === "1200" && portada.alto === "630", "declara el tamaño, para que se dibuje sin esperar a la descarga");
ok(Boolean(portada.alt && portada.alt.length > 40), "la imagen lleva texto alternativo");
ok(portada.tarjeta === "summary_large_image", "pide la tarjeta grande y no la miniatura");
ok(portada.canonica === host, "la portada declara su dirección canónica");

// Cada página pública tiene que declararse canónica en su propia dirección: una
// canónica heredada mandaría todas las páginas a la portada.
for (const ruta of ["/productos", "/servicios", "/nosotros", "/contacto",
                    "/preguntas-frecuentes", "/registro", "/politica-de-datos", "/ingresar"]) {
  const m = await meta(ruta);
  ok(m.canonica === `${host}${ruta}`, `${ruta} se declara canónica en su propia dirección`);
}

// La ficha de producto declara su propio Open Graph, y eso sustituye entero al
// de la raíz: si no repite la imagen, se comparte sin tarjeta.
const ficha = await meta(`/productos/${activos[0]}`);
ok(ficha.imagen?.startsWith(`${host}/opengraph-image.jpg`), "la ficha de producto conserva la imagen");
ok(ficha.sitio === "Distrisel", "y el nombre del sitio");
ok(ficha.titulo?.includes("Distrisel"), "su título nombra la marca");
ok(ficha.canonica === `${host}/productos/${activos[0]}`, "y su dirección canónica es la suya");
// Cortar por el carácter 180 partía la última palabra («…preparación de
// combusti»). Se comprueba contra el texto original: lo mostrado tiene que ser
// un prefijo suyo que termine justo donde acaba una palabra.
const completo = db.prepare("SELECT summary FROM products WHERE slug = ?")
  .get(activos[0]).summary.replace(/\s+/g, " ").trim();
const mostrado = (ficha.descripcion ?? "").replace(/…$/, "");
ok(completo.startsWith(mostrado), "la descripción es el principio del resumen del producto");
ok(completo.length === mostrado.length || /[\s.,;:]/.test(completo[mostrado.length]),
   `la descripción no corta una palabra por la mitad (…${mostrado.slice(-18)}|${completo.slice(mostrado.length, mostrado.length + 10)}…)`);
ok((ficha.descripcion ?? "").length <= 180, `la descripción cabe en lo que muestra un buscador (${(ficha.descripcion ?? "").length})`);

/* ------------------------------------------------- datos estructurados --- */
// Las etiquetas del <head> dicen de qué trata una página. Esto dice qué es la
// empresa y qué vende, que es lo que un buscador necesita para armar la ficha
// lateral y el bloque de resultados locales.
console.log("\nDatos estructurados");

/** Las fichas schema.org de una página, ya convertidas. */
async function fichas(ruta) {
  await p.goto(BASE + ruta, { waitUntil: "domcontentloaded" });
  const crudas = await p.locator('script[type="application/ld+json"]').allTextContents();
  return crudas.map((t) => JSON.parse(t));
}

const ajustes = Object.fromEntries(
  db.prepare("SELECT key, value FROM settings").all().map((r) => [r.key, r.value]),
);

const fichasPortada = await fichas("/");
const empresa = fichasPortada.find((f) => f["@type"] === "LocalBusiness");
ok(Boolean(empresa), `la portada se presenta como negocio local (${fichasPortada.map((f) => f["@type"]).join(", ") || "ninguna ficha"})`);
ok(empresa?.address?.streetAddress === ajustes.address,
   "con la dirección que está en los ajustes, no escrita aparte");
ok(empresa?.telephone && ajustes.phone_pbx.startsWith(empresa.telephone),
   `y el teléfono de los ajustes (${empresa?.telephone})`);
ok(Number(empresa?.geo?.latitude) === Number(ajustes.map_lat) &&
   Number(empresa?.geo?.longitude) === Number(ajustes.map_lng),
   "con las coordenadas del mapa, que es lo que la pone en el bloque local");
ok(empresa?.openingHoursSpecification?.[0]?.opens === "08:00" &&
   empresa?.openingHoursSpecification?.[0]?.closes === "17:00",
   `y el horario leído de los ajustes (${empresa?.openingHoursSpecification?.[0]?.opens}–${empresa?.openingHoursSpecification?.[0]?.closes})`);
ok(empresa?.url?.startsWith("http") && !empresa.url.includes("localhost"),
   `con la dirección del sitio, no la de la máquina (${empresa?.url})`);

const unProducto = db.prepare("SELECT * FROM products WHERE active = 1 LIMIT 1").get();
const fichasProducto = await fichas(`/productos/${unProducto.slug}`);
const producto = fichasProducto.find((f) => f["@type"] === "Product");
const migas = fichasProducto.find((f) => f["@type"] === "BreadcrumbList");
ok(producto?.name === unProducto.name,
   `la ficha de producto se declara como tal (${producto?.name})`);
ok(producto?.description === unProducto.summary,
   "con el resumen del catálogo");
// Los precios del catálogo son referenciales —se cotizan por volumen—, así que
// publicarlos como oferta engañaría a quien busca y arriesga una penalización.
ok(!("offers" in (producto ?? {})),
   "y sin precio, porque los del catálogo son referenciales");
ok(migas?.itemListElement?.length === 3 &&
   migas.itemListElement[2].name === unProducto.name,
   "y lleva la ruta hasta ella, para que el resultado la muestre");

const preguntas = await fichas("/preguntas-frecuentes");
ok(preguntas.some((f) => f["@type"] === "FAQPage"),
   "las preguntas frecuentes siguen declarándose como tales");

await navegador.close();
db.close();

console.log(
  fallos.length === 0
    ? `\n${n}/${n} comprobaciones correctas`
    : `\n${n - fallos.length}/${n} — fallan:\n${fallos.map((f) => "  · " + f).join("\n")}`,
);
process.exit(fallos.length ? 1 : 0);
