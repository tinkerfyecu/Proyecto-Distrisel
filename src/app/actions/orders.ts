"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, db, nextCode } from "@/lib/db";
import { requireRole, requireStaff } from "@/lib/auth";
import { ESTADOS_QUE_FACTURAN, getOrder, getProduct, getUser, posiblesDuplicados } from "@/lib/data";
import { avisarVenta } from "@/lib/integraciones/procesar";
import {
  aprobarPrecio,
  cambiarEtapa,
  etapaDe,
  fijarPrecio,
  pedirCancelacion,
  registrarEventoPedido,
  resolverCancelacion,
} from "@/lib/pedidos/etapas";
import { cancelableDirecto, etapaDeEstado } from "@/lib/cotizaciones/reglas";

/**
 * Un campo numérico opcional de un formulario.
 *
 * `z.coerce.number()` convierte la cadena vacía en 0, así que un precio que se
 * deja en blanco se guardaría como una cotización de cero dólares en lugar de
 * como «sin cotizar». Hay que descartar el vacío antes de convertir.
 */
const numeroOpcional = (max: number) =>
  z.preprocess(
    (v) => (v === "" || v == null ? undefined : v),
    z.coerce.number().min(0).max(max).optional(),
  );

/** Una solicitud en curso que se parece a la que se iba a enviar. */
export interface Parecida {
  code: string;
  quien: string;
  propia: boolean;
  cantidad: number;
  unidad: string;
  entrega: string | null;
  estado: string;
}

export interface OrderState {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
  code?: string;
  /** Si las hay, la solicitud no se envió: se espera a que la persona confirme. */
  parecidas?: Parecida[];
  /** Lo que se escribió, para no perderlo al volver con un aviso. */
  valores?: Record<string, string>;
}

/* ------------------------------------------------ crear (cliente) -------- */

const createSchema = z.object({
  productId: z.coerce.number().int().positive("Seleccione un producto."),
  quantity: z.coerce
    .number()
    .positive("Indique un volumen mayor que cero.")
    .max(10_000_000, "El volumen indicado es demasiado alto."),
  deliveryAddress: z
    .string()
    .trim()
    .min(8, "Indique la dirección o el punto de entrega.")
    .max(300),
  deliveryDate: z.string().trim().max(20).optional(),
  notes: z.string().trim().max(1000).optional(),
});

