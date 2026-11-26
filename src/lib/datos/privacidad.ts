import "server-only";
import { randomUUID } from "node:crypto";
import { db, getSetting, setSetting } from "../db";
import type { PublicUser } from "../types";
import {
  CONSERVACION,
  DIAS_RESPUESTA,
  diasConservacionWhatsapp,
  VERSION_POLITICA,
  type Finalidad,
  type TipoDerecho,
} from "../privacidad";
import { USER_FIELDS } from "./comun";

/** Protección de datos: consentimientos, derechos de los titulares y plazos. */

/* ------------------------------------------------------ consentimientos -- */

export function registrarConsentimiento(datos: {
  userId?: number | null;
  correo?: string | null;
  finalidad: Finalidad;
  otorgado: boolean;
}): void {
  db.prepare(
    `INSERT INTO consentimientos (user_id, correo, finalidad, otorgado, version)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(
    datos.userId ?? null,
    datos.correo?.trim().toLowerCase() ?? null,
    datos.finalidad,
    datos.otorgado ? 1 : 0,
    VERSION_POLITICA,
  );
}

export interface Consentimiento {
  finalidad: Finalidad;
  otorgado: number;
  version: string;
  creado: string;
}

export function consentimientosDe(userId: number): Consentimiento[] {
  return db
    .prepare(
      `SELECT finalidad, otorgado, version, creado FROM consentimientos
        WHERE user_id = ? ORDER BY id`,
    )
    .all(userId) as Consentimiento[];
}

/* ----------------------------------------------- solicitudes de derechos -- */

export interface SolicitudDerecho {
  id: number;
  user_id: number | null;
  correo: string;
  tipo: TipoDerecho;
  detalle: string;
  estado: "pendiente" | "atendida" | "rechazada";
  creada: string;
  vence: string;
  respuesta: string | null;
  resuelta: string | null;
  nombre: string | null;
  dias_restantes: number;
}

const SOLICITUD_SELECT = `
  SELECT s.*, u.name AS nombre,
         CAST(julianday(s.vence) - julianday('now') AS INTEGER) AS dias_restantes
    FROM solicitudes_derechos s
    LEFT JOIN users u ON u.id = s.user_id
`;

export function crearSolicitudDerecho(
  user: Pick<PublicUser, "id" | "email">,
  tipo: TipoDerecho,
  detalle: string,
): number {
  return Number(
    db
      .prepare(
        `INSERT INTO solicitudes_derechos (user_id, correo, tipo, detalle, vence)
         VALUES (?, ?, ?, ?, datetime('now', '+' || ? || ' days'))`,
      )
      .run(user.id, user.email, tipo, detalle, DIAS_RESPUESTA).lastInsertRowid,
  );
}

export function solicitudesDerechosDe(userId: number): SolicitudDerecho[] {
  return db
    .prepare(`${SOLICITUD_SELECT} WHERE s.user_id = ? ORDER BY s.id DESC`)
    .all(userId) as SolicitudDerecho[];
}

/** Las pendientes primero, por vencimiento; luego las resueltas más recientes. */
export function listarSolicitudesDerechos(): SolicitudDerecho[] {
  return db
    .prepare(
      `${SOLICITUD_SELECT}
        ORDER BY s.estado != 'pendiente', CASE WHEN s.estado = 'pendiente' THEN s.vence END,
                 s.resuelta DESC
        LIMIT 200`,
    )
    .all() as SolicitudDerecho[];
}

export function getSolicitudDerecho(id: number): SolicitudDerecho | null {
  return (
    (db.prepare(`${SOLICITUD_SELECT} WHERE s.id = ?`).get(id) as SolicitudDerecho | undefined) ??
    null
  );
}

export function solicitudesDerechosPendientes(): number {
  return (
    db.prepare("SELECT COUNT(*) AS n FROM solicitudes_derechos WHERE estado = 'pendiente'").get() as {
      n: number;
    }
  ).n;
}

export function resolverSolicitudDerecho(
  id: number,
  estado: "atendida" | "rechazada",
  respuesta: string,
  adminId: number,
): void {
  db.prepare(
    `UPDATE solicitudes_derechos
        SET estado = ?, respuesta = ?, resuelta = datetime('now'), resuelta_por = ?
      WHERE id = ? AND estado = 'pendiente'`,
  ).run(estado, respuesta, adminId, id);
}

/* --------------------------------------------------- acceso y portabilidad */

/**
 * Todo lo que la plataforma guarda de una persona, en un objeto que se descarga
 * como JSON (arts. 13 y 17). Solo lo suyo: las solicitudes que pidió ella —no
 * las de sus colegas, que son datos de ellos—, los mensajes de sus tickets sin
 * las notas internas, y nunca el hash de la contraseña ni el secreto del
 * segundo factor, que no son datos sobre ella sino llaves.
 */
export function exportarDatosDe(userId: number): Record<string, unknown> {
  const cuenta = db
    .prepare(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`)
    .get(userId) as PublicUser | undefined;
  if (!cuenta) return {};
  const todas = (sql: string, ...p: unknown[]) => db.prepare(sql).all(...p);
  const empresa = cuenta.empresa_id
    ? db.prepare("SELECT nombre, ruc FROM empresas WHERE id = ?").get(cuenta.empresa_id)
    : null;
  const tickets = todas(
    "SELECT id, code, subject, category, status, priority, created_at FROM tickets WHERE user_id = ?",
    userId,
  ) as { id: number }[];
  const conversaciones = todas(
    "SELECT id, public_id, created_at, consentimiento_ia FROM chat_conversations WHERE user_id = ?",
    userId,
  ) as { id: number }[];
  return {
    generado: new Date().toISOString(),
    version_politica: VERSION_POLITICA,
    cuenta: {
      nombre: cuenta.name,
      correo: cuenta.email,
      usuario: cuenta.usuario,
      empresa_declarada: cuenta.company,
      ruc: cuenta.ruc,
      telefono: cuenta.phone,
      cargo: cuenta.job_title,
      estado: cuenta.status,
      creada: cuenta.created_at,
      ultimo_acceso: cuenta.last_login_at,
      empresa_vinculada: empresa,
    },
    preferencias: db.prepare("SELECT * FROM preferences WHERE user_id = ?").get(userId) ?? null,
    solicitudes: todas(
      `SELECT o.code, p.name AS producto, o.quantity, o.unit, o.delivery_address,
              o.delivery_date, o.notes, o.status, o.quoted_total, o.created_at
         FROM orders o JOIN products p ON p.id = o.product_id
        WHERE o.user_id = ? ORDER BY o.created_at`,
      userId,
    ),
    tickets: tickets.map((t) => ({
      ...t,
      mensajes: todas(
        `SELECT body, created_at, (author_id = ?) AS suyo FROM ticket_messages
          WHERE ticket_id = ? AND internal = 0 ORDER BY created_at`,
        userId,
        t.id,
      ),
    })),
    conversaciones_asistente: conversaciones.map((c) => ({
      ...c,
      mensajes: todas(
        "SELECT role, content, created_at FROM chat_messages WHERE conversation_id = ? ORDER BY id",
        c.id,
      ),
    })),
    // Los mensajes del formulario son tickets del canal «contacto» desde que se
    // unieron a la mesa de ayuda; los de antes conservan su fila original.
    mensajes_de_contacto: [
      ...(todas(
        `SELECT t.code, t.guest_name AS name, t.guest_email AS email, t.guest_phone AS phone,
                t.guest_company AS company, t.subject, t.status, t.created_at, t.id
           FROM tickets t
          WHERE t.user_id IS NULL AND t.canal = 'contacto' AND lower(t.guest_email) = lower(?)`,
        cuenta.email,
      ) as { id: number }[]).map(({ id, ...t }) => ({
        ...t,
        mensajes: todas(
          "SELECT author_role, body, created_at FROM ticket_messages WHERE ticket_id = ? AND internal = 0 ORDER BY created_at",
          id,
        ),
      })),
      ...todas(
        "SELECT name, email, phone, company, message, created_at FROM contact_messages WHERE ticket_id IS NULL AND lower(email) = lower(?)",
        cuenta.email,
      ),
    ],
    consentimientos: consentimientosDe(userId),
    solicitudes_de_derechos: todas(
      "SELECT tipo, detalle, estado, creada, vence, respuesta, resuelta FROM solicitudes_derechos WHERE user_id = ?",
      userId,
    ),
  };
}

