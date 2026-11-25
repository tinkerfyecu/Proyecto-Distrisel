import "server-only";
import { db } from "../db";
import { cifrarSecreto } from "../totp";

/**
 * Avisos: los de la campana de la plataforma y los correos.
 *
 * Los dos son efectos de una acción que ya ocurrió, guardados en la base. Un
 * correo que no sale no deshace la acción ni la repite al reintentar: lo que se
 * reintenta es el correo, que lleva una clave única para no mandarse dos veces.
 *
 * Ningún aviso lleva precios. Llevan el código y el enlace a la plataforma,
 * donde el precio se ve tras entrar o verificar el código del enlace privado.
 */

export interface Notificacion {
  id: number;
  user_id: number;
  evento: string;
  titulo: string;
  cuerpo: string;
  enlace: string | null;
  leida_el: string | null;
  creada: string;
}

export interface AvisoInterno {
  evento: string;
  titulo: string;
  cuerpo?: string;
  enlace?: string;
}

/** Un aviso en la campana de una cuenta. */
export function notificar(userId: number, aviso: AvisoInterno): void {
  db.prepare(
    "INSERT INTO notificaciones (user_id, evento, titulo, cuerpo, enlace) VALUES (?, ?, ?, ?, ?)",
  ).run(userId, aviso.evento, aviso.titulo, aviso.cuerpo ?? "", aviso.enlace ?? null);
}

function personalActivo(): number[] {
  return (
    db
      .prepare("SELECT id FROM users WHERE role IN ('employee','admin') AND status = 'active'")
      .all() as { id: number }[]
  ).map((r) => r.id);
}

/**
 * Un aviso al personal. Si hay responsable, a él; si no lo hay —o si el caso es
 * crítico y hay que escalarlo—, a todo el personal: lo que no es de nadie lo
 * tiene que ver cualquiera.
 */
export function notificarPersonal(
  aviso: AvisoInterno,
  opciones: { responsable?: number | null; todos?: boolean; excepto?: number | null } = {},
): void {
  const ids =
    opciones.responsable && !opciones.todos ? [opciones.responsable] : personalActivo();
  for (const id of ids) if (id !== opciones.excepto) notificar(id, aviso);
}

export function notificacionesDe(userId: number, limite = 50): Notificacion[] {
  return db
    .prepare("SELECT * FROM notificaciones WHERE user_id = ? ORDER BY id DESC LIMIT ?")
    .all(userId, limite) as Notificacion[];
}

export function sinLeer(userId: number): number {
  return (
    db
      .prepare("SELECT COUNT(*) AS n FROM notificaciones WHERE user_id = ? AND leida_el IS NULL")
      .get(userId) as { n: number }
  ).n;
}

/** Marca leídas las de esa cuenta: una, o todas. Nunca las de otra. */
export function marcarLeidas(userId: number, id?: number): void {
  if (id) {
    db.prepare(
      "UPDATE notificaciones SET leida_el = datetime('now') WHERE id = ? AND user_id = ? AND leida_el IS NULL",
    ).run(id, userId);
  } else {
    db.prepare(
      "UPDATE notificaciones SET leida_el = datetime('now') WHERE user_id = ? AND leida_el IS NULL",
    ).run(userId);
  }
}

/* -------------------------------------------------------------- correos -- */

export interface CorreoSaliente {
  id: number;
  /** «correo», «sms» o «whatsapp»: la misma bandeja para los tres. */
  canal: "correo" | "sms" | "whatsapp";
  caduca_el: string | null;
  clave: string;
  destinatario: string;
  asunto: string;
  cuerpo: string;
  cifrado: number;
  evento: string;
  estado: "pendiente" | "enviando" | "enviado" | "error";
  intentos: number;
  ultimo_error: string | null;
  siguiente_intento: string;
  enviado_el: string | null;
  creado: string;
}

/**
 * Deja un correo para enviar. La clave dice qué aviso es (evento y registro):
 * si ya está, no se añade otro, de modo que repetir la acción o reintentar no
 * manda dos veces el mismo correo.
 *
 * `cifrar`: el cuerpo lleva un enlace privado. Se guarda cifrado mientras
 * espera y se vacía al enviarse: el token no queda legible en la base.
 */
export function encolarCorreo(correo: {
  clave: string;
  destinatario: string;
  asunto: string;
  cuerpo: string;
  evento: string;
  cifrar?: boolean;
}): boolean {
  return encolarMensaje({ ...correo, canal: "correo" }) !== null;
}

