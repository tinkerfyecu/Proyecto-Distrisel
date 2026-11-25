import "server-only";
import { db } from "../db";
import { normalizarMovil, VENTANA_WHATSAPP_HORAS } from "../avisos/mensajeria";
import { generalizar, type Antecedente, type FuenteFaq, type Predefinida } from "../mesa/similares";
import type { TicketRow } from "./soporte";

/**
 * La mesa de ayuda: lo que necesita la pantalla de un ticket además del hilo
 * —respuestas anteriores para sugerir, respuestas predefinidas, el teléfono del
 * caso y si WhatsApp deja escribirle— y lo que cuenta la campana.
 */

/* ------------------------------------------------------- para sugerencias -- */

/**
 * Lo que el equipo ya respondió en otros tickets: la primera consulta pública de
 * cada uno y la primera respuesta pública del personal que la siguió. Las notas
 * internas no cuentan, y la respuesta llega sin el nombre, la empresa ni el
 * código del otro caso.
 */
export function antecedentesPara(ticketId: number, limite = 300): Antecedente[] {
  const filas = db
    .prepare(
      `SELECT t.code, t.subject,
              COALESCE(u.name, t.guest_name) AS nombre,
              COALESCE(u.company, t.guest_company) AS empresa,
              q.body AS pregunta,
              (SELECT r.body FROM ticket_messages r
                WHERE r.ticket_id = t.id AND r.internal = 0
                  AND r.author_role IN ('employee','admin')
                  AND (r.created_at > q.created_at OR (r.created_at = q.created_at AND r.id > q.id))
                ORDER BY r.created_at, r.id LIMIT 1) AS respuesta
         FROM tickets t
         LEFT JOIN users u ON u.id = t.user_id
         JOIN ticket_messages q ON q.id = (
               SELECT m.id FROM ticket_messages m
                WHERE m.ticket_id = t.id AND m.internal = 0
                  AND m.author_role IN ('customer','visitor')
                ORDER BY m.created_at, m.id LIMIT 1)
        WHERE t.id != ?
        ORDER BY t.updated_at DESC
        LIMIT ?`,
    )
    .all(ticketId, limite) as {
    code: string;
    subject: string;
    nombre: string | null;
    empresa: string | null;
    pregunta: string;
    respuesta: string | null;
  }[];
  return filas
    .filter((f) => f.respuesta)
    .map((f) => ({
      codigo: f.code,
      pregunta: `${f.subject}. ${f.pregunta}`,
      respuesta: generalizar(f.respuesta!, { nombre: f.nombre, empresa: f.empresa, codigo: f.code }),
    }));
}

export function faqsParaSugerencias(): FuenteFaq[] {
  return (
    db.prepare("SELECT question, answer FROM faqs WHERE active = 1").all() as {
      question: string;
      answer: string;
    }[]
  ).map((f) => ({ pregunta: f.question, respuesta: f.answer }));
}

/** Lo que escribió el cliente: su primer mensaje y el último, con el asunto. */
export function consultaDelTicket(ticket: TicketRow): string {
  const mensajes = db
    .prepare(
      `SELECT body FROM ticket_messages
        WHERE ticket_id = ? AND internal = 0 AND author_role IN ('customer','visitor')
        ORDER BY created_at, id`,
    )
    .all(ticket.id) as { body: string }[];
  const primero = mensajes[0]?.body ?? "";
  const ultimo = mensajes.length > 1 ? mensajes[mensajes.length - 1].body : "";
  return [ticket.subject, primero, ultimo].filter(Boolean).join(". ");
}

/* ------------------------------------------------- respuestas predefinidas -- */

export interface PredefinidaFila extends Predefinida {
  usos: number;
  creada_por_nombre: string | null;
  actualizada: string;
}

export function listarPredefinidas(): PredefinidaFila[] {
  return db
    .prepare(
      `SELECT p.id, p.titulo, p.cuerpo, p.usos, p.actualizada, u.name AS creada_por_nombre
         FROM respuestas_predefinidas p LEFT JOIN users u ON u.id = p.creada_por
        ORDER BY p.usos DESC, p.titulo`,
    )
    .all() as PredefinidaFila[];
}

export function guardarPredefinida(datos: { id?: number; titulo: string; cuerpo: string; autor: number }): number {
  if (datos.id) {
    db.prepare(
      "UPDATE respuestas_predefinidas SET titulo = ?, cuerpo = ?, actualizada = datetime('now') WHERE id = ?",
    ).run(datos.titulo, datos.cuerpo, datos.id);
    return datos.id;
  }
  return Number(
    db
      .prepare("INSERT INTO respuestas_predefinidas (titulo, cuerpo, creada_por) VALUES (?, ?, ?)")
      .run(datos.titulo, datos.cuerpo, datos.autor).lastInsertRowid,
  );
}

export function borrarPredefinida(id: number): boolean {
  return db.prepare("DELETE FROM respuestas_predefinidas WHERE id = ?").run(id).changes > 0;
}

export function contarUsoPredefinida(id: number): void {
  db.prepare("UPDATE respuestas_predefinidas SET usos = usos + 1 WHERE id = ?").run(id);
}

/* --------------------------------------------------------------- WhatsApp -- */

/** El móvil al que se le puede escribir por WhatsApp en este caso, o null. */
export function telefonoDelCaso(ticket: { guest_phone?: string | null; user_id: number | null }): string | null {
  if (ticket.guest_phone) return normalizarMovil(ticket.guest_phone);
  if (!ticket.user_id) return null;
  const u = db.prepare("SELECT phone FROM users WHERE id = ?").get(ticket.user_id) as
    | { phone: string | null }
    | undefined;
  return normalizarMovil(u?.phone);
}