/* ------------------------------------------------------------ eliminación */

/**
 * Atiende una solicitud de eliminación (art. 15) dejando la cuenta ilegible.
 *
 * Se anonimiza en lugar de borrar la fila porque las solicitudes de combustible
 * y su facturación hay que conservarlas por obligación tributaria (art. 18.2):
 * siguen ahí, pero ya no dicen de quién son. Se borra lo que no tiene esa
 * obligación —preferencias, segundo factor, conversaciones del asistente,
 * mensajes del formulario— y la cuenta no vuelve a abrir: sin correo, con una
 * contraseña que no es un hash y suspendida.
 */
export function anonimizarCuenta(userId: number): void {
  const cuenta = db.prepare("SELECT email FROM users WHERE id = ?").get(userId) as
    | { email: string }
    | undefined;
  if (!cuenta) return;
  db.transaction(() => {
    db.prepare("DELETE FROM preferences WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM user_totp WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM totp_recuperacion WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM llaves_acceso WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM retos_llave WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM pedidos_empresa WHERE user_id = ?").run(userId);
    db.prepare(
      "DELETE FROM chat_messages WHERE conversation_id IN (SELECT id FROM chat_conversations WHERE user_id = ?)",
    ).run(userId);
    db.prepare("DELETE FROM chat_conversations WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM contact_messages WHERE lower(email) = lower(?)").run(cuenta.email);
    // Los mensajes que dejó en el formulario, ahora tickets sin cuenta: sus
    // mensajes se van con ellos (ON DELETE CASCADE).
    db.prepare(
      "DELETE FROM tickets WHERE user_id IS NULL AND canal = 'contacto' AND lower(guest_email) = lower(?)",
    ).run(cuenta.email);
    db.prepare("UPDATE page_views SET user_id = NULL WHERE user_id = ?").run(userId);
    db.prepare(
      `UPDATE users
          SET name = 'Cuenta eliminada', email = ?, password_hash = '!',
              company = NULL, ruc = NULL, phone = NULL, job_title = NULL, usuario = NULL,
              empresa_id = NULL, status = 'suspended',
              password_changed_at = datetime('now')
        WHERE id = ?`,
    ).run(`eliminada-${userId}-${randomUUID().slice(0, 8)}@anonimizada.invalid`, userId);
  })();
}