export async function createOrderAction(
  _prev: OrderState,
  formData: FormData,
): Promise<OrderState> {
  const user = await requireRole("customer");

  if (user.status === "pending") {
    return {
      error:
        "Su cuenta está en revisión. Mientras tanto puede pedir cotizaciones y negociarlas; los pedidos se habilitan cuando Distrisel apruebe su cuenta.",
    };
  }

  const valores: Record<string, string> = {};
  for (const campo of ["productId", "quantity", "deliveryAddress", "deliveryDate", "notes"]) {
    valores[campo] = String(formData.get(campo) ?? "");
  }

  const parsed = createSchema.safeParse({
    productId: formData.get("productId"),
    quantity: formData.get("quantity"),
    deliveryAddress: formData.get("deliveryAddress"),
    deliveryDate: formData.get("deliveryDate") || undefined,
    notes: formData.get("notes") || undefined,
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]);
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { fieldErrors, valores };
  }

  const data = parsed.data;
  const product = getProduct(data.productId);
  if (!product || !product.active) {
    return { fieldErrors: { productId: "El producto no está disponible." }, valores };
  }

  if (data.quantity < product.min_order) {
    return {
      fieldErrors: {
        quantity: `El volumen mínimo referencial para ${product.name} es ${product.min_order} ${product.unit}es.`,
      },
      valores,
    };
  }

  // Antes de registrarla, lo que ya pidió alguien de la empresa. Se pregunta
  // en vez de impedirlo: dos despachos del mismo producto la misma semana
  // pueden ser justo lo que se necesita, y eso solo lo sabe quien pide.
  const confirmada =
    formData.get("confirmarParecida") === `${product.id}|${data.deliveryDate ?? ""}`;
  if (!confirmada) {
    const parecidas = posiblesDuplicados(user, product.id, data.deliveryDate || null);
    if (parecidas.length > 0) {
      return {
        valores,
        parecidas: parecidas.map((o) => ({
          code: o.code,
          quien: o.customer_name,
          propia: o.user_id === user.id,
          cantidad: o.quantity,
          unidad: o.unit,
          entrega: o.delivery_date,
          estado: o.status,
        })),
      };
    }
  }

  // Un pedido directo, sin cotización previa: nace sin precio y pendiente de
  // confirmación. Distrisel le pone precio y el cliente lo aprueba antes de
  // que se confirme; nada se confirma con un precio que el cliente no vio.
  const code = nextCode("SC", "orders");
  const insertado = db.prepare(
    `INSERT INTO orders
       (code, user_id, product_id, quantity, unit, delivery_address, delivery_date, notes, status, etapa)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pendiente', 'pendiente_confirmacion')`,
  ).run(
    code,
    user.id,
    product.id,
    data.quantity,
    product.unit,
    data.deliveryAddress,
    data.deliveryDate || null,
    data.notes ?? "",
  );
  registrarEventoPedido(Number(insertado.lastInsertRowid), {
    anterior: null,
    nueva: "pendiente_confirmacion",
    actorId: user.id,
    actorNombre: user.name,
    motivo: "Pedido directo del cliente",
  });

  audit({
    actorId: user.id,
    actorName: user.name,
    action: "order.created",
    entity: "order",
    entityId: code,
    // Queda dicho si se envió sabiendo que había otra parecida: si luego resulta
    // un despacho de más, se ve que no fue por no saberlo.
    detail:
      `${data.quantity} ${product.unit}es de ${product.name}` +
      (confirmada ? " · enviada pese a otra en curso" : ""),
  });

  revalidatePath("/cuenta/pedidos");
  revalidatePath("/cuenta");
  revalidatePath("/portal/pedidos");
  revalidatePath("/admin");
  return { ok: true, code };
}

/* ------------------------------- crear (personal interno) ---------------- */

/**
 * La mayoría de las ventas no entran por el portal: llegan por teléfono, por
 * WhatsApp o en una visita del ejecutivo. Sin esta pantalla el sistema solo
 * vería la parte del negocio que el cliente teclea él mismo, que es la menor, y
 * la analítica mediría una realidad falsa.
 */
const staffCreateSchema = z.object({
  customerId: z.coerce.number().int().positive("Seleccione el cliente."),
  productId: z.coerce.number().int().positive("Seleccione un producto."),
  quantity: z.coerce
    .number()
    .positive("Indique un volumen mayor que cero.")
    .max(10_000_000, "El volumen indicado es demasiado alto."),
  unitPrice: numeroOpcional(1000),
  deliveryAddress: z
    .string()
    .trim()
    .min(8, "Indique la dirección o el punto de entrega.")
    .max(300),
  deliveryDate: z.string().trim().max(20).optional(),
  notes: z.string().trim().max(1000).optional(),
  channel: z.enum(["web", "telefono", "correo", "visita", "whatsapp"]),
  status: z.enum(["pendiente", "cotizado", "confirmado", "despachado", "entregado"]),
  assignedTo: z.coerce.number().int().optional(),
});

