/**
 * El vigía: comprueba la plataforma desde fuera y avisa si deja de contestar.
 *
 *   node scripts/vigia.mjs          cada VIGIA_SEGUNDOS (60), para siempre: el servicio «vigia»
 *   node scripts/vigia.mjs una      una comprobación y sale (0 si contesta)
 *
 * La plataforma vigila lo demás —base, copias, correo, Listo Soft…— y avisa ella
 * misma; pero si es ella la que cae, no puede avisar de nada. Por eso corre
 * aparte, en su propio contenedor con la misma imagen, y lleva los incidentes y
 * los avisos con las mismas reglas y la misma cola (`src/lib/estado/`): la clave
 * única de cada aviso y el «tomarlo antes de enviarlo» impiden que los dos
 * manden el mismo.
 *
 * Pregunta a /api/salud, que contesta solo si la plataforma está viva y su base
 * responde. Un fallo suelto —un reinicio al actualizar dura unos segundos— no
 * avisa: hacen falta VIGIA_FALLOS (3) seguidos. Lento (más de 5 s) cuenta como
 * degradado.
 *
 * Variables: VIGIA_URL (http://distrisel:3000/api/salud), VIGIA_SEGUNDOS,
 * VIGIA_FALLOS, DATABASE_PATH, NEXT_PUBLIC_SITE_URL (para el enlace del aviso) y
 * las del correo y WhatsApp de las alertas, las mismas que la plataforma.
 */
import { existsSync } from "node:fs";
import Database from "better-sqlite3";
import { aplicarEstado, anotarLlamada, enviarAvisosPendientes, filaServicio } from "../src/lib/estado/cola-alertas.ts";
import { configuracionAlertas } from "../src/lib/estado/envio-alertas.ts";

const URL_SALUD = process.env.VIGIA_URL || "http://distrisel:3000/api/salud";
const SEGUNDOS = Math.max(1, Number(process.env.VIGIA_SEGUNDOS) || 60);
const FALLOS = Math.max(1, Number(process.env.VIGIA_FALLOS) || 3);
const RUTA = process.env.DATABASE_PATH || "data/distrisel.db";
const SITIO = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.distrisel.com").replace(/\/$/, "");
const LENTO_MS = 5000;

/**
 * La base se abre en cada vuelta y se cierra al acabarla. Abierta todo el rato,
 * al restaurar una copia —que sustituye el archivo— el vigía seguiría
 * escribiendo en el archivo viejo, ya borrado, y no vería nunca la base nueva.
 * La crea la plataforma al arrancar: hasta entonces no hay dónde anotar.
 */
const abrirBase = () => (existsSync(RUTA) ? new Database(RUTA, { timeout: 5000 }) : null);

function esperaMinutos(d) {
  const fila = d.prepare("SELECT value FROM settings WHERE key = 'alertas_espera_minutos'").get();
  const n = Number(fila?.value ?? 30);
  return Number.isInteger(n) && n >= 5 && n <= 1440 ? n : 30;
}

async function comprobar() {
  const inicio = Date.now();
  try {
    const r = await fetch(URL_SALUD, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
    const cuerpo = await r.json().catch(() => ({}));
    if (!r.ok || cuerpo.ok !== true) return { ok: false, error: `contestó ${r.status}`, ms: Date.now() - inicio };
    return { ok: true, ms: Date.now() - inicio };
  } catch (e) {
    return { ok: false, error: e.name === "TimeoutError" ? "no contestó en 10 s" : `no se pudo conectar (${e.cause?.code ?? e.message})`, ms: Date.now() - inicio };
  }
}

async function vuelta() {
  const r = await comprobar();
  const d = abrirBase();
  if (!d) return r;
  try {
    anotarLlamada(d, "plataforma", r.ok, r.error);
    const f = filaServicio(d, "plataforma");
    const fallos = f?.fallos_seguidos ?? 0;
    const estado = fallos >= FALLOS ? "no_disponible" : r.ok && r.ms > LENTO_MS ? "degradado" : "operativo";
    const detalle =
      estado === "no_disponible" ? `No contesta desde hace ${fallos} comprobaciones: ${r.error}`
        : estado === "degradado" ? `Contesta, pero tarda ${(r.ms / 1000).toFixed(1)} s`
          : fallos > 0 ? `Un fallo suelto (${r.error}); todavía no se avisa`
            : "Contesta con normalidad";
    const config = configuracionAlertas();
    const aviso = aplicarEstado(d, { servicio: "plataforma", nombre: "Plataforma web", estado, detalle, avisable: true },
      { esperaMinutos: esperaMinutos(d) }, config);
    if (aviso) {
      // En la campana también, como los demás incidentes: se verá al volver.
      const titulo = aviso === "recuperacion" ? "La plataforma web se recuperó" : "La plataforma web no contesta";
      const meter = d.prepare("INSERT INTO notificaciones (user_id, evento, titulo, cuerpo, enlace) VALUES (?, ?, ?, ?, '/admin/estado')");
      for (const a of d.prepare("SELECT id FROM users WHERE role = 'admin' AND status = 'active'").all()) {
        meter.run(a.id, `estado_${aviso}`, titulo, detalle);
      }
      console.log(`[vigía] ${new Date().toISOString()} ${titulo}: ${detalle}`);
    }
    await enviarAvisosPendientes(d, config, SITIO);
  } catch (e) {
    // La base ocupada o a medio migrar: se vuelve a intentar en la siguiente vuelta.
    console.error(`[vigía] no se pudo anotar: ${e.message}`);
  } finally {
    d.close();
  }
  return r;
}

if (process.argv[2] === "una") {
  const r = await vuelta();
  console.log(r.ok ? `Contesta (${r.ms} ms).` : `No contesta: ${r.error}.`);
  process.exit(r.ok ? 0 : 1);
}

console.log(`[vigía] comprobando ${URL_SALUD} cada ${SEGUNDOS} s; se avisa tras ${FALLOS} fallos seguidos.`);
let parar = false;
for (const senal of ["SIGTERM", "SIGINT"]) process.on(senal, () => { parar = true; process.exit(0); });
while (!parar) {
  await vuelta();
  await new Promise((r) => setTimeout(r, SEGUNDOS * 1000));
}
