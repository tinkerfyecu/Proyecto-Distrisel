/**
 * Siembra el contenido de Distrisel —catálogo, preguntas frecuentes, ajustes,
 * respuestas predefinidas y fotografías de los equipos— en una base ya creada.
 *
 * Lo usan las dos siembras: la de lanzamiento (`produccion.mjs`), que no siembra
 * nada más, y la de demostración (`seed.ts`), que añade encima las cuentas, los
 * pedidos y los tickets de muestra. Así el contenido sale de un solo sitio y la
 * base de lanzamiento no ve nunca un dato de muestra, ni siquiera de paso.
 *
 * Cada función recibe la conexión (better-sqlite3) y no abre ninguna transacción:
 * la pone quien llama, para sembrar todo o nada.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PRODUCTOS_INICIALES } from "../src/lib/catalogo-inicial.ts";
import { PREDEFINIDAS_INICIALES } from "../src/lib/mesa/predefinidas-iniciales.ts";
import { AJUSTES_INICIALES, PREGUNTAS_INICIALES } from "../src/lib/contenido-inicial.ts";

export function sembrarProductos(db) {
  const meter = db.prepare(`
    INSERT INTO products
      (slug, name, tagline, category, summary, characteristics, uses, specs,
       sectors, unit, price_ref, min_order, accent, active, sort_order, sector, hoja_seguridad)
    VALUES
      (@slug, @name, @tagline, @category, @summary, @characteristics, @uses, @specs,
       @sectors, @unit, @price_ref, @min_order, @accent, 1, @sort_order, @sector, @hoja_seguridad)
  `);
  for (const p of PRODUCTOS_INICIALES) {
    meter.run({ ...p, specs: JSON.stringify(p.specs), sectors: JSON.stringify(p.sectors), price_ref: null });
  }
  return PRODUCTOS_INICIALES.length;
}

export function sembrarPreguntas(db) {
  const meter = db.prepare(
    `INSERT INTO faqs (question, answer, category, sort_order, active)
     VALUES (?, ?, ?, ?, 1)`,
  );
  PREGUNTAS_INICIALES.forEach((f, i) => meter.run(f.question, f.answer, f.category, (i + 1) * 10));
  return PREGUNTAS_INICIALES.length;
}

export function sembrarAjustes(db) {
  const meter = db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  );
  for (const [clave, valor] of Object.entries(AJUSTES_INICIALES)) meter.run(clave, valor);
  return Object.keys(AJUSTES_INICIALES).length;
}

/**
 * `conUsos`: la demostración enseña la lista ordenada por uso y trae cifras
 * inventadas; una base de verdad empieza a cero.
 *
 * @param {import("better-sqlite3").Database} db
 * @param {{ creadaPor?: number | null; conUsos?: boolean }} [opciones]
 */
export function sembrarPredefinidas(db, { creadaPor = null, conUsos = false } = {}) {
  const meter = db.prepare(
    "INSERT INTO respuestas_predefinidas (titulo, cuerpo, creada_por, usos) VALUES (?, ?, ?, ?)",
  );
  for (const { titulo, cuerpo, usos } of PREDEFINIDAS_INICIALES) {
    meter.run(titulo, cuerpo, creadaPor, conUsos ? usos : 0);
  }
  return PREDEFINIDAS_INICIALES.length;
}

/**
 * Las fotografías que vienen con el repositorio (`seed/equipos/*.jpg`). Van a la
 * base porque es de ahí de donde las sirve la plataforma —una subida desde
 * administración no estaría en `public/`—.
 */
export function sembrarFotos(db, carpeta = path.resolve(process.cwd(), "seed", "equipos")) {
  if (!existsSync(carpeta)) return 0;
  const guardar = db.prepare(
    `INSERT INTO equipment_photos (key, mime, bytes, updated_by)
     VALUES (?, 'image/jpeg', ?, 'semilla')
     ON CONFLICT(key) DO NOTHING`,
  );
  let n = 0;
  for (const archivo of readdirSync(carpeta)) {
    if (!archivo.endsWith(".jpg")) continue;
    if (guardar.run(path.parse(archivo).name, readFileSync(path.join(carpeta, archivo))).changes) n++;
  }
  return n;
}