export async function createStaffOrderAction(
  _prev: OrderState,
  formData: FormData,
): Promise<OrderState> {
  const user = await requireStaff();

  const parsed = staffCreateSchema.safeParse({
    customerId: formData.get("customerId"),
    productId: formData.get("productId"),
    quantity: formData.get("quantity"),
    unitPrice: formData.get("unitPrice") === null ? undefined : formData.get("unitPrice"),
    deliveryAddress: formData.get("deliveryAddress"),
    deliveryDate: formData.get("deliveryDate") || undefined,
    notes: formData.get("notes") || undefined,
    channel: formData.get("channel") || "telefono",
    status: formData.get("status") || "cotizado",
    assignedTo: formData.get("assignedTo") ?? undefined,
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]);
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { fieldErrors };
  }

  const data = parsed.data;

  const customer = db
    .prepare("SELECT id, name, company, role, status FROM users WHERE id = ?")
    .get(data.customerId) as
    | { id: number; name: string; company: string | null; role: string; status: string }
    | undefined;
  if (!customer || customer.role !== "customer") {
    return { fieldErrors: { customerId: "Ese cliente no existe." } };
  }
  if (customer.status === "suspended") {
    return {
      fieldErrors: { customerId: "La cuenta del cliente está suspendida." },
    };
  }

  const product = getProduct(data.productId);
  if (!product || !product.active) {
    return { fieldErrors: { productId: "El producto no está disponible." } };
  }

  // El mínimo del catálogo es referencial: el personal puede saltárselo, pero
  // deja constancia en la bitácora para que la excepción sea visible.
  const bajoMinimo = data.quantity < product.min_order;

  const precio = data.unitPrice === undefined ? null : data.unitPrice;
  const total = precio == null ? null : Math.round(precio * data.quantity * 100) / 100;

  // Sin precio no hay cotización, así que el estado no puede ir más allá.
  const status = total == null && data.status !== "pendiente" ? "pendiente" : data.status;
  // Una venta que el personal registra ya cerrada —por teléfono, en una
  // visita— lleva el precio acordado con el cliente por ese canal.
  const etapa = etapaDeEstado(status);
  const aprobada = status !== "pendiente" && status !== "cotizado";
  if (data.assignedTo && data.assignedTo > 0) {
    const quien = getUser(data.assignedTo);
    if (!quien || (quien.role !== "employee" && quien.role !== "admin") || quien.status !== "active") {
      return { fieldErrors: { assignedTo: "Asigne a alguien del personal con la cuenta activa." } };
    }
  }

  const code = nextCode("SC", "orders");
  const insertada = db.prepare(
    `INSERT INTO orders
       (code, user_id, product_id, quantity, unit, delivery_address, delivery_date,
        notes, status, quoted_total, unit_price, channel, created_by, assigned_to, etapa,
        precio_aprobado_el, precio_aprobado_por, entregado_el)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    code,
    customer.id,
    product.id,
    data.quantity,
    product.unit,
    data.deliveryAddress,
    data.deliveryDate || null,
    data.notes ?? "",
    status,
    total,
    precio,
    data.channel,
    user.id,
    data.assignedTo && data.assignedTo > 0 ? data.assignedTo : user.id,
    etapa,
    aprobada ? new Date().toISOString().slice(0, 19).replace("T", " ") : null,
    aprobada ? `${data.channel} (registrado por ${user.name})` : null,
    status === "entregado" ? new Date().toISOString().slice(0, 19).replace("T", " ") : null,
  );
  registrarEventoPedido(Number(insertada.lastInsertRowid), {
    anterior: null,
    nueva: etapa,
    actorId: user.id,
    actorNombre: user.name,
    motivo: `Venta registrada por el personal (${data.channel})`,
  });

  audit({
    actorId: user.id,
    actorName: user.name,
    action: "order.created_by_staff",
    entity: "order",
    entityId: code,
    detail:
      `${data.quantity} ${product.unit}es de ${product.name} para ${customer.company ?? customer.name}` +
      ` · ${data.channel}` +
      (total != null ? ` · $${total}` : " · sin cotizar") +
      (bajoMinimo ? ` · bajo el mínimo de ${product.min_order}` : ""),
  });

  // Una venta registrada ya despachada se factura en el acto (o queda en la
  // bandeja hasta que haya sistema de facturación conectado).
  if ((ESTADOS_QUE_FACTURAN as readonly string[]).includes(status)) avisarVenta(Number(insertada.lastInsertRowid));

  revalidatePath("/portal/pedidos");
  revalidatePath("/admin/negocio");
  revalidatePath("/cuenta/pedidos");
  revalidatePath("/cuenta");
  revalidatePath("/admin");
  return { ok: true, code };
}

/* -------------------------------- actualizar (personal interno) ---------- */

const CANALES_APROBACION = ["telefono", "correo", "visita", "whatsapp", "plataforma"] as const;

const updateSchema = z.object({
  orderId: z.coerce.number().int().positive(),
  etapa: z
    .enum([
      "pendiente_confirmacion",
      "cambios_pendientes",
      "confirmado",
      "en_preparacion",
      "vehiculo_asignado",
      "en_camino",
      "entregado",
      "fallido",
      "reprogramado",
      "cancelado",
      "rechazado",
    ])
    .optional(),
  motivo: z.string().trim().max(500).optional(),
  interno: z.string().trim().max(500).optional(),
  // `vaciarCotizacion` distingue «no toques la cotización» (campo ausente) de
  // «bórrala» (campo presente y vacío), que numeroOpcional no puede expresar.
  quotedTotal: numeroOpcional(10_000_000),
  vaciarCotizacion: z.coerce.boolean().optional(),
  aprobadoPor: z.enum(CANALES_APROBACION).optional(),
  assignedTo: z.coerce.number().int().optional(),
});

/**
 * El personal cambia un pedido: responsable, precio y etapa, en ese orden, para
 * que en un mismo envío se pueda poner el precio, registrar que el cliente lo
 * aprobó por teléfono y confirmarlo. Cada parte pasa por su regla
 * (src/lib/pedidos/etapas.ts): el precio solo cambia antes de confirmar, y una
 * etapa hacia atrás o fuera de su camino es una corrección y pide el motivo.
 */
export async function updateOrderAction(
  _prev: OrderState,
  formData: FormData,
): Promise<OrderState> {
  const user = await requireStaff();

  const parsed = updateSchema.safeParse({
    orderId: formData.get("orderId"),
    etapa: formData.get("etapa") || undefined,
    motivo: formData.get("motivo") || undefined,
    interno: formData.get("interno") || undefined,
    quotedTotal:
      formData.get("quotedTotal") === null
        ? undefined
        : formData.get("quotedTotal"),
    vaciarCotizacion: formData.get("quotedTotal") === "",
    aprobadoPor: formData.get("aprobadoPor") || undefined,
    assignedTo: formData.get("assignedTo") ?? undefined,
  });

  if (!parsed.success) return { error: "No se pudo actualizar la solicitud." };

  const { orderId, etapa, motivo, interno, quotedTotal, assignedTo, vaciarCotizacion, aprobadoPor } =
    parsed.data;
  const order = getOrder(orderId);
  if (!order) return { error: "La solicitud no existe." };
  const actor = { id: user.id, name: user.name, role: user.role };

  if (assignedTo !== undefined) {
    const value = assignedTo > 0 ? assignedTo : null;
    if (value !== order.assigned_to) {
      // Responsable es alguien del personal con la cuenta activa: antes se podía
      // «asignar» a un cliente, y un número inexistente rompía la base.
      if (value != null) {
        const quien = getUser(value);
        if (!quien || (quien.role !== "employee" && quien.role !== "admin") || quien.status !== "active") {
          return { error: "Solo se puede asignar a alguien del personal con la cuenta activa." };
        }
      }
      db.prepare("UPDATE orders SET assigned_to = ?, updated_at = datetime('now') WHERE id = ?").run(
        value,
        orderId,
      );
      audit({
        actorId: user.id,
        actorName: user.name,
        action: "order.updated",
        entity: "order",
        entityId: order.code,
        detail: value ? `asignada a #${value}` : "sin asignar",
      });
    }
  }

  if (quotedTotal !== undefined || vaciarCotizacion || aprobadoPor) {
    const total = vaciarCotizacion ? null : quotedTotal !== undefined ? quotedTotal : order.quoted_total;
    const r = fijarPrecio(orderId, actor, { total, aprobadoPor: aprobadoPor ?? null });
    if (!r.ok) return { error: r.error };
  }

  // Solo si se eligió otra etapa en el selector: un formulario que se envía
  // para cambiar el precio también lleva la etapa que tenía al pintarse.
  const etapaAnterior = formData.get("etapaAnterior");
  if (etapa && etapa !== etapaAnterior) {
    const r = cambiarEtapa(orderId, actor, etapa, { motivo, interno });
    if (!r.ok) return { error: r.error };
  }

  revalidatePath("/portal/pedidos", "layout");
  revalidatePath("/cuenta/pedidos", "layout");
  revalidatePath("/admin");
  return { ok: true };
}

