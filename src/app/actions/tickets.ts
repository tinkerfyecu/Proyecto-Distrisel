"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, db } from "@/lib/db";
import { requireRole, requireStaff, requireUser } from "@/lib/auth";
import { addTicketMessage, createCustomerTicket } from "@/lib/tickets";
import { contarUsoPredefinida, getTicket, notificar } from "@/lib/data";
import { enviarWhatsappCaso } from "@/lib/mesa/whatsapp";
import { TICKET_CATEGORIES, type TicketPriority } from "@/lib/types";
import type { PublicUser } from "@/lib/types";

export interface TicketState {
  ok?: boolean;
  /** Salió, pero con algo que saber (p. ej. WhatsApp no confirmó la entrega). */
  aviso?: string;
  error?: string;
  fieldErrors?: Record<string, string>;
  code?: string;
}

/** Un cliente solo puede ver y responder sus propios tickets. */
function assertCanAccess(user: PublicUser, ticketId: number) {
  const ticket = getTicket(ticketId);
  if (!ticket) throw new Error("El ticket no existe.");
  if (user.role === "customer" && ticket.user_id !== user.id) {
    throw new Error("No tiene acceso a este ticket.");
  }
  return ticket;
}

/* ------------------------------------------------- crear (cliente) ------- */

const createSchema = z.object({
  subject: z.string().trim().min(6, "Escriba un asunto descriptivo.").max(160),
  category: z.enum(TICKET_CATEGORIES),
  priority: z.enum(["baja", "media", "alta", "urgente"]),
  body: z
    .string()
    .trim()
    .min(20, "Describa su caso con al menos 20 caracteres.")
    .max(4000),
});

export async function createTicketAction(
  _prev: TicketState,
  formData: FormData,
): Promise<TicketState> {
  const user = await requireRole("customer");

  const parsed = createSchema.safeParse({
    subject: formData.get("subject"),
    category: formData.get("category"),
    priority: formData.get("priority"),
    body: formData.get("body"),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]);
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { fieldErrors };
  }

  const ticket = createCustomerTicket({ user, ...parsed.data });
  revalidatePath("/cuenta/tickets");
  revalidatePath("/portal");
  return { ok: true, code: ticket.code };
}

/* -------------------------------------------------------- responder ------ */

const replySchema = z.object({
  ticketId: z.coerce.number().int().positive(),
  body: z.string().trim().min(1, "Escriba un mensaje.").max(4000),
  /**
   * Por dónde sale. La pestaña del redactor lo pone en un campo oculto: con
   * `useActionState` React no siempre envía el name y value del botón pulsado.
   *   cliente           visible para el cliente: en su cuenta, o por correo si no la tiene
   *   whatsapp          por el proveedor de WhatsApp, esperando su respuesta
   *   whatsapp_manual   lo escribió el ejecutivo desde su WhatsApp; aquí se registra
   *   interna           nota que el cliente no ve
   */
  modo: z.enum(["cliente", "whatsapp", "whatsapp_manual", "interna"]).default("cliente"),
  /** Cómo queda el ticket al enviar: igual, esperando al cliente o resuelto. */
  despues: z.enum(["", "esperando_cliente", "resuelto"]).default(""),
  /** La respuesta predefinida que se usó, para contarla. */
  predefinida: z.coerce.number().int().nonnegative().default(0),
});

export async function replyTicketAction(
  _prev: TicketState,
  formData: FormData,
): Promise<TicketState> {
  const user = await requireUser();

  const parsed = replySchema.safeParse({
    ticketId: formData.get("ticketId"),
    body: formData.get("body"),
    // Compatibilidad con la casilla de antes, por si un formulario la manda.
    modo: formData.get("modo") || (formData.get("internal") === "on" ? "interna" : undefined),
    despues: formData.get("despues") ?? undefined,
    predefinida: formData.get("predefinida") || undefined,
  });

  if (!parsed.success) {
    return { error: "Escriba un mensaje antes de enviar." };
  }

  let ticket;
  try {
    ticket = assertCanAccess(user, parsed.data.ticketId);
  } catch (error) {
    return { error: (error as Error).message };
  }

  // Un cliente solo responde en su ticket: ni notas internas, ni WhatsApp, ni
  // cambiar el estado, aunque mande esos campos a mano.
  const personal = user.role !== "customer";
  const modo = personal ? parsed.data.modo : "cliente";

  let aviso: string | undefined;
  if (modo === "whatsapp") {
    const r = await enviarWhatsappCaso({ ticket, autor: user, texto: parsed.data.body });
    if ("error" in r) return { error: r.error };
    aviso = r.aviso;
  } else {
    if (modo === "cliente" && personal && !ticket.user_id && !ticket.guest_email) {
      return { error: "Este caso no tiene correo ni cuenta: la respuesta no le llegaría. Escríbale por WhatsApp." };
    }
    addTicketMessage({
      ticketId: ticket.id,
      author: user,
      body: parsed.data.body,
      internal: modo === "interna",
      via:
        modo === "whatsapp_manual"
          ? "whatsapp_manual"
          : modo === "cliente" && personal && !ticket.user_id
            ? "correo"
            : "portal",
    });
  }

  if (personal && parsed.data.predefinida) contarUsoPredefinida(parsed.data.predefinida);

  if (personal && parsed.data.despues && parsed.data.despues !== ticket.status) {
    db.prepare(
      `UPDATE tickets SET status = ?, updated_at = datetime('now'),
              closed_at = CASE WHEN ? = 'resuelto' THEN datetime('now') ELSE NULL END
        WHERE id = ?`,
    ).run(parsed.data.despues, parsed.data.despues, ticket.id);
    audit({
      actorId: user.id,
      actorName: user.name,
      action: "ticket.updated",
      entity: "ticket",
      entityId: ticket.code,
      detail: `estado → ${parsed.data.despues} (al responder)`,
    });
  }

  revalidatePath(`/cuenta/tickets/${parsed.data.ticketId}`);
  revalidatePath(`/portal/tickets/${parsed.data.ticketId}`);
  revalidatePath("/cuenta/tickets");
  revalidatePath("/portal");
  return { ok: true, aviso };
}