/* ------------------------------------------------------------ conservación */

export interface ResultadoPurga {
  fecha: string;
  visitas: number;
  conversaciones: number;
  contacto: number;
  /** Conversaciones de WhatsApp sin cuenta borradas (las purgas de antes no lo traen). */
  whatsapp?: number;
}

/**
 * Borra lo que ya cumplió su plazo de conservación (art. 10, i). Se llama sola
 * una vez al día, desde el panel de administración, y a mano desde Privacidad.
 */
export function purgarCaducados(): ResultadoPurga {
  const r = db.transaction(() => {
    const visitas = db
      .prepare("DELETE FROM page_views WHERE created_at < datetime('now', '-' || ? || ' months')")
      .run(CONSERVACION.visitasMeses).changes;
    const viejas = `SELECT id FROM chat_conversations
                     WHERE escalated = 0 AND created_at < datetime('now', '-' || ? || ' months')`;
    db.prepare(`DELETE FROM chat_messages WHERE conversation_id IN (${viejas})`).run(
      CONSERVACION.conversacionesMeses,
    );
    const conversaciones = db
      .prepare(`DELETE FROM chat_conversations WHERE id IN (${viejas})`)
      .run(CONSERVACION.conversacionesMeses).changes;
    // Los mensajes de la web atendidos: los de antes en su tabla, los de ahora
    // como tickets del canal «contacto» ya resueltos o cerrados.
    const contacto =
      db
        .prepare(
          "DELETE FROM contact_messages WHERE handled = 1 AND created_at < datetime('now', '-' || ? || ' months')",
        )
        .run(CONSERVACION.contactoMeses).changes +
      db
        .prepare(
          `DELETE FROM tickets
            WHERE canal = 'contacto' AND user_id IS NULL AND status IN ('resuelto','cerrado')
              AND COALESCE(closed_at, updated_at) < datetime('now', '-' || ? || ' months')`,
        )
        .run(CONSERVACION.contactoMeses).changes;
    // La fila original de un mensaje convertido en ticket se queda mientras
    // viva su ticket, y se va con él: si no, duraría más que lo que promete la
    // política.
    db.prepare(
      "DELETE FROM contact_messages WHERE ticket_id IS NOT NULL AND ticket_id NOT IN (SELECT id FROM tickets)",
    ).run();
    // WhatsApp sin cuenta, resuelto y viejo; y los números que se quedaron sin
    // conversaciones, salvo los que pidieron la baja (ver diasConservacionWhatsapp).
    const dias = diasConservacionWhatsapp();
    const whatsapp = db
      .prepare(
        `DELETE FROM tickets
          WHERE canal = 'whatsapp' AND user_id IS NULL AND status IN ('resuelto','cerrado')
            AND COALESCE(closed_at, updated_at) < datetime('now', '-' || ? || ' days')`,
      )
      .run(dias).changes;
    db.prepare(
      `DELETE FROM whatsapp_contactos
        WHERE user_id IS NULL AND baja_el IS NULL
          AND COALESCE(ultimo_entrante, creado) < datetime('now', '-' || ? || ' days')
          AND NOT EXISTS (SELECT 1 FROM tickets t WHERE t.guest_phone = whatsapp_contactos.telefono)`,
    ).run(dias);
    return { visitas, conversaciones, contacto, whatsapp };
  })();
  const resultado = { fecha: new Date().toISOString(), ...r };
  setSetting("ultima_purga", JSON.stringify(resultado));
  return resultado;
}

export function ultimaPurga(): ResultadoPurga | null {
  try {
    return JSON.parse(getSetting("ultima_purga", "null"));
  } catch {
    return null;
  }
}

/** Purga si la última fue hace más de un día. Barata: casi siempre no hace nada. */
export function purgarSiToca(): void {
  const ultima = ultimaPurga();
  if (!ultima || Date.now() - Date.parse(ultima.fecha) > 24 * 60 * 60 * 1000) purgarCaducados();
}