/* ------------------------------------------------------ del cliente ------ */

/** El pedido, si es de este cliente. Los colegas lo ven, pero solo el dueño actúa. */
function pedidoPropio(user: Awaited<ReturnType<typeof requireRole>>, formData: FormData) {
  const order = getOrder(Number(formData.get("orderId")));
  if (!order || order.user_id !== user.id) return { user, order: null };
  return { user, order };
}

export interface AccionPedidoState {
  ok?: boolean;
  error?: string;
}

/**
 * El cliente cancela una solicitud que todavía no está confirmada. Una vez
 * confirmada ya no la cancela él: pide la cancelación y Distrisel la revisa.
 */
export async function cancelOrderAction(formData: FormData) {
  const { user, order } = pedidoPropio(await requireRole("customer"), formData);
  if (!order) return;
  if (!cancelableDirecto(etapaDe(order))) return;
  const r = cambiarEtapa(order.id, { id: user.id, name: user.name, role: user.role }, "cancelado", {
    motivo: "Cancelada por el cliente antes de confirmar",
    avisar: false,
  });
  if (r.ok) {
    audit({
      actorId: user.id,
      actorName: user.name,
      action: "order.cancelled",
      entity: "order",
      entityId: order.code,
    });
  }
  revalidatePath("/cuenta/pedidos", "layout");
  revalidatePath("/portal/pedidos", "layout");
}

