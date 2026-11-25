/**
 * Dibuja la imagen que acompaña a un enlace compartido (Open Graph).
 *
 * Cuando alguien pega la dirección del sitio en WhatsApp, en LinkedIn o en un
 * correo, el previsualizador busca una imagen. Sin ella queda una tarjeta con
 * el título y nada más, que para una empresa es una primera impresión pobre.
 *
 * Se genera con Chromium en vez de declararla con `ImageResponse` de Next por
 * una razón concreta: el logotipo es un SVG con `textLength` y máscaras
 * caladas, y el motor de `ImageResponse` no dibuja ni una cosa ni la otra. Un
 * navegador de verdad sí, de modo que la tarjeta lleva el logotipo real y no
 * una aproximación.
 *
 * El PNG resultante se versiona —Next lo publica por convención de archivo y la
 * imagen de Docker copia `src/`, así que tiene que estar en el repositorio—. Se
 * vuelve a generar solo cuando cambie la marca:
 *
 *     node scripts/og-image.mjs
 *
 * Requiere playwright (`npm i --no-save playwright`). La tipografía sigue la
 * misma pila que el sitio: donde no esté Inter cae en la sans del sistema, y el
 * logotipo en una serif métricamente compatible con Times New Roman, que es
 * justo para lo que se le puso `textLength`.
 */
import { chromium } from "playwright";

const ANCHO = 1200;
const ALTO = 630;
const DESTINO = new URL("../src/app/opengraph-image.jpg", import.meta.url).pathname;

/* Tokens del tema oscuro (src/app/globals.css), con valores literales: esto se
   dibuja fuera de la aplicación y no hay variables CSS que heredar. */
const FONDO = "#070d1a";
const FONDO_2 = "#0a1f47";
const TINTA = "#e8eefb";
const TINTA_TENUE = "#9aabc7";
const ROJO = "#f0868c";
const AMBAR = "#f59e0b";

/* El mismo trazado de src/components/logo.tsx, con la tinta ya resuelta. */
const LOGO = `
<svg viewBox="35 50 985 262" width="620" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <mask id="disco">
      <rect width="1030" height="330" fill="black" />
      <circle cx="140" cy="165" r="100" fill="white" />
      <rect x="106" y="0" width="21" height="330" fill="black" />
      <rect x="0" y="152" width="260" height="25" fill="black" />
    </mask>
  </defs>
  <circle cx="140" cy="165" r="100" fill="${TINTA}" mask="url(#disco)" />
  <text x="200" y="278" font-family="Tinos, 'Liberation Serif', 'Times New Roman', Times, serif"
        font-weight="700" font-size="330" textLength="185"
        lengthAdjust="spacingAndGlyphs" fill="${TINTA}">D</text>
  <rect x="392" y="58" width="578" height="9" fill="${ROJO}" />
  <text x="398" y="122" font-family="Tinos, 'Liberation Serif', 'Times New Roman', Times, serif"
        font-weight="700" font-size="64" textLength="566"
        lengthAdjust="spacingAndGlyphs" fill="${ROJO}">COMERCIALIZADORA</text>
  <rect x="392" y="132" width="578" height="8" fill="${ROJO}" />
  <text x="392" y="278" font-family="Tinos, 'Liberation Serif', 'Times New Roman', Times, serif"
        font-weight="700" font-size="190" textLength="578"
        lengthAdjust="spacingAndGlyphs" fill="${TINTA}">ISTRISEL</text>
  <rect x="60" y="292" width="950" height="11" fill="${TINTA}" />
</svg>`;

const HTML = `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    width: ${ANCHO}px; height: ${ALTO}px; overflow: hidden;
    background:
      radial-gradient(1100px 620px at 78% 8%, rgb(37 120 235 / 0.28), transparent 62%),
      radial-gradient(760px 520px at 12% 104%, rgb(245 158 11 / 0.14), transparent 60%),
      linear-gradient(150deg, ${FONDO} 0%, ${FONDO_2} 100%);
    color: ${TINTA};
    font-family: Inter, 'Liberation Sans', Arial, Helvetica, sans-serif;
    display: flex; flex-direction: column; justify-content: space-between;
    /* Margen generoso: algunos previsualizadores recortan los bordes. */
    padding: 74px 86px 66px;
  }
  h1 { font-size: 52px; line-height: 1.1; font-weight: 700; letter-spacing: -0.02em; max-width: 24ch; }
  h1 em { font-style: normal; color: ${AMBAR}; }
  .pie { display: flex; align-items: flex-end; justify-content: space-between; gap: 40px; }
  .productos { display: flex; gap: 14px; flex-wrap: wrap; }
  .producto {
    font-size: 24px; font-weight: 600; letter-spacing: 0.01em;
    padding: 11px 20px; border-radius: 999px;
    border: 1px solid rgb(232 238 251 / 0.22); background: rgb(232 238 251 / 0.07);
  }
  .lugar { font-size: 24px; color: ${TINTA_TENUE}; text-align: right; line-height: 1.45; white-space: nowrap; }
  .lugar strong { display: block; color: ${TINTA}; font-weight: 600; }
</style></head><body>
  <div>${LOGO}</div>
  <h1>Combustible para el sector <em>industrial</em> y <em>naviero</em> nacional del Ecuador</h1>
  <div class="pie">
    <div class="productos">
      <span class="producto">Diesel 2</span>
      <span class="producto">Fuel Oil</span>
      <span class="producto">Diesel Naviero Nacional</span>
    </div>
    <div class="lugar"><strong>Guayaquil · Ecuador</strong>Asesoría técnica y despacho</div>
  </div>
</body></html>`;

const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const pagina = await navegador.newPage({
  viewport: { width: ANCHO, height: ALTO },
  deviceScaleFactor: 1,
});
await pagina.setContent(HTML, { waitUntil: "load" });
await pagina.evaluate(() => document.fonts.ready);
// JPEG y no PNG por el peso: el degradado ocupa 450 KB sin pérdida y unos 70
// con ella, sin diferencia visible. Algunos previsualizadores —WhatsApp entre
// ellos— se saltan las imágenes grandes, que es justo donde más se comparte.
await pagina.screenshot({ path: DESTINO, type: "jpeg", quality: 92 });
await navegador.close();

console.log(`Escrito ${DESTINO} (${ANCHO}×${ALTO})`);
