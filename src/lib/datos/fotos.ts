import "server-only";
import { db } from "../db";
import { direccionImagen } from "../imagenes";

/**
 * Las fotografías que sustituyen a las ilustraciones del sitio, guardadas en la
 * base. Qué huecos hay y en qué carpeta va cada uno lo dice `src/lib/imagenes.ts`.
 *
 * La tabla conserva el nombre de cuando solo guardaba los equipos de la portada
 * (`equipment_photos`): renombrarla obligaría a copiar los bytes de cada base ya
 * desplegada para no ganar nada.
 */

export interface ImagenGuardada {
  key: string;
  mime: string;
  bytes: Buffer;
  updated_at: string;
  updated_by: string;
  etiqueta: string | null;
  descripcion: string | null;
}

/** Lo que necesita una página para pintar la fotografía en vez del dibujo. */
export interface ImagenSitio {
  src: string;
  /** Texto alternativo; vacío si la imagen es decorativa. */
  alt: string;
  cambiada: string;
  cambiadaPor: string;
  etiqueta: string | null;
  descripcion: string | null;
}

/**
 * Las fotografías que hay hoy, por clave.
 *
 * Las páginas públicas la consultan en cada visita, así que cambiar una imagen
 * desde administración se ve sin recompilar nada. No lee los bytes.
 */
export function listarImagenesSitio(): Map<string, ImagenSitio> {
  const filas = db
    .prepare("SELECT key, updated_at, updated_by, etiqueta, descripcion FROM equipment_photos")
    .all() as Omit<ImagenGuardada, "mime" | "bytes">[];
  return new Map(
    filas.map((f) => [
      f.key,
      {
        src: direccionImagen(f.key, f.updated_at),
        alt: f.descripcion ?? "",
        cambiada: f.updated_at,
        cambiadaPor: f.updated_by,
        etiqueta: f.etiqueta,
        descripcion: f.descripcion,
      },
    ]),
  );
}

export function getImagenSitio(key: string): ImagenGuardada | null {
  return (
    (db.prepare("SELECT * FROM equipment_photos WHERE key = ?").get(key) as
      | ImagenGuardada
      | undefined) ?? null
  );
}

/**
 * Guarda —o reemplaza— la fotografía de un hueco. El nombre y la descripción que
 * ya tuviera se conservan: cambiar la foto de la caldera por otra mejor no tiene
 * por qué obligar a volver a escribirlos. `etiquetaSiFalta` (el nombre del
 * archivo) solo se usa si aún no tenía nombre.
 */
export function guardarImagenSitio(
  key: string,
  mime: string,
  bytes: Buffer,
  actor: string,
  etiquetaSiFalta: string | null = null,
): void {
  db.prepare(
    `INSERT INTO equipment_photos (key, mime, bytes, updated_at, updated_by, etiqueta)
     VALUES (@key, @mime, @bytes, datetime('now'), @actor, @etiqueta)
     ON CONFLICT(key) DO UPDATE SET
       mime = excluded.mime,
       bytes = excluded.bytes,
       updated_at = excluded.updated_at,
       updated_by = excluded.updated_by,
       etiqueta = COALESCE(equipment_photos.etiqueta, excluded.etiqueta)`,
  ).run({ key, mime, bytes, actor, etiqueta: etiquetaSiFalta || null });
}

/**
 * Cambia el nombre y la descripción sin tocar la imagen ni su fecha (la fecha va
 * en la dirección: cambiarla obligaría a descargarla otra vez para nada). Vacío
 * los borra. Devuelve false si el hueco no tiene fotografía.
 */
export function editarDatosImagen(
  key: string,
  etiqueta: string | null,
  descripcion: string | null,
): boolean {
  return (
    db
      .prepare("UPDATE equipment_photos SET etiqueta = ?, descripcion = ? WHERE key = ?")
      .run(etiqueta || null, descripcion || null, key).changes > 0
  );
}

/** Retira la fotografía: el hueco vuelve a mostrar su ilustración. */
export function borrarImagenSitio(key: string): boolean {
  return db.prepare("DELETE FROM equipment_photos WHERE key = ?").run(key).changes > 0;
}
