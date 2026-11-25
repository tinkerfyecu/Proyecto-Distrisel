/**
 * Inyecta los datos de demostración en la plantilla y emite el artefacto.
 *
 * Dos variantes, porque no se puede tener las dos cosas a la vez:
 *
 *   node build.mjs            → versión pública, sin IA. Se puede compartir con
 *                               enlace abierto. El asistente responde con la
 *                               base de preguntas y deriva a un ticket real.
 *   node build.mjs --con-ia   → versión con el asistente de IA. Solo se puede
 *                               compartir con personas concretas: una página
 *                               que pide la capacidad de IA no admite enlace
 *                               público.
 *
 * En la versión pública no basta con no declarar la capacidad: hay que quitar
 * también la llamada, para que la página no la mencione siquiera.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { DATA, DESTACADOS_PORTADA, SECTORES_CATALOGO } from "./data.mjs";

/* El generador de códigos QR es el mismo del sitio: se le quitan los tipos y
   los `export`, y se incrusta tal cual. Así la demostración dibuja exactamente
   el mismo QR que la plataforma, sin depender de nada externo. */
const QR = stripTypeScriptTypes(
  readFileSync(new URL("../src/lib/qr.ts", import.meta.url), "utf8"),
).replace(/^export /gm, "");

/* Las barreras del asistente —la de temas y la de salida— también son las del
   sitio, sin copiar: se incrustan los mismos archivos, sin tipos ni `export`,
   dentro de un ámbito propio para que sus nombres no choquen con los de la
   página. Lo que se arregle en la plataforma queda arreglado aquí. */
const sinTipos = (ruta) =>
  stripTypeScriptTypes(readFileSync(new URL(ruta, import.meta.url), "utf8"))
    .replace(/^import .*$/gm, "")
    .replace(/^export /gm, "");
const ASISTENTE = `const ASISTENTE = (() => {
${sinTipos("../src/lib/asistente/tema.ts")}
${sinTipos("../src/lib/asistente/salida.ts")}
${sinTipos("../src/lib/asistente/intencion.ts")}
return { evaluarMensaje, problemaEnFrase, partirEnFrases, respuestaSegura, RESPUESTA_AJENA, RESPUESTA_INYECCION,
  quiereSerCliente, PREGUNTA_SER_CLIENTE };
})();`;

/* Las sugerencias de la mesa de ayuda y los canales, también los del sitio. En
   su propio ámbito —repiten nombres de ayuda como `sinTildes`— y tomando de las
   barreras las dos funciones que usan. */
const MESA = `const MESA = (() => {
const { partirEnFrases, problemaEnFrase } = ASISTENTE;
${sinTipos("../src/lib/mesa/similares.ts")}
${sinTipos("../src/lib/mesa/canales.ts")}
return { sugerirRespuestas, generalizar, personalizar, CANALES, canalDe };
})();`;

/* Las fotografías de los equipos las genera `scripts/fotos-equipos.mjs` y no se
   versionan: si no están, cada tarjeta se queda con su ilustración. */
const FOTOS = existsSync(new URL("fotos.mjs", import.meta.url))
  ? (await import("./fotos.mjs")).FOTOS
  : {};

const conIA = process.argv.includes("--con-ia");
const dir = new URL(".", import.meta.url).pathname;
let plantilla = readFileSync(dir + "page.html", "utf8");

if (!conIA) {
  const ini = plantilla.indexOf("/*__IA_INICIO__*/");
  const fin = plantilla.indexOf("/*__IA_FIN__*/");
  if (ini === -1 || fin === -1) throw new Error("Faltan los marcadores del bloque de IA");
  plantilla =
    plantilla.slice(0, ini) +
    "sampleNS = null;   // versión pública: sin IA, para poder compartirla" +
    plantilla.slice(fin + "/*__IA_FIN__*/".length);
} else {
  plantilla = plantilla.replace("/*__IA_INICIO__*/", "").replace("/*__IA_FIN__*/", "");
}

// La marca de la revisión del catálogo: un navegador que guardó la demostración
// antes empieza de nuevo (ver `cargar()` en page.html).
// La de la mesa de ayuda, igual: quien la guardó antes tenía «Mensajes web» y
// tickets sin canal.
const semilla = { ...DATA, chats: [], catalogo_revision: "2026-11", mesa_revision: "2026-11-25" };
if (!plantilla.includes("/*__QR__*/")) throw new Error("Falta el marcador /*__QR__*/");
if (!plantilla.includes("/*__ASISTENTE__*/")) throw new Error("Falta el marcador /*__ASISTENTE__*/");
if (!plantilla.includes("/*__MESA__*/")) throw new Error("Falta el marcador /*__MESA__*/");
if (!plantilla.includes("__SEMILLA__")) throw new Error("Falta el marcador __SEMILLA__");
if (!plantilla.includes("__FOTOS__")) throw new Error("Falta el marcador __FOTOS__");
if (!plantilla.includes("__CATALOGO__")) throw new Error("Falta el marcador __CATALOGO__");
const salida = plantilla
  .replace("/*__QR__*/", () => QR)
  .replace("/*__ASISTENTE__*/", () => ASISTENTE)
  .replace("/*__MESA__*/", () => MESA)
  .replace("__FOTOS__", JSON.stringify(FOTOS))
  // Los sectores y las tres líneas de la portada no son datos que se editen en
  // la demostración: van aparte de la semilla, que se guarda en el navegador.
  .replace("__CATALOGO__", JSON.stringify({ sectores: SECTORES_CATALOGO, destacados: DESTACADOS_PORTADA }))
  .replace("__SEMILLA__", JSON.stringify(semilla));

// Comprobación dura: la versión pública no puede nombrar la capacidad, o el
// artefacto se marca como «usa Claude» y pierde el enlace abierto.
if (!conIA && /claude\s*\.\s*use|window\.claude/.test(salida)) {
  throw new Error("La versión pública todavía menciona la capacidad de IA");
}

const destino = dir + "distrisel-demo.html";
writeFileSync(destino, salida);
console.log(
  `Escrito ${destino} (${(salida.length / 1024).toFixed(1)} KB) — ` +
    (conIA ? "con asistente de IA, no compartible con enlace abierto" : "versión pública, compartible"),
);
console.log("Datos:", Object.entries(semilla).map(([k, v]) => `${k}=${Array.isArray(v) ? v.length : 1}`).join(" "));
