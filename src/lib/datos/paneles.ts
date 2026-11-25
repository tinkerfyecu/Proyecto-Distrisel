import "server-only";
import { db } from "../db";
import type { AuditEntry } from "../types";
import { scalar } from "./comun";

/** Cifras de los paneles y la bitácora de auditoría. */

/* -------------------------------------------------------------- auditoría -- */

export function listAudit(limit = 40): AuditEntry[] {
  return db
    .prepare("SELECT * FROM audit_log ORDER BY created_at DESC, id DESC LIMIT ?")
    .all(limit) as AuditEntry[];
}

/* ------------------------------------------------------------ estadísticas -- */



export interface AdminStats {
  customers: number;
  pendingCustomers: number;
  staff: number;
  products: number;
  openTickets: number;
  unassignedTickets: number;
  urgentTickets: number;
  pendingOrders: number;
  totalOrders: number;
  newContacts: number;
  chatConversations: number;
  escalatedChats: number;
}

export function adminStats(): AdminStats {
  return {
    customers: scalar("SELECT COUNT(*) AS n FROM users WHERE role='customer'"),
    pendingCustomers: scalar(
      "SELECT COUNT(*) AS n FROM users WHERE role='customer' AND status='pending'",
    ),
    staff: scalar(
      "SELECT COUNT(*) AS n FROM users WHERE role IN ('employee','admin')",
    ),
    products: scalar("SELECT COUNT(*) AS n FROM products WHERE active=1"),
    openTickets: scalar(
      "SELECT COUNT(*) AS n FROM tickets WHERE status IN ('abierto','en_progreso','esperando_cliente')",
    ),
    unassignedTickets: scalar(
      "SELECT COUNT(*) AS n FROM tickets WHERE assigned_to IS NULL AND status NOT IN ('resuelto','cerrado')",
    ),
    urgentTickets: scalar(
      "SELECT COUNT(*) AS n FROM tickets WHERE priority='urgente' AND status NOT IN ('resuelto','cerrado')",
    ),
    pendingOrders: scalar(
      "SELECT COUNT(*) AS n FROM orders WHERE status IN ('pendiente','cotizado')",
    ),
    totalOrders: scalar("SELECT COUNT(*) AS n FROM orders"),
    // Mensajes de la web: tickets del canal «contacto» que siguen abiertos.
    newContacts: scalar(
      "SELECT COUNT(*) AS n FROM tickets WHERE canal = 'contacto' AND status IN ('abierto','en_progreso','esperando_cliente')",
    ),
    chatConversations: scalar("SELECT COUNT(*) AS n FROM chat_conversations"),
    escalatedChats: scalar(
      "SELECT COUNT(*) AS n FROM chat_conversations WHERE escalated=1",
    ),
  };
}

export interface StaffStats {
  assignedOpen: number;
  unassigned: number;
  urgent: number;
  waitingCustomer: number;
  resolvedThisWeek: number;
  ordersToQuote: number;
}

export function staffStats(userId: number): StaffStats {
  return {
    assignedOpen: scalar(
      `SELECT COUNT(*) AS n FROM tickets
        WHERE assigned_to = ? AND status IN ('abierto','en_progreso','esperando_cliente')`,
      userId,
    ),
    unassigned: scalar(
      `SELECT COUNT(*) AS n FROM tickets
        WHERE assigned_to IS NULL AND status NOT IN ('resuelto','cerrado')`,
    ),
    urgent: scalar(
      `SELECT COUNT(*) AS n FROM tickets
        WHERE priority='urgente' AND status NOT IN ('resuelto','cerrado')`,
    ),
    waitingCustomer: scalar(
      `SELECT COUNT(*) AS n FROM tickets
        WHERE assigned_to = ? AND status = 'esperando_cliente'`,
      userId,
    ),
    resolvedThisWeek: scalar(
      `SELECT COUNT(*) AS n FROM tickets
        WHERE assigned_to = ? AND status IN ('resuelto','cerrado')
          AND updated_at >= datetime('now','-7 days')`,
      userId,
    ),
    ordersToQuote: scalar(
      "SELECT COUNT(*) AS n FROM orders WHERE status = 'pendiente'",
    ),
  };
}

export interface CustomerStats {
  openTickets: number;
  totalTickets: number;
  activeOrders: number;
  totalOrders: number;
  volumeThisYear: number;
}

/**
 * Con `empresaId`, lo de solicitudes cuenta las de toda la empresa —es lo que
 * ve el cliente en su lista— y lo de tickets sigue siendo solo suyo, porque los
 * tickets no se comparten.
 */
export function customerStats(userId: number, empresaId?: number | null): CustomerStats {
  const quien = empresaId
    ? "user_id IN (SELECT id FROM users WHERE empresa_id = ?)"
    : "user_id = ?";
  const dueño = empresaId ?? userId;
  const volume = db
    .prepare(
      `SELECT COALESCE(SUM(quantity), 0) AS n FROM orders
        WHERE ${quien} AND status IN ('confirmado','despachado','entregado')
          AND created_at >= date('now','start of year')`,
    )
    .get(dueño) as { n: number };
  return {
    openTickets: scalar(
      `SELECT COUNT(*) AS n FROM tickets
        WHERE user_id = ? AND status IN ('abierto','en_progreso','esperando_cliente')`,
      userId,
    ),
    totalTickets: scalar(
      "SELECT COUNT(*) AS n FROM tickets WHERE user_id = ?",
      userId,
    ),
    activeOrders: scalar(
      `SELECT COUNT(*) AS n FROM orders
        WHERE ${quien} AND status IN ('pendiente','cotizado','confirmado','despachado')`,
      dueño,
    ),
    totalOrders: scalar(`SELECT COUNT(*) AS n FROM orders WHERE ${quien}`, dueño),
    volumeThisYear: volume.n,
  };
}

/** Distribución de tickets por estado, para la barra del panel admin. */
export function ticketsByStatus(): { status: string; n: number }[] {
  return db
    .prepare(
      "SELECT status, COUNT(*) AS n FROM tickets GROUP BY status ORDER BY n DESC",
    )
    .all() as { status: string; n: number }[];
}

/** Conversaciones del chatbot, para la vista de administración. */