export async function aprobarPrecioAction(
  _prev: AccionPedidoState,
  formData: FormData,
): Promise<AccionPedidoState> {
  const { user, order } = pedidoPropio(await requireRole("customer"), formData);
  if (!order) return { error: "Ese pedido no está entre los suyos." };
  if (user.status !== "active") return { error: "Su cuenta tiene que estar aprobada para aprobar un precio." };
  const r = aprobarPrecio(order.id, { id: user.id, name: user.name, role: user.role });
  if (!r.ok) return { error: r.error };
  revalidatePath("/cuenta/pedidos", "layout");
  revalidatePath("/portal/pedidos", "layout");
  return { ok: true };
}

export async function pedirCancelacionAction(
  _prev: AccionPedidoState,
  formData: FormData,
): Promise<AccionPedidoState> {
  const { user, order } = pedidoPropio(await requireRole("customer"), formData);
  if (!order) return { error: "Ese pedido no está entre los suyos." };
  const motivo = String(formData.get("motivo") ?? "").trim().slice(0, 500);
  if (motivo.length < 5) return { error: "Cuéntenos por qué quiere cancelarlo." };
  const r = pedirCancelacion(order.id, { id: user.id, name: user.name, role: user.role }, motivo);
  if (!r.ok) return { error: r.error };
  revalidatePath("/cuenta/pedidos", "layout");
  revalidatePath("/portal/pedidos", "layout");
  return { ok: true };
}

export async function resolverCancelacionAction(
  _prev: AccionPedidoState,
  formData: FormData,
): Promise<AccionPedidoState> {
  const user = await requireStaff();
  const orderId = Number(formData.get("orderId"));
  const aprobar = formData.get("decision") === "aprobar";
  const motivo = String(formData.get("motivo") ?? "").trim().slice(0, 500);
  if (!aprobar && motivo.length < 5) return { error: "Explique al cliente por qué no se cancela." };
  const r = resolverCancelacion(orderId, { id: user.id, name: user.name, role: user.role }, aprobar, motivo);
  if (!r.ok) return { error: r.error };
  revalidatePath("/portal/pedidos", "layout");
  revalidatePath("/cuenta/pedidos", "layout");
  return { ok: true };
}
