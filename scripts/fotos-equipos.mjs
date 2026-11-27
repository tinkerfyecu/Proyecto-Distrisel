/**
 * Prepara las fotografías de los equipos a partir de los originales.
 *
 * Deje los archivos en `fotos-origen/` con el nombre del equipo —`caldera.jpg`,
 * `naviero.png`, `portada.jpg`…— y ejecute:
 *
 *     node scripts/fotos-equipos.mjs
 *
 * De cada original salen tres cosas: el recorte 16:9 en `seed/equipos/`, que es
 * lo que carga la semilla y lo que devuelve `npm run db:reset`; el mismo
 * recorte metido en la base de datos, que es de donde las sirve la plataforma,
 * para verlo sin reiniciar nada; y una versión pequeña en base64 para la
 * demostración, que es un solo archivo y no puede pedir imágenes a ningún
 * servidor.
 *
 * Este comando es para cargar varias de golpe. Una a una se cambian mejor desde
 * `/admin/imagenes` (carpeta «Equipos que abastecemos»), sin tocar el repositorio.
 *
 * El recorte es «cubrir»: se llena el marco y se recorta lo que sobra, centrado.
 * Si una foto importante queda mal encuadrada, recórtela usted antes.
 *
 * Requiere playwright (ver «Verificación» en el README). El trabajo lo hace Chromium porque el
 * proyecto ya lo trae para los recorridos y así no se añade una dependencia de
 * imágenes solo para esto.
 */
import { chromium } from "playwright";
import { readdirSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const RAIZ = new URL("..", import.meta.url).pathname;
const ORIGEN = path.join(RAIZ, "fotos-origen");
const DESTINO = path.join(RAIZ, "seed", "equipos");

/** Los equipos de la portada, con la misma clave que usa su icono. */
const CLAVES = [
  "caldera", "industrial", "agricola",
  "naviero", "pesquero", "electrica",
  "portada", // la fotografía grande del hero, si algún día la hay
];

const GRANDE = { ancho: 1200, alto: 675, calidad: 0.82 };
// La demostración viaja en un solo archivo: cada foto va incrustada, así que
// pesa lo que pese el HTML. A 640 de ancho una foto ronda los 40 KB.
const CHICA = { ancho: 640, alto: 360, calidad: 0.68 };

if (!existsSync(ORIGEN)) {
  console.log(`No hay carpeta ${path.relative(RAIZ, ORIGEN)}/ — nada que preparar.`);
  console.log("Cree la carpeta y deje dentro, por ejemplo, caldera.jpg o naviero.png.");
  process.exit(0);
}

const originales = new Map();
for (const archivo of readdirSync(ORIGEN)) {
  const clave = path.parse(archivo).name.toLowerCase();
  if (!CLAVES.includes(clave)) {
    console.log(`  · se ignora ${archivo}: no es el nombre de ningún equipo`);
    continue;
  }
  if (!/\.(jpe?g|png|webp|avif)$/i.test(archivo)) continue;
  originales.set(clave, path.join(ORIGEN, archivo));
}

if (originales.size === 0) {
  console.log("No hay fotografías reconocibles. Nombres válidos:", CLAVES.join(", "));
  process.exit(0);
}

mkdirSync(DESTINO, { recursive: true });

const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const pagina = await navegador.newPage();

/** El archivo como `data:`, que es lo único que la página carga sin permisos
    especiales: un `file://` desde una página en blanco lo bloquea Chromium. */
function comoDato(archivo) {
  const ext = path.extname(archivo).toLowerCase();
  const tipo = ext === ".png" ? "image/png"
    : ext === ".webp" ? "image/webp"
    : ext === ".avif" ? "image/avif"
    : "image/jpeg";
  return `data:${tipo};base64,${readFileSync(archivo).toString("base64")}`;
}

/** Recorta «cubriendo» el marco y devuelve el JPEG en base64. */
async function recortar(archivo, { ancho, alto, calidad }) {
  return pagina.evaluate(
    async ([src, w, h, q]) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const lienzo = document.createElement("canvas");
      lienzo.width = w;
      lienzo.height = h;
      const ctx = lienzo.getContext("2d");
      // Cubrir: la escala la manda el lado que se queda corto.
      const escala = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      const dw = img.naturalWidth * escala;
      const dh = img.naturalHeight * escala;
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      return lienzo.toDataURL("image/jpeg", q);
    },
    [comoDato(archivo), ancho, alto, calidad],
  );
}

const paraLaDemo = {};
const rechazadas = [];
for (const [clave, archivo] of [...originales].sort()) {
  try {
    const grande = await recortar(archivo, GRANDE);
    const bytes = Buffer.from(grande.split(",")[1], "base64");
    writeFileSync(path.join(DESTINO, `${clave}.jpg`), bytes);

    paraLaDemo[clave] = await recortar(archivo, CHICA);
    const kb = (bytes.length / 1024).toFixed(0);
    const kbDemo = (paraLaDemo[clave].length / 1365).toFixed(0);
    console.log(`  ✓ ${clave}: seed/equipos/${clave}.jpg (${kb} KB) · demostración ${kbDemo} KB`);
  } catch (e) {
    // Un archivo ilegible —descarga a medias, extensión que no corresponde al
    // contenido— no puede tumbar la preparación de los demás.
    rechazadas.push(`${path.basename(archivo)}: ${String(e.message || e).split("\n")[0]}`);
    console.log(`  ✗ ${clave}: no se pudo leer ${path.basename(archivo)}`);
  }
}

await navegador.close();

const claves = Object.keys(paraLaDemo).sort();

/* Y a la base, que es de donde las sirve la plataforma: así se ven sin esperar
   al próximo `npm run db:reset`. Si la base todavía no existe, no pasa nada: la
   semilla las cargará desde `seed/equipos/`. */
const rutaBase = path.resolve(RAIZ, process.env.DATABASE_PATH || "data/distrisel.db");
if (existsSync(rutaBase)) {
  const base = new Database(rutaBase);
  const guardar = base.prepare(
    `INSERT INTO equipment_photos (key, mime, bytes, updated_at, updated_by)
     VALUES (?, 'image/jpeg', ?, datetime('now'), 'semilla')
     ON CONFLICT(key) DO UPDATE SET
       mime = excluded.mime, bytes = excluded.bytes,
       updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
  );
  for (const clave of claves) {
    guardar.run(clave, readFileSync(path.join(DESTINO, `${clave}.jpg`)));
  }
  base.close();
  console.log(`  ·  cargadas en ${path.relative(RAIZ, rutaBase)}`);
}

writeFileSync(
  path.join(RAIZ, "demo", "fotos.mjs"),
  `/* Generado por scripts/fotos-equipos.mjs — no se edita a mano.\n` +
    `   La demostración es un solo archivo: las fotos van incrustadas. */\n\n` +
    `export const FOTOS = ${JSON.stringify(paraLaDemo, null, 1)};\n`,
);

if (rechazadas.length) {
  console.log("\nSin usar:");
  for (const r of rechazadas) console.log("  ·", r);
}
console.log(`\nListo: ${claves.length} fotografía(s).`);
console.log("Recompile la plataforma y la demostración para verlas.");
