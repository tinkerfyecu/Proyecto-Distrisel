import "server-only";
import { audit, db, getSetting } from "../db";
import { SITE_URL } from "../site-url";
import { ESTADOS_QUE_FACTURAN } from "../datos/integraciones";
import { encolarCorreo, notificar, notificarPersonal, quiereCorreo } from "../datos/avisos";
import { despacharCorreos } from "../avisos/correo";
import { avisarVenta } from "../integraciones/procesar";
import {
  ETAPA_PEDIDO,
  cancelacionSolicitable,
  estadoDeEtapa,
  etapaDeEstado,
  exigePrecioAprobado,
  precioEditable,
  tipoDeCambio,
  type EtapaPedido,
} from "../cotizaciones/reglas";

/**
 * Las etapas de un pedido. Todo cambio de etapa pasa por `cambiarEtapa()`:
 * comprueba que el paso tiene sentido, exige el motivo de una corrección,
 * escribe la etapa y el estado de siempre a la vez, deja el evento en el
 * historial —del que salen el seguimiento y la vista del cliente— y avisa.
 */

export interface ActorPedido {
  id: number;
  name: string;
  role: string;
}

export type ResultadoPedido = { ok: true } | { ok: false; error: string };
const fallo = (error: string): ResultadoPedido => ({ ok: false, error });

interface FilaPedido {
  id: number;
  code: string;
  user_id: number;
  status: string;
  etapa: EtapaPedido | null;
  quoted_total: number | null;
  quantity: number;
  precio_aprobado_el: string | null;
  cancelacion_pedida_el: string | null;
  assigned_to: number | null;
}

function leer(id: number): (FilaPedido & { etapa: EtapaPedido }) | null {
  const o = db
    .prepare(
      `SELECT id, code, user_id, status, etapa, quoted_total, quantity, precio_aprobado_el,
              cancelacion_pedida_el, assigned_to FROM orders WHERE id = ?`,
    )
    .get(id) as FilaPedido | undefined;
  if (!o) return null;
  return { ...o, etapa: o.etapa ?? etapaDeEstado(o.status) };
}

export function etapaDe(o: { etapa?: string | null; status: string }): EtapaPedido {
  return (o.etapa as EtapaPedido | null) ?? etapaDeEstado(o.status);
}

