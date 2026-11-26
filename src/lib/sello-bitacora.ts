import { createHash, createHmac } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { claveServidor } from "./clave-servidor.ts";

/**
 * El sello de la bitácora: cada entrada lleva un HMAC de su contenido y del
 * sello de la anterior. Cambiar una entrada, o borrar una del medio, rompe la
 * cadena desde ahí, y la pantalla de administración lo dice.
 *
 * La clave sale de SESSION_SECRET, que vive en la configuración del servidor y
 * no en la base: quien se lleve o edite el archivo de la base puede cambiar una
 * entrada, pero no rehacer los sellos. Lo que una cadena no puede detectar es
 * que se borren las últimas entradas; para eso está «último sello», que conviene
 * apuntar fuera de vez en cuando.
 *
 * No sella `actor_id`: al borrar una cuenta la base lo pone a NULL en sus
 * entradas —el nombre, en cambio, se queda—, y eso no es una manipulación.
 *
 * Sin «server-only»: lo usan también la semilla y la consola de cuentas, que
 * escriben en la bitácora sin pasar por la aplicación.
 */

export interface EntradaBitacora {
  id: number;
  actor_name: string;
  action: string;
  entity: string;
  entity_id: string | null;
  detail: string;
  created_at: string;
  sello?: string | null;
  tramo?: string | null;
}

/** Lo mínimo de better-sqlite3 que hace falta, para no depender de su tipo. */
interface Base {
  prepare(sql: string): {
    get(...p: unknown[]): unknown;
    all(...p: unknown[]): unknown[];
    run(...p: unknown[]): unknown;
  };
}

/** La misma clave que firma las sesiones; en local, la de `.env.local`. */
function secreto(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (existsSync(".env.local")) {
    const m = readFileSync(".env.local", "utf8").match(/^SESSION_SECRET=(.+)$/m);
    if (m) return m[1].trim().replace(/^["']|["']$/g, "");
  }
  // Sin variable ni .env.local: la clave de desarrollo, salvo en producción,
  // donde claveServidor() se niega.
  return claveServidor();
}

export function claveBitacora(): Buffer {
  // Derivada, para no usar la clave de las sesiones tal cual para otra cosa.
  return createHmac("sha256", secreto()).update("distrisel-bitacora").digest();
}

/**
 * Qué clave selló una entrada, sin revelarla. Si se cambia SESSION_SECRET, la
 * cadena empieza un tramo nuevo; las entradas del anterior se cuentan aparte.
 */
export function tramoDe(clave: Buffer): string {
  return createHash("sha256").update(clave).digest("hex").slice(0, 12);
}

export function sellar(clave: Buffer, previo: string, e: EntradaBitacora): string {
  return createHmac("sha256", clave)
    .update(JSON.stringify([previo, e.id, e.actor_name, e.action, e.entity, e.entity_id, e.detail, e.created_at]))
    .digest("hex");
}

/** Sella una entrada recién escrita, encadenándola a la última sellada. */
export function sellarEntrada(db: Base, id: number): void {
  const clave = claveBitacora();
  const tramo = tramoDe(clave);
  const fila = db.prepare("SELECT * FROM audit_log WHERE id = ?").get(id) as EntradaBitacora | undefined;
  if (!fila) return;
  const anterior = db
    .prepare("SELECT sello FROM audit_log WHERE tramo = ? AND id < ? ORDER BY id DESC LIMIT 1")
    .get(tramo, id) as { sello: string } | undefined;
  db.prepare("UPDATE audit_log SET sello = ?, tramo = ? WHERE id = ?").run(
    sellar(clave, anterior?.sello ?? "", fila),
    tramo,
    id,
  );
}

export interface EstadoBitacora {
  /** Entradas selladas con la clave de ahora que cuadran. */
  selladas: number;
  /** La primera entrada que no cuadra: desde ahí la cadena está rota. */
  rotaEn: number | null;
  /** Escritas antes de que existieran los sellos. */
  sinSellar: number;
  /** Selladas con una clave anterior (se cambió SESSION_SECRET). */
  otraClave: number;
  /** El sello de la última entrada, para apuntarlo fuera. */
  ultimoSello: string | null;
}

export function verificarBitacora(db: Base): EstadoBitacora {
  const clave = claveBitacora();
  const tramo = tramoDe(clave);
  const filas = db.prepare("SELECT * FROM audit_log ORDER BY id").all() as EntradaBitacora[];
  let previo = "";
  let selladas = 0;
  let rotaEn: number | null = null;
  let sinSellar = 0;
  let otraClave = 0;
  for (const f of filas) {
    if (!f.sello) {
      sinSellar++;
      continue;
    }
    if (f.tramo !== tramo) {
      otraClave++;
      continue;
    }
    if (rotaEn === null && sellar(clave, previo, f) !== f.sello) rotaEn = f.id;
    if (rotaEn === null) selladas++;
    previo = f.sello;
  }
  const ultimo = filas.filter((f) => f.tramo === tramo).at(-1)?.sello ?? null;
  return { selladas, rotaEn, sinSellar, otraClave, ultimoSello: ultimo };
}