/**
 * Deja un mensaje en la bandeja por cualquier canal y devuelve su número, o null
 * si esa clave ya estaba. Un SMS o un WhatsApp con un código va siempre cifrado
 * y con `caducaEl`: pasada esa hora no se envía, porque el código ya no sirve.
 */
export function encolarMensaje(m: {
  canal: "correo" | "sms" | "whatsapp";
  clave: string;
  destinatario: string;
  asunto: string;
  cuerpo: string;
  evento: string;
  cifrar?: boolean;
  caducaEl?: string | null;
}): number | null {
  const r = db
    .prepare(
      `INSERT OR IGNORE INTO correos_salientes (canal, clave, destinatario, asunto, cuerpo, cifrado, evento, caduca_el)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      m.canal,
      m.clave,
      m.destinatario,
      m.asunto,
      m.cifrar ? cifrarSecreto(m.cuerpo) : m.cuerpo,
      m.cifrar ? 1 : 0,
      m.evento,
      m.caducaEl ?? null,
    );
  return r.changes > 0 ? Number(r.lastInsertRowid) : null;
}

export function mensajeSaliente(id: number): CorreoSaliente | null {
  return (db.prepare("SELECT * FROM correos_salientes WHERE id = ?").get(id) as CorreoSaliente | undefined) ?? null;
}

/** ¿Quiere esta cuenta avisos por correo? Sin preferencias guardadas, sí. */
export function quiereCorreo(userId: number): boolean {
  const p = db.prepare("SELECT notify_email FROM preferences WHERE user_id = ?").get(userId) as
    | { notify_email: number }
    | undefined;
  return p ? p.notify_email === 1 : true;
}

/** Lo que toca enviar por los canales que tienen proveedor. Lo demás espera. */
export function correosPorEnviar(canales: string[], limite = 25): CorreoSaliente[] {
  if (!canales.length) return [];
  return db
    .prepare(
      `SELECT * FROM correos_salientes
        WHERE estado IN ('pendiente','error') AND intentos < 8 AND siguiente_intento <= datetime('now')
          AND canal IN (${canales.map(() => "?").join(", ")})
        ORDER BY id LIMIT ?`,
    )
    .all(...canales, limite) as CorreoSaliente[];
}

/** Un código que ya venció no se envía: se da por perdido y se vacía. */
export function mensajeCaducado(id: number): void {
  db.prepare(
    `UPDATE correos_salientes SET estado = 'error', ultimo_error = 'venció sin enviarse', intentos = 99,
            cuerpo = '' WHERE id = ?`,
  ).run(id);
}

/**
 * Toma un correo para enviarlo. Solo uno lo consigue: el que cambia la fila de
 * «pendiente» a «enviando». Dos pasadas a la vez no mandan el mismo dos veces.
 */
export function tomarCorreo(id: number): boolean {
  return (
    db
      .prepare(
        `UPDATE correos_salientes SET estado = 'enviando', intentos = intentos + 1,
                siguiente_intento = datetime('now')
          WHERE id = ? AND estado IN ('pendiente','error')`,
      )
      .run(id).changes === 1
  );
}

export function correoEnviado(id: number): void {
  db.prepare(
    `UPDATE correos_salientes SET estado = 'enviado', enviado_el = datetime('now'),
            cuerpo = '', ultimo_error = NULL WHERE id = ?`,
  ).run(id);
}

/** Un fallo: se reintenta más tarde, cada vez con más espera. */
export function correoFallido(id: number, error: string): void {
  db.prepare(
    `UPDATE correos_salientes SET estado = 'error', ultimo_error = ?,
            siguiente_intento = datetime('now', '+' || (intentos * intentos * 2) || ' minutes')
      WHERE id = ?`,
  ).run(error.slice(0, 300), id);
}

/** Si un proceso murió con un correo a medias, vuelve a la cola. */
export function soltarCorreosColgados(): void {
  db.prepare(
    `UPDATE correos_salientes SET estado = 'error', ultimo_error = 'interrumpido'
      WHERE estado = 'enviando' AND siguiente_intento < datetime('now', '-10 minutes')`,
  ).run();
}

export function resumenCorreos(canal: "correo" | "sms" | "whatsapp" = "correo"): {
  pendientes: number;
  enviados: number;
  errores: number;
} {
  const r = db
    .prepare(
      `SELECT COALESCE(SUM(estado IN ('pendiente','enviando')), 0) AS pendientes,
              COALESCE(SUM(estado = 'enviado'), 0) AS enviados,
              COALESCE(SUM(estado = 'error'), 0) AS errores
         FROM correos_salientes WHERE canal = ?`,
    )
    .get(canal) as { pendientes: number; enviados: number; errores: number };
  return r;
}