export function registrarEventoPedido(
  pedidoId: number,
  e: {
    anterior: EtapaPedido | null;
    nueva: EtapaPedido;
    actorId: number | null;
    actorNombre: string;
    motivo?: string;
    correccion?: boolean;
    interno?: string;
  },
): void {
  db.prepare(
    `INSERT INTO pedido_eventos (pedido_id, anterior, nueva, actor_id, actor_nombre, motivo, correccion, interno)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    pedidoId, e.anterior, e.nueva, e.actorId, e.actorNombre, e.motivo ?? "",
    e.correccion ? 1 : 0, e.interno ?? "",
  );
}

function diasSeguimientoTrasEntrega(): number {
  const crudo = getSetting("seguimiento_dias_tras_entrega", "7").trim();
  const n = Number(crudo);
  return crudo !== "" && Number.isFinite(n) && n >= 0 ? n : 7;
}

/** Lo que se le cuenta al cliente de cada etapa. Sin importes. */
const AVISO_AL_CLIENTE: Partial<Record<EtapaPedido, string>> = {
  cambios_pendientes: "Hay un precio o unas condiciones que tiene que aprobar en su cuenta.",
  confirmado: "Su pedido está confirmado.",
  en_preparacion: "Su pedido está en preparación.",
  vehiculo_asignado: "Su pedido tiene un vehículo asignado.",
  en_camino: "Su pedido va en camino.",
  entregado: "Su pedido fue entregado.",
  fallido: "No pudimos completar la entrega. Le contactaremos para reprogramarla.",
  reprogramado: "La entrega de su pedido se reprogramó.",
  cancelado: "Su pedido se canceló.",
  rechazado: "Su pedido no pudo aceptarse.",
};

function avisarDelPedido(o: FilaPedido, etapa: EtapaPedido): void {
  const texto = AVISO_AL_CLIENTE[etapa];
  if (!texto) return;
  const titulo = `${o.code}: ${ETAPA_PEDIDO[etapa].nombre}`;
  notificar(o.user_id, { evento: `pedido_${etapa}`, titulo, cuerpo: texto, enlace: `/cuenta/pedidos/${o.id}` });
  if (!quiereCorreo(o.user_id)) return;
  const u = db.prepare("SELECT email, name FROM users WHERE id = ?").get(o.user_id) as
    | { email: string; name: string }
    | undefined;
  if (!u) return;
  encolarCorreo({
    // Una por evento: un reintento no repite el correo, pero volver a pasar
    // por la misma etapa tras una corrección sí avisa otra vez.
    clave: `pedido:${o.id}:${etapa}:${Date.now()}`,
    destinatario: u.email,
    asunto: titulo,
    cuerpo: `Hola ${u.name}:\n\n${texto}\n\nPedido ${o.code}. Puede verlo en su cuenta: ${SITE_URL}/cuenta/pedidos/${o.id}\n\nDistrisel S.A.`,
    evento: `pedido_${etapa}`,
  });
}

/**
 * Cambiar la etapa. Lo normal —avanzar por el camino, cancelar antes de salir,
 * marcar una entrega fallida— no pide explicación; lo demás es una corrección
 * y sí la pide, y queda marcada como tal en el historial.
 */
export function cambiarEtapa(
  pedidoId: number,
  actor: ActorPedido,
  nueva: EtapaPedido,
  datos: { motivo?: string; interno?: string; avisar?: boolean } = {},
): ResultadoPedido {
  if (!(nueva in ETAPA_PEDIDO)) return fallo("Esa etapa no existe.");
  let facturar = false;
  const r = db.transaction((): ResultadoPedido => {
    const o = leer(pedidoId);
    if (!o) return fallo("El pedido no existe.");
    const tipo = tipoDeCambio(o.etapa, nueva);
    if (tipo === "igual") return { ok: true };
    const motivo = (datos.motivo ?? "").trim();
    if (tipo === "correccion" && motivo.length < 5) {
      return fallo(
        `Pasar de «${ETAPA_PEDIDO[o.etapa].nombre}» a «${ETAPA_PEDIDO[nueva].nombre}» es una corrección: explique el motivo.`,
      );
    }
    if (exigePrecioAprobado(nueva) && (o.quoted_total == null || !o.precio_aprobado_el)) {
      return fallo(
        o.quoted_total == null
          ? "Sin precio no se puede confirmar: póngale precio primero."
          : "El cliente tiene que aprobar el precio antes de confirmar (o registre que lo aprobó por teléfono).",
      );
    }
    const status = estadoDeEtapa(nueva, o.quoted_total != null);
    const terminada = nueva === "cancelado" || nueva === "rechazado";
    db.prepare(
      `UPDATE orders SET etapa = ?, status = ?, updated_at = datetime('now'),
              entregado_el = CASE WHEN ? = 'entregado' THEN datetime('now') ELSE entregado_el END,
              cancelacion_pedida_el = CASE WHEN ? THEN NULL ELSE cancelacion_pedida_el END,
              cancelacion_motivo = CASE WHEN ? THEN NULL ELSE cancelacion_motivo END
        WHERE id = ?`,
    ).run(nueva, status, nueva, terminada ? 1 : 0, terminada ? 1 : 0, o.id);
    registrarEventoPedido(o.id, {
      anterior: o.etapa,
      nueva,
      actorId: actor.id,
      actorNombre: actor.name,
      motivo,
      correccion: tipo === "correccion",
      interno: datos.interno,
    });
    // El seguimiento dura lo que dura el despacho y unos días más; si una
    // corrección lo devuelve al camino, vuelve a no tener fecha de fin.
    if (nueva === "entregado" || terminada) {
      db.prepare(
        `UPDATE enlaces_privados SET vence_el = datetime('now', '+' || ? || ' days')
          WHERE tipo = 'seguimiento' AND pedido_id = ? AND revocado_el IS NULL AND vence_el IS NULL`,
      ).run(diasSeguimientoTrasEntrega(), o.id);
    } else {
      db.prepare(
        `UPDATE enlaces_privados SET vence_el = NULL
          WHERE tipo = 'seguimiento' AND pedido_id = ? AND revocado_el IS NULL AND vence_el > datetime('now')`,
      ).run(o.id);
    }
    audit({
      actorId: actor.id,
      actorName: actor.name,
      action: tipo === "correccion" ? "order.etapa_corregida" : "order.etapa",
      entity: "order",
      entityId: o.code,
      detail: `${o.etapa} → ${nueva}${motivo ? ` · ${motivo}` : ""}`,
    });
    if (datos.avisar !== false && actor.id !== o.user_id) avisarDelPedido(o, nueva);
    facturar = (ESTADOS_QUE_FACTURAN as readonly string[]).includes(status);
    return { ok: true };
  }).immediate();
  if (r.ok) {
    despacharCorreos();
    // Al despacharla se factura, una sola vez (índice único de la bandeja).
    if (facturar) avisarVenta(pedidoId);
  }
  return r;
}

/**
 * Poner o cambiar el precio antes de confirmar. Después de confirmar el precio
 * queda fijado: cambiarlo descuadraría lo que ya se facturó en Listo Soft. Un
 * precio nuevo vuelve a pedir la aprobación del cliente, salvo que el personal
 * registre que ya lo aprobó (por teléfono, en una visita).
 */
export function fijarPrecio(
  pedidoId: number,
  actor: ActorPedido,
  datos: { total: number | null; aprobadoPor: string | null },
): ResultadoPedido {
  const r = db.transaction((): ResultadoPedido => {
    const o = leer(pedidoId);
    if (!o) return fallo("El pedido no existe.");
    const cambia = datos.total !== o.quoted_total;
    if (!cambia && (!datos.aprobadoPor || o.precio_aprobado_el)) return { ok: true };
    if (cambia && !precioEditable(o.etapa)) {
      return fallo("El precio quedó fijado al confirmar el pedido. Si hay que corregirlo, hágalo en Listo Soft con una nota de crédito.");
    }
    if (datos.aprobadoPor && datos.total == null) return fallo("Sin precio no hay nada que aprobar.");
    const unitario =
      datos.total == null || !o.quantity ? null : Math.round((datos.total / o.quantity) * 10000) / 10000;
    const nueva: EtapaPedido = datos.aprobadoPor || datos.total == null
      ? (precioEditable(o.etapa) ? "pendiente_confirmacion" : o.etapa)
      : "cambios_pendientes";
    db.prepare(
      `UPDATE orders SET quoted_total = ?, unit_price = ?, etapa = ?, status = ?,
              precio_aprobado_el = ?, precio_aprobado_por = ?, updated_at = datetime('now')
        WHERE id = ?`,
    ).run(
      datos.total, unitario, nueva, estadoDeEtapa(nueva, datos.total != null),
      datos.aprobadoPor ? new Date().toISOString().slice(0, 19).replace("T", " ") : null,
      datos.aprobadoPor ? `${datos.aprobadoPor} (registrado por ${actor.name})` : null,
      o.id,
    );
    if (nueva !== o.etapa) {
      registrarEventoPedido(o.id, {
        anterior: o.etapa, nueva, actorId: actor.id, actorNombre: actor.name,
        motivo: datos.aprobadoPor ? `Precio aprobado por el cliente (${datos.aprobadoPor})` : "Precio nuevo por aprobar",
      });
    }
    audit({
      actorId: actor.id,
      actorName: actor.name,
      action: "order.updated",
      entity: "order",
      entityId: o.code,
      detail: [
        cambia ? (datos.total == null ? "cotización borrada" : `cotización $${datos.total}`) : null,
        datos.aprobadoPor ? `aprobada por el cliente (${datos.aprobadoPor})` : null,
      ].filter(Boolean).join(", "),
    });
    if (nueva === "cambios_pendientes") avisarDelPedido(o, "cambios_pendientes");
    return { ok: true };
  }).immediate();
  if (r.ok) despacharCorreos();
  return r;
}

/** El cliente aprueba el precio que le propuso Distrisel. */
export function aprobarPrecio(pedidoId: number, cliente: ActorPedido): ResultadoPedido {
  return db.transaction((): ResultadoPedido => {
    const o = leer(pedidoId);
    if (!o) return fallo("El pedido no existe.");
    if (o.etapa !== "cambios_pendientes" || o.quoted_total == null) {
      return fallo("No hay ningún precio por aprobar.");
    }
    db.prepare(
      `UPDATE orders SET etapa = 'pendiente_confirmacion', status = 'cotizado',
              precio_aprobado_el = datetime('now'), precio_aprobado_por = ?, updated_at = datetime('now')
        WHERE id = ?`,
    ).run(`cliente: ${cliente.name}`, o.id);
    registrarEventoPedido(o.id, {
      anterior: o.etapa, nueva: "pendiente_confirmacion", actorId: cliente.id, actorNombre: cliente.name,
      motivo: "Precio aprobado por el cliente",
    });
    audit({
      actorId: cliente.id, actorName: cliente.name, action: "order.precio_aprobado",
      entity: "order", entityId: o.code, detail: `$${o.quoted_total}`,
    });
    notificarPersonal(
      { evento: "precio_aprobado", titulo: `${o.code}: el cliente aprobó el precio`, enlace: `/portal/pedidos/${o.id}` },
      { responsable: o.assigned_to },
    );
    return { ok: true };
  }).immediate();
}

export function pedirCancelacion(pedidoId: number, cliente: ActorPedido, motivo: string): ResultadoPedido {
  return db.transaction((): ResultadoPedido => {
    const o = leer(pedidoId);
    if (!o) return fallo("El pedido no existe.");
    if (!cancelacionSolicitable(o.etapa)) {
      return fallo("Este pedido ya salió o ya terminó: llámenos si hay un problema con la entrega.");
    }
    if (o.cancelacion_pedida_el) return fallo("Ya pidió la cancelación; Distrisel la está revisando.");
    db.prepare(
      `UPDATE orders SET cancelacion_pedida_el = datetime('now'), cancelacion_motivo = ?, updated_at = datetime('now')
        WHERE id = ?`,
    ).run(motivo, o.id);
    registrarEventoPedido(o.id, {
      anterior: o.etapa, nueva: o.etapa, actorId: cliente.id, actorNombre: cliente.name,
      motivo: `Cancelación solicitada: ${motivo}`,
    });
    audit({
      actorId: cliente.id, actorName: cliente.name, action: "order.cancelacion_pedida",
      entity: "order", entityId: o.code, detail: motivo,
    });
    notificarPersonal(
      { evento: "cancelacion_pedida", titulo: `${o.code}: el cliente pide cancelar`, cuerpo: motivo, enlace: `/portal/pedidos/${o.id}` },
      { responsable: o.assigned_to },
    );
    return { ok: true };
  }).immediate();
}

/** Distrisel decide sobre una cancelación pedida. Aprobarla es cancelar. */
export function resolverCancelacion(
  pedidoId: number,
  actor: ActorPedido,
  aprobar: boolean,
  motivo: string,
): ResultadoPedido {
  const o = leer(pedidoId);
  if (!o?.cancelacion_pedida_el) return fallo("No hay ninguna cancelación pendiente.");
  if (aprobar) return cambiarEtapa(pedidoId, actor, "cancelado", { motivo: motivo || "Cancelación pedida por el cliente" });
  const r = db.transaction((): ResultadoPedido => {
    db.prepare(
      "UPDATE orders SET cancelacion_pedida_el = NULL, cancelacion_motivo = NULL, updated_at = datetime('now') WHERE id = ?",
    ).run(o.id);
    registrarEventoPedido(o.id, {
      anterior: o.etapa, nueva: o.etapa, actorId: actor.id, actorNombre: actor.name,
      motivo: `Cancelación no aprobada: ${motivo}`,
    });
    audit({
      actorId: actor.id, actorName: actor.name, action: "order.cancelacion_rechazada",
      entity: "order", entityId: o.code, detail: motivo,
    });
    notificar(o.user_id, {
      evento: "cancelacion_rechazada",
      titulo: `${o.code}: no pudimos cancelar el pedido`,
      cuerpo: motivo,
      enlace: `/cuenta/pedidos/${o.id}`,
    });
    return { ok: true };
  }).immediate();
  return r;
}

/* ---------------------------------------------------------- historial -- */

export interface EventoPedido {
  id: number;
  pedido_id: number;
  anterior: EtapaPedido | null;
  nueva: EtapaPedido;
  actor_id: number | null;
  actor_nombre: string;
  motivo: string;
  correccion: number;
  interno: string;
  creado: string;
}

export function eventosDe(pedidoId: number): EventoPedido[] {
  return db
    .prepare("SELECT * FROM pedido_eventos WHERE pedido_id = ? ORDER BY id")
    .all(pedidoId) as EventoPedido[];
}

/* -------------------------------------------------------- seguimiento -- */

/**
 * Lo único que ve quien abre un enlace de seguimiento. Se eligen las columnas
 * una a una —nunca `o.*`— para que un campo nuevo del pedido no acabe en la
 * página por descuido: ni importes, ni condiciones, ni la empresa, ni la
 * dirección, ni el vehículo, ni quién hizo cada cambio.
 */
export interface VistaSeguimiento {
  codigo: string;
  producto: string;
  cantidad: number;
  unidad: string;
  etapa: EtapaPedido;
  actualizado: string;
  pasos: { etapa: EtapaPedido; fecha: string }[];
}

export function vistaSeguimiento(pedidoId: number): VistaSeguimiento | null {
  const o = db
    .prepare(
      `SELECT o.code, o.etapa, o.status, o.quantity, o.unit, p.name AS producto
         FROM orders o JOIN products p ON p.id = o.product_id WHERE o.id = ?`,
    )
    .get(pedidoId) as
    | { code: string; etapa: string | null; status: string; quantity: number; unit: string; producto: string }
    | undefined;
  if (!o) return null;
  const pasos = (
    db
      .prepare(
        `SELECT nueva AS etapa, creado AS fecha FROM pedido_eventos
          WHERE pedido_id = ? AND (anterior IS NULL OR anterior <> nueva) ORDER BY id`,
      )
      .all(pedidoId) as { etapa: EtapaPedido; fecha: string }[]
  );
  return {
    codigo: o.code,
    producto: o.producto,
    cantidad: o.quantity,
    unidad: o.unit,
    etapa: etapaDe(o),
    actualizado: pasos.at(-1)?.fecha ?? "",
    pasos,
  };
}
