import "server-only";
import { db } from "../db";
import type { Ticket, TicketMessage } from "../types";

/** Tickets de soporte, sus mensajes y los mensajes del formulario de contacto. */

/* ---------------------------------------------------------------- tickets -- */

export interface TicketRow extends Ticket {
  requester_name: string;
  requester_email: string;
  requester_company: string | null;
  requester_phone: string | null;
  assignee_name: string | null;
  message_count: number;
  last_activity: string;
}

const TICKET_SELECT = `
  SELECT t.*,
         COALESCE(u.name, t.guest_name, 'Visitante')     AS requester_name,
         COALESCE(u.email, t.guest_email, '')            AS requester_email,
         COALESCE(u.company, t.guest_company)            AS requester_company,
         COALESCE(t.guest_phone, u.phone)                AS requester_phone,
         a.name                                          AS assignee_name,
         (SELECT COUNT(*) FROM ticket_messages m WHERE m.ticket_id = t.id)
                                                         AS message_count,
         COALESCE(
           (SELECT MAX(m.created_at) FROM ticket_messages m WHERE m.ticket_id = t.id),
           t.created_at
         )                                               AS last_activity
    FROM tickets t
    LEFT JOIN users u ON u.id = t.user_id
    LEFT JOIN users a ON a.id = t.assigned_to
`;

export function listTickets(filter?: {
  userId?: number;
  status?: string;
  assignedTo?: number | "unassigned";
  priority?: string;
  q?: string;
  /** Un canal (src/lib/mesa/canales.ts). Los tickets de antes no lo tienen y se deducen del origen. */
  canal?: string;
  /** Solo estos tickets: los que cuenta una cifra de la campana. */
  ids?: number[];
}): TicketRow[] {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filter?.userId) {
    clauses.push("t.user_id = ?");
    params.push(filter.userId);
  }
  if (filter?.status) {
    if (filter.status === "activos") {
      clauses.push("t.status IN ('abierto','en_progreso','esperando_cliente')");
    } else {
      clauses.push("t.status = ?");
      params.push(filter.status);
    }
  }
  if (filter?.assignedTo === "unassigned") {
    clauses.push("t.assigned_to IS NULL");
  } else if (typeof filter?.assignedTo === "number") {
    clauses.push("t.assigned_to = ?");
    params.push(filter.assignedTo);
  }
  if (filter?.priority) {
    clauses.push("t.priority = ?");
    params.push(filter.priority);
  }
  if (filter?.q) {
    clauses.push("(t.subject LIKE ? OR t.code LIKE ?)");
    params.push(`%${filter.q}%`, `%${filter.q}%`);
  }
  if (filter?.canal) {
    clauses.push(
      `COALESCE(t.canal, CASE t.source WHEN 'chatbot' THEN 'asistente' WHEN 'email' THEN 'correo'
                                       WHEN 'telefono' THEN 'telefono' ELSE 'portal' END) = ?`,
    );
    params.push(filter.canal);
  }
  if (filter?.ids) {
    clauses.push(`t.id IN (${filter.ids.map(() => "?").join(",") || "NULL"})`);
    params.push(...filter.ids);
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  return db
    .prepare(
      `${TICKET_SELECT} ${where}
       ORDER BY CASE t.priority
                  WHEN 'urgente' THEN 0 WHEN 'alta' THEN 1
                  WHEN 'media' THEN 2 ELSE 3 END,
                t.updated_at DESC`,
    )
    .all(...params) as TicketRow[];
}

export function getTicket(id: number): TicketRow | null {
  return (
    (db.prepare(`${TICKET_SELECT} WHERE t.id = ?`).get(id) as
      | TicketRow
      | undefined) ?? null
  );
}

/**
 * Mensajes del hilo. Los clientes nunca deben ver las notas internas, así que
 * el filtro se aplica en la consulta y no en la vista.
 */
export function listTicketMessages(
  ticketId: number,
  includeInternal: boolean,
): TicketMessage[] {
  const where = includeInternal ? "" : "AND internal = 0";
  return db
    .prepare(
      `SELECT * FROM ticket_messages
        WHERE ticket_id = ? ${where}
        ORDER BY created_at, id`,
    )
    .all(ticketId) as TicketMessage[];
}

// Los mensajes del formulario de contacto ya no tienen bandeja propia: cada uno
// abre un ticket del canal «contacto» (ver contactoATickets en db.ts).