/* --------------------------------------- actualizar (personal interno) --- */

const updateSchema = z.object({
  ticketId: z.coerce.number().int().positive(),
  status: z
    .enum(["abierto", "en_progreso", "esperando_cliente", "resuelto", "cerrado"])
    .optional(),
  priority: z.enum(["baja", "media", "alta", "urgente"]).optional(),
  assignedTo: z.coerce.number().int().optional(),
});

export async function updateTicketAction(
  _prev: TicketState,
  formData: FormData,
): Promise<TicketState> {
  const user = await requireStaff();

  const raw = {
    ticketId: formData.get("ticketId"),
    status: formData.get("status") || undefined,
    priority: formData.get("priority") || undefined,
    assignedTo: formData.get("assignedTo") ?? undefined,
  };

  const parsed = updateSchema.safeParse(raw);
  if (!parsed.success) return { error: "No se pudo actualizar el ticket." };

  const { ticketId, status, priority, assignedTo } = parsed.data;
  const ticket = getTicket(ticketId);
  if (!ticket) return { error: "El ticket no existe." };

  const sets: string[] = ["updated_at = datetime('now')"];
  const params: unknown[] = [];
  const changes: string[] = [];

  if (status && status !== ticket.status) {
    sets.push("status = ?");
    params.push(status);
    changes.push(`estado → ${status}`);
    // Al resolver o cerrar se marca la fecha; al reabrir se limpia.
    if (status === "resuelto" || status === "cerrado") {
      sets.push("closed_at = datetime('now')");
    } else {
      sets.push("closed_at = NULL");
    }
  }

  if (priority && priority !== ticket.priority) {
    sets.push("priority = ?");
    params.push(priority);
    changes.push(`prioridad → ${priority}`);
  }

  // 0 significa «sin asignar».
  if (assignedTo !== undefined) {
    const value = assignedTo > 0 ? assignedTo : null;
    if (value !== ticket.assigned_to) {
      sets.push("assigned_to = ?");
      params.push(value);
      changes.push(value ? `asignado a #${value}` : "sin asignar");
    }
  }

  if (!changes.length) return { ok: true };

  params.push(ticketId);
  db.prepare(`UPDATE tickets SET ${sets.join(", ")} WHERE id = ?`).run(...params);

  // A quien le asignan un caso se le avisa, salvo que se lo asigne a sí mismo.
  if (assignedTo && assignedTo > 0 && assignedTo !== ticket.assigned_to && assignedTo !== user.id) {
    notificar(assignedTo, {
      evento: "ticket_asignado",
      titulo: `${user.name} le asignó ${ticket.code}`,
      cuerpo: ticket.subject,
      enlace: `/portal/tickets/${ticketId}`,
    });
  }

  audit({
    actorId: user.id,
    actorName: user.name,
    action: "ticket.updated",
    entity: "ticket",
    entityId: ticket.code,
    detail: changes.join(", "),
  });

  revalidatePath(`/portal/tickets/${ticketId}`);
  revalidatePath("/portal");
  revalidatePath("/admin/tickets");
  revalidatePath(`/cuenta/tickets/${ticketId}`);
  return { ok: true };
}

/** Un ejecutivo toma un ticket sin asignar. */
export async function claimTicketAction(formData: FormData) {
  const user = await requireStaff();
  const ticketId = Number(formData.get("ticketId"));
  if (!Number.isInteger(ticketId) || ticketId <= 0) return;

  db.prepare(
    `UPDATE tickets
        SET assigned_to = ?,
            status = CASE WHEN status = 'abierto' THEN 'en_progreso' ELSE status END,
            updated_at = datetime('now')
      WHERE id = ?`,
  ).run(user.id, ticketId);

  audit({
    actorId: user.id,
    actorName: user.name,
    action: "ticket.claimed",
    entity: "ticket",
    entityId: ticketId,
  });

  revalidatePath(`/portal/tickets/${ticketId}`);
  revalidatePath("/portal");
}

export type { TicketPriority };
