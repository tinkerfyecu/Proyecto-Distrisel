import "server-only";
import { audit, db, nextCode } from "./db";
import type { PublicUser, TicketPriority } from "./types";

const PRIORITIES: TicketPriority[] = ["baja", "media", "alta", "urgente"];

export interface ChatTicketInput {
  conversationId: number;
  user: PublicUser | null;
  asunto: string;
  detalle: string;
  categoria: string;
  prioridad: string;
  nombre?: string;
  correo?: string;
  transcript: string;
}

/**
 * Crea un ticket a partir de una conversación con el asistente virtual y lo
 * enlaza con ella, para que el ejecutivo vea el historial completo.
 */
export function createTicketFromChat(input: ChatTicketInput): {
  code: string;
  id: number;
} {
  const priority = PRIORITIES.includes(input.prioridad as TicketPriority)
    ? (input.prioridad as TicketPriority)
    : "media";

  const code = nextCode("TK", "tickets");
  const guestName = input.user ? null : input.nombre?.trim() || "Visitante";
  const guestEmail = input.user ? null : input.correo?.trim() || null;

  const create = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO tickets
           (code, user_id, guest_name, guest_email, subject, category, priority, status, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'abierto', 'chatbot')`,
      )
      .run(
        code,
        input.user?.id ?? null,
        guestName,
        guestEmail,
        input.asunto.slice(0, 160),
        input.categoria,
        priority,
      );

    const ticketId = Number(info.lastInsertRowid);

    const body = [
      "Consulta derivada por el asistente virtual.",
      "",
      input.detalle,
      "",
      "— — —",
      "Transcripción de la conversación:",
      input.transcript,
    ].join("\n");

    db.prepare(
      `INSERT INTO ticket_messages
         (ticket_id, author_id, author_name, author_role, body, internal)
       VALUES (?, ?, ?, ?, ?, 0)`,
    ).run(
      ticketId,
      input.user?.id ?? null,
      input.user?.name ?? guestName ?? "Visitante",
      input.user ? "customer" : "visitor",
      body,
    );

    db.prepare(
      "UPDATE chat_conversations SET escalated = 1, ticket_id = ? WHERE id = ?",
    ).run(ticketId, input.conversationId);

    return ticketId;
  });

  const ticketId = create();

  audit({
    actorId: input.user?.id ?? null,
    actorName: input.user?.name ?? "asistente virtual",
    action: "ticket.created",
    entity: "ticket",
    entityId: code,
    detail: `Derivado desde el asistente virtual — ${input.asunto}`,
  });

  return { code, id: ticketId };
}

/** Crea un ticket abierto por un cliente desde su panel. */
export function createCustomerTicket(input: {
  user: PublicUser;
  subject: string;
  category: string;
  priority: TicketPriority;
  body: string;
}): { code: string; id: number } {
  const code = nextCode("TK", "tickets");

  const create = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO tickets
           (code, user_id, subject, category, priority, status, source)
         VALUES (?, ?, ?, ?, ?, 'abierto', 'web')`,
      )
      .run(code, input.user.id, input.subject, input.category, input.priority);

    const ticketId = Number(info.lastInsertRowid);
    db.prepare(
      `INSERT INTO ticket_messages
         (ticket_id, author_id, author_name, author_role, body, internal)
       VALUES (?, ?, ?, 'customer', ?, 0)`,
    ).run(ticketId, input.user.id, input.user.name, input.body);
    return ticketId;
  });

  const id = create();

  audit({
    actorId: input.user.id,
    actorName: input.user.name,
    action: "ticket.created",
    entity: "ticket",
    entityId: code,
    detail: input.subject,
  });

  return { code, id };
}

/** Añade un mensaje a un ticket y actualiza su marca de tiempo. */
export function addTicketMessage(input: {
  ticketId: number;
  author: PublicUser;
  body: string;
  internal?: boolean;
}): void {
  const write = db.transaction(() => {
    db.prepare(
      `INSERT INTO ticket_messages
         (ticket_id, author_id, author_name, author_role, body, internal)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      input.ticketId,
      input.author.id,
      input.author.name,
      input.author.role,
      input.body,
      input.internal ? 1 : 0,
    );

    // Una respuesta del cliente reabre un ticket que esperaba su respuesta.
    if (input.author.role === "customer") {
      db.prepare(
        `UPDATE tickets
            SET updated_at = datetime('now'),
                status = CASE WHEN status IN ('esperando_cliente','resuelto')
                              THEN 'abierto' ELSE status END
          WHERE id = ?`,
      ).run(input.ticketId);
    } else {
      db.prepare(
        "UPDATE tickets SET updated_at = datetime('now') WHERE id = ?",
      ).run(input.ticketId);
    }
  });

  write();
}
