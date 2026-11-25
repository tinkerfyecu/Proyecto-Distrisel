import "server-only";
import { db } from "../db";
import type { Order, PublicUser } from "../types";

/** Solicitudes de combustible: listas, la que ve cada cliente y las parecidas a una nueva. */

/* ---------------------------------------------------------------- pedidos -- */

export interface OrderRow extends Order {
  product_name: string;
  product_slug: string;
  customer_name: string;
  /** El nombre de la empresa vinculada; si no hay, el que escribió el cliente. */
  customer_company: string | null;
  customer_empresa_id: number | null;
  assignee_name: string | null;
}

const ORDER_SELECT = `
  SELECT o.*,
         p.name    AS product_name,
         p.slug    AS product_slug,
         u.name    AS customer_name,
         COALESCE(e.nombre, u.company) AS customer_company,
         u.empresa_id AS customer_empresa_id,
         a.name    AS assignee_name
    FROM orders o
    JOIN products p ON p.id = o.product_id
    JOIN users    u ON u.id = o.user_id
    LEFT JOIN empresas e ON e.id = u.empresa_id
    LEFT JOIN users a ON a.id = o.assigned_to
`;

export function listOrders(filter?: {
  userId?: number;
  /** Las de todas las cuentas vinculadas a la empresa. */
  empresaId?: number;
  status?: string;
  assignedTo?: number;
}): OrderRow[] {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filter?.userId) {
    clauses.push("o.user_id = ?");
    params.push(filter.userId);
  }
  if (filter?.empresaId) {
    clauses.push("u.empresa_id = ?");
    params.push(filter.empresaId);
  }
  if (filter?.status) {
    clauses.push("o.status = ?");
    params.push(filter.status);
  }
  if (filter?.assignedTo) {
    clauses.push("o.assigned_to = ?");
    params.push(filter.assignedTo);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  return db
    .prepare(`${ORDER_SELECT} ${where} ORDER BY o.created_at DESC`)
    .all(...params) as OrderRow[];
}

export function getOrder(id: number): OrderRow | null {
  return (
    (db.prepare(`${ORDER_SELECT} WHERE o.id = ?`).get(id) as
      | OrderRow
      | undefined) ?? null
  );
}

/**
 * Las solicitudes que ve un cliente: las de toda su empresa si administración
 * lo vinculó a una, y si no, solo las suyas. Es la única puerta por la que un
 * cliente lee solicitudes: así nadie ve las de otra empresa por un descuido en
 * una página.
 */
export function solicitudesVisibles(user: Pick<PublicUser, "id" | "empresa_id">): OrderRow[] {
  return user.empresa_id
    ? listOrders({ empresaId: user.empresa_id })
    : listOrders({ userId: user.id });
}

/** Estados en los que una solicitud todavía va a acabar en un despacho. */
export const ESTADOS_EN_CURSO = ["pendiente", "cotizado", "confirmado", "despachado"] as const;

/** Cuántos días alrededor de la fecha de entrega cuentan como «la misma entrega». */
const DIAS_MISMA_ENTREGA = 3;
/** Una solicitud de hace más de esto ya no se toma por la misma, aunque siga abierta. */
const DIAS_RECIENTE = 21;

/**
 * Solicitudes en curso de la empresa que se parecen a la que se va a enviar:
 * mismo producto, pedidas hace poco y con una entrega cercana —o sin fecha, que
 * puede ser cualquiera—. Es lo que hay que enseñar antes de pedir otra vez.
 *
 * No se mira la dirección: la escribe cada uno a su manera y dos formas de decir
 * «Muelle 3» no coincidirían nunca. Mejor avisar de más y que la persona decida.
 */
export function posiblesDuplicados(
  user: Pick<PublicUser, "id" | "empresa_id">,
  productId: number,
  fechaEntrega: string | null,
): OrderRow[] {
  const estados = ESTADOS_EN_CURSO.map(() => "?").join(", ");
  const quien = user.empresa_id ? "u.empresa_id = ?" : "o.user_id = ?";
  const params: unknown[] = [user.empresa_id ?? user.id, productId, ...ESTADOS_EN_CURSO];
  let fecha = "";
  if (fechaEntrega) {
    fecha = `AND (o.delivery_date IS NULL OR o.delivery_date = ''
                  OR ABS(julianday(o.delivery_date) - julianday(?)) <= ${DIAS_MISMA_ENTREGA})`;
    params.push(fechaEntrega);
  }
  return db
    .prepare(
      `${ORDER_SELECT}
        WHERE ${quien} AND o.product_id = ? AND o.status IN (${estados})
          AND o.created_at >= datetime('now', '-${DIAS_RECIENTE} days')
          ${fecha}
        ORDER BY o.created_at DESC`,
    )
    .all(...params) as OrderRow[];
}