/** El último mensaje que el cliente mandó por WhatsApp en este caso, o null. */
export function ultimoWhatsappDelCliente(ticketId: number): string | null {
  const fila = db
    .prepare(
      `SELECT MAX(created_at) AS cuando FROM ticket_messages
        WHERE ticket_id = ? AND via = 'whatsapp' AND author_role IN ('customer','visitor')`,
    )
    .get(ticketId) as { cuando: string | null };
  return fila.cuando;
}

/** Si WhatsApp deja escribirle texto libre ahora: hubo un mensaje suyo en las últimas 24 horas. */
export function ventanaWhatsappAbierta(ticketId: number): boolean {
  const fila = db
    .prepare(
      `SELECT 1 FROM ticket_messages
        WHERE ticket_id = ? AND via = 'whatsapp' AND author_role IN ('customer','visitor')
          AND created_at > datetime('now', ?)
        LIMIT 1`,
    )
    .get(ticketId, `-${VENTANA_WHATSAPP_HORAS} hours`);
  return Boolean(fila);
}

/**
 * Cuentas cuyo teléfono es este número. Solo se enseña como pista: que alguien
 * escriba desde un número no lo convierte en esa cuenta, por lo mismo que el
 * RUC no vincula.
 */
export function cuentasConTelefono(e164: string | null): { id: number; name: string; company: string | null }[] {
  if (!e164) return [];
  return (
    db
      .prepare("SELECT id, name, company, phone FROM users WHERE role = 'customer' AND phone IS NOT NULL")
      .all() as { id: number; name: string; company: string | null; phone: string }[]
  )
    .filter((u) => normalizarMovil(u.phone) === e164)
    .map(({ id, name, company }) => ({ id, name, company }));
}

/** Otros casos de la misma persona: por su cuenta, o por el correo o el móvil que dejó. */
export function otrosCasos(ticket: TicketRow): { id: number; code: string; subject: string; status: string; created_at: string }[] {
  return db
    .prepare(
      `SELECT id, code, subject, status, created_at FROM tickets
        WHERE id != ? AND (
              (? IS NOT NULL AND user_id = ?)
           OR (? != '' AND lower(guest_email) = lower(?))
           OR (? IS NOT NULL AND guest_phone = ?))
        ORDER BY created_at DESC LIMIT 6`,
    )
    .all(
      ticket.id,
      ticket.user_id,
      ticket.user_id,
      ticket.requester_email,
      ticket.requester_email,
      ticket.guest_phone ?? null,
      ticket.guest_phone ?? null,
    ) as { id: number; code: string; subject: string; status: string; created_at: string }[];
}

/**
 * El caso al que pertenece un WhatsApp entrante: el último de ese número que
 * siga vivo —no cerrado y con movimiento en los últimos treinta días—. Si no
 * hay, el mensaje abre uno nuevo.
 */
export function casoWhatsappVivo(e164: string): { id: number; code: string; assigned_to: number | null; status: string } | null {
  return (
    (db
      .prepare(
        `SELECT id, code, assigned_to, status FROM tickets
          WHERE guest_phone = ? AND status != 'cerrado' AND updated_at > datetime('now', '-30 days')
          ORDER BY updated_at DESC LIMIT 1`,
      )
      .get(e164) as { id: number; code: string; assigned_to: number | null; status: string } | undefined) ?? null
  );
}

/* ---------------------------------------------------------------- campana -- */

export interface PendientesMesa {
  /** Casos de WhatsApp cuyo último mensaje es del cliente y nadie ha contestado. */
  whatsappSinAtender: number;
  /** Casos míos o sin dueño donde lo último es del cliente: está esperando. */
  clientesEsperan: number;
  sinAsignar: number;
}

// El último mensaje visible de cada ticket vivo, y de quién es.
const ULTIMO_VISIBLE = `
  SELECT t.id, t.assigned_to, t.canal,
         (SELECT m.author_role FROM ticket_messages m
           WHERE m.ticket_id = t.id AND m.internal = 0
           ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS ultimo
    FROM tickets t
   WHERE t.status NOT IN ('resuelto','cerrado')`;

export function pendientesMesa(userId: number): PendientesMesa {
  const fila = db
    .prepare(
      `SELECT
         SUM(CASE WHEN canal = 'whatsapp' AND ultimo IN ('customer','visitor') THEN 1 ELSE 0 END) AS whatsapp,
         SUM(CASE WHEN ultimo IN ('customer','visitor') AND (assigned_to = ? OR assigned_to IS NULL) THEN 1 ELSE 0 END) AS esperan,
         SUM(CASE WHEN assigned_to IS NULL THEN 1 ELSE 0 END) AS sin_asignar
         FROM (${ULTIMO_VISIBLE})`,
    )
    .get(userId) as { whatsapp: number | null; esperan: number | null; sin_asignar: number | null };
  return {
    whatsappSinAtender: fila.whatsapp ?? 0,
    clientesEsperan: fila.esperan ?? 0,
    sinAsignar: fila.sin_asignar ?? 0,
  };
}

/** Los ids de los tickets que cuenta cada cifra de la campana, para que su lista sume lo mismo. */
export function idsPendientes(filtro: "whatsapp" | "esperan", userId: number): number[] {
  const condicion =
    filtro === "whatsapp"
      ? "canal = 'whatsapp' AND ultimo IN ('customer','visitor')"
      : "ultimo IN ('customer','visitor') AND (assigned_to = ? OR assigned_to IS NULL)";
  const params = filtro === "whatsapp" ? [] : [userId];
  return (db.prepare(`SELECT id FROM (${ULTIMO_VISIBLE}) WHERE ${condicion}`).all(...params) as { id: number }[]).map(
    (f) => f.id,
  );
}
