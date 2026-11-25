import "server-only";
import { db } from "../db";

/** Fotografías de los equipos, guardadas en la base. */

/* ---------------------------------------- fotografías de los equipos -- */

export interface FotoEquipo {
  key: string;
  mime: string;
  bytes: Buffer;
  updated_at: string;
  updated_by: string;
}

/**
 * Las claves de los equipos que hoy tienen fotografía.
 *
 * La portada la consulta en cada visita, así que cambiar una foto desde
 * administración se ve sin recompilar nada. Devuelve también cuándo cambió cada
 * una, que es lo que va en la dirección de la imagen para que el navegador no
 * siga enseñando la anterior.
 */
export function listarFotosEquipos(): Map<string, string> {
  const filas = db
    .prepare("SELECT key, updated_at FROM equipment_photos")
    .all() as { key: string; updated_at: string }[];
  return new Map(filas.map((f) => [f.key, f.updated_at]));
}

export function getFotoEquipo(key: string): FotoEquipo | null {
  return (
    (db.prepare("SELECT * FROM equipment_photos WHERE key = ?").get(key) as
      | FotoEquipo
      | undefined) ?? null
  );
}

/** Guarda —o reemplaza— la fotografía de un equipo. */
export function guardarFotoEquipo(
  key: string,
  mime: string,
  bytes: Buffer,
  actor: string,
): void {
  db.prepare(
    `INSERT INTO equipment_photos (key, mime, bytes, updated_at, updated_by)
     VALUES (?, ?, ?, datetime('now'), ?)
     ON CONFLICT(key) DO UPDATE SET
       mime = excluded.mime,
       bytes = excluded.bytes,
       updated_at = excluded.updated_at,
       updated_by = excluded.updated_by`,
  ).run(key, mime, bytes, actor);
}

/** Retira la fotografía: el equipo vuelve a mostrar su ilustración. */
export function borrarFotoEquipo(key: string): boolean {
  return db.prepare("DELETE FROM equipment_photos WHERE key = ?").run(key).changes > 0;
}
