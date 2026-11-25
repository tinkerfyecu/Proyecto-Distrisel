import "server-only";
import { db } from "../db";
import type { Preferences, PublicUser } from "../types";
import { USER_FIELDS } from "./comun";
import { normalizarUsuario, problemaConUsuario } from "../nombre-usuario";

/** Cuentas y preferencias. Nunca devuelve el hash de la contraseña: las columnas salen de USER_FIELDS. */

/* --------------------------------------------------------------- usuarios -- */


export function listUsers(filter?: {
  role?: string;
  q?: string;
}): PublicUser[] {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filter?.role) {
    clauses.push("role = ?");
    params.push(filter.role);
  }
  if (filter?.q) {
    clauses.push("(name LIKE ? OR email LIKE ? OR company LIKE ? OR usuario LIKE ?)");
    const like = `%${filter.q}%`;
    params.push(like, like, like, like);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  return db
    .prepare(
      `SELECT ${USER_FIELDS} FROM users ${where} ORDER BY role, name`,
    )
    .all(...params) as PublicUser[];
}

export function getUser(id: number): PublicUser | null {
  return (
    (db
      .prepare(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`)
      .get(id) as PublicUser | undefined) ?? null
  );
}

export function listStaff(): PublicUser[] {
  return db
    .prepare(
      `SELECT ${USER_FIELDS} FROM users
        WHERE role IN ('employee','admin') AND status = 'active'
        ORDER BY name`,
    )
    .all() as PublicUser[];
}

/* --------------------------------------------------------- preferencias -- */

export function getPreferences(userId: number): Preferences | null {
  return (
    (db.prepare("SELECT * FROM preferences WHERE user_id = ?").get(userId) as
      | Preferences
      | undefined) ?? null
  );
}

/* ---------------------------------------------------- cuenta de arranque -- */

/** La cuenta «admin» con la que se entra la primera vez, si sigue existiendo. */
export function cuentaArranque(): PublicUser | null {
  return (
    (db
      .prepare(`SELECT ${USER_FIELDS} FROM users WHERE cuenta_arranque = 1 LIMIT 1`)
      .get() as PublicUser | undefined) ?? null
  );
}

/**
 * ¿Hay un administrador activo que no sea el de arranque? Sin él no se deja
 * borrar la de arranque: la plataforma se quedaría sin nadie que la administre,
 * y desde el navegador ya no habría forma de crear uno.
 */
export function hayAdministradorPropio(): boolean {
  return Boolean(
    db
      .prepare(
        `SELECT 1 FROM users
          WHERE role = 'admin' AND status = 'active' AND cuenta_arranque = 0 LIMIT 1`,
      )
      .get(),
  );
}

/**
 * Pone, cambia o quita (vacío) el nombre de usuario de una cuenta. Devuelve el
 * motivo si no se puede; el índice único de la base es la última palabra si dos
 * personas eligen el mismo a la vez.
 */
export function cambiarUsuario(userId: number, valor: string): string | null {
  const v = normalizarUsuario(valor);
  if (!v) {
    db.prepare("UPDATE users SET usuario = NULL WHERE id = ?").run(userId);
    return null;
  }
  const problema = problemaConUsuario(v);
  if (problema) return problema;
  const ocupado = db
    .prepare("SELECT id FROM users WHERE usuario = ? COLLATE NOCASE AND id != ?")
    .get(v, userId);
  if (ocupado) return "Ese usuario ya lo tiene otra cuenta. Elija otro.";
  try {
    db.prepare("UPDATE users SET usuario = ? WHERE id = ?").run(v, userId);
  } catch {
    return "Ese usuario ya lo tiene otra cuenta. Elija otro.";
  }
  return null;
}
