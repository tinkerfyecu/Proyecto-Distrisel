import "server-only";
import { db } from "../db";
import type { PublicUser } from "../types";
import {
  aSqlite,
  motivosDeProteccion,
  type EstadoCotizacion,
} from "../cotizaciones/reglas";

/**
 * Cotizaciones: lo que se lee. Lo que las cambia está en
 * `src/lib/cotizaciones/operaciones.ts`, con sus avisos.
 *
 * Un cliente lee cotizaciones solo por `cotizacionesVisibles()` y
 * `cotizacionDeCliente()`, como las solicitudes por `solicitudesVisibles()`:
 * las de su empresa si está vinculado, si no las suyas.
 */

export interface Cotizacion {
  id: number;
  code: string;
  user_id: number | null;
  vinculo_pendiente: number | null;
  contacto_nombre: string;
  contacto_correo: string;
  contacto_telefono: string | null;
  contacto_empresa: string | null;
  contacto_ruc: string | null;
  canal_preferido: string | null;
  product_id: number;
  cantidad: number;
  unidad: string;
  direccion_entrega: string;
  fecha_deseada: string | null;
  contacto_sitio: string | null;
  instrucciones: string;
  origen: "publico" | "cuenta" | "personal";
  estado: EstadoCotizacion;
  version_actual: number | null;
  asignada_a: number | null;
  respuesta_debida_el: string | null;
  escalada_el: string | null;
  borrar_desde: string | null;
  pedido_id: number | null;
  motivo_cierre: string | null;
  creada: string;
  actualizada: string;
}

export interface CotizacionFila extends Cotizacion {
  product_name: string;
  product_slug: string;
  cliente_nombre: string | null;
  cliente_estado: string | null;
  cliente_empresa_id: number | null;
  empresa_nombre: string | null;
  asignado_nombre: string | null;
  vence_el: string | null;
  total: number | null;
  retenciones_activas: number;
  cambios_abiertos: number;
  vinculo_estado: string | null;
  vinculo_nombre: string | null;
  pedido_code: string | null;
}

export interface Version {
  id: number;
  cotizacion_id: number;
  numero: number;
  product_id: number;
  product_name: string;
  cantidad: number;
  unidad: string;
  precio_unitario: number;
  subtotal: number;
  cargo_entrega: number;
  impuesto_porcentaje: number;
  impuestos: number;
  total: number;
  condiciones_pago: string;
  condiciones_entrega: string;
  otras_condiciones: string;
  emitida_el: string;
  vence_el: string;
  emitida_por: number | null;
  emisor_nombre: string | null;
  motivo: string;
  reemplazada_el: string | null;
}

export interface Mensaje {
  id: number;
  cotizacion_id: number;
  autor_tipo: "visitante" | "cliente" | "personal" | "sistema";
  autor_id: number | null;
  autor_nombre: string;
  tipo: string;
  cuerpo: string;
  cambios: string | null;
  version: number | null;
  resuelto_el: string | null;
  resolucion: string | null;
  creado: string;
}

export interface Aceptacion {
  id: number;
  cotizacion_id: number;
  version: number;
  tipo: "registro" | "aprobacion" | "aprobada";
  por: "visitante" | "cliente" | "personal";
  user_id: number | null;
  canal: string | null;
  nota: string;
  revalidada_hasta: string | null;
  revalidada_por: number | null;
  creada: string;
}

export interface Retencion {
  id: number;
  cotizacion_id: number;
  motivo: string;
  responsable_id: number | null;
  responsable_nombre: string | null;
  inicio: string;
  revisar_el: string;
  estado: "activa" | "liberada";
  resolucion: string | null;
  liberada_el: string | null;
}

const COT_SELECT = `
  SELECT c.*,
         p.name AS product_name, p.slug AS product_slug,
         u.name AS cliente_nombre, u.status AS cliente_estado, u.empresa_id AS cliente_empresa_id,
         e.nombre AS empresa_nombre,
         a.name AS asignado_nombre,
         v.vence_el, v.total,
         (SELECT COUNT(*) FROM retenciones r
           WHERE r.cotizacion_id = c.id AND r.estado = 'activa') AS retenciones_activas,
         (SELECT COUNT(*) FROM cotizacion_mensajes m
           WHERE m.cotizacion_id = c.id AND m.tipo = 'cambios' AND m.resuelto_el IS NULL) AS cambios_abiertos,
         vp.status AS vinculo_estado, vp.name AS vinculo_nombre,
         o.code AS pedido_code
    FROM cotizaciones c
    JOIN products p ON p.id = c.product_id
    LEFT JOIN users u ON u.id = c.user_id
    LEFT JOIN empresas e ON e.id = u.empresa_id
    LEFT JOIN users a ON a.id = c.asignada_a
    LEFT JOIN cotizacion_versiones v ON v.cotizacion_id = c.id AND v.numero = c.version_actual
    LEFT JOIN users vp ON vp.id = c.vinculo_pendiente
    LEFT JOIN orders o ON o.id = c.pedido_id
`;

export function getCotizacion(id: number): CotizacionFila | null {
  return (db.prepare(`${COT_SELECT} WHERE c.id = ?`).get(id) as CotizacionFila | undefined) ?? null;
}

/** Por qué no se puede borrar. Vacío si nada la protege. */
export function proteccionDe(c: CotizacionFila): string[] {
  return motivosDeProteccion({
    estado: c.estado,
    respuesta_debida_el: c.respuesta_debida_el,
    retenciones_activas: c.retenciones_activas,
    cuenta_en_revision:
      c.vinculo_estado === "pending" ||
      (c.estado === "aceptada_aprobacion" && c.cliente_estado === "pending"),
    pedido_id: c.pedido_id,
  });
}

/* ---------------------------------------------------------- personal -- */

export type Cola =
  | "activas"
  | "nuevas"
  | "esperando_distrisel"
  | "criticas"
  | "esperando_cliente"
  | "aceptadas"
  | "recuperables"
  | "retenidas"
  | "cerradas"
  | "todas";

export const COLAS: { clave: Cola; nombre: string }[] = [
  { clave: "activas", nombre: "Activas" },
  { clave: "nuevas", nombre: "Nuevas" },
  { clave: "esperando_distrisel", nombre: "Esperan a Distrisel" },
  { clave: "criticas", nombre: "Críticas" },
  { clave: "esperando_cliente", nombre: "Esperan al cliente" },
  { clave: "aceptadas", nombre: "Aceptadas" },
  { clave: "recuperables", nombre: "Recuperables" },
  { clave: "retenidas", nombre: "Retenidas" },
  { clave: "cerradas", nombre: "Cerradas" },
  { clave: "todas", nombre: "Todas" },
];

function condicionDeCola(cola: Cola): string {
  switch (cola) {
    case "activas":
      return "c.estado NOT IN ('rechazada','vencida','cerrada','convertida')";
    case "nuevas":
      return "c.estado IN ('recibida','en_revision','preparando')";
    case "esperando_distrisel":
      return "c.respuesta_debida_el IS NOT NULL";
    case "criticas":
      return "c.respuesta_debida_el IS NOT NULL AND c.respuesta_debida_el <= datetime('now')";
    case "esperando_cliente":
      return "c.estado IN ('cotizada','revisada') AND c.respuesta_debida_el IS NULL";
    case "aceptadas":
      return "c.estado IN ('aceptada_registro','aceptada_aprobacion','aceptada')";
    case "recuperables":
      return `c.estado IN ('vencida','rechazada','cerrada')
              AND (c.borrar_desde > datetime('now')
                   OR EXISTS (SELECT 1 FROM retenciones r WHERE r.cotizacion_id = c.id AND r.estado = 'activa'))`;
    case "retenidas":
      return "EXISTS (SELECT 1 FROM retenciones r WHERE r.cotizacion_id = c.id AND r.estado = 'activa')";
    case "cerradas":
      return "c.estado IN ('rechazada','vencida','cerrada','convertida')";
    default:
      return "1 = 1";
  }
}

export function listarCotizaciones(filtro: {
  cola?: Cola;
  q?: string;
  asignadaA?: number;
} = {}): CotizacionFila[] {
  const clausulas = [condicionDeCola(filtro.cola ?? "activas")];
  const params: unknown[] = [];
  if (filtro.asignadaA) {
    clausulas.push("c.asignada_a = ?");
    params.push(filtro.asignadaA);
  }
  const q = filtro.q?.trim();
  if (q) {
    clausulas.push(
      `(c.code LIKE ? OR c.contacto_nombre LIKE ? OR c.contacto_correo LIKE ?
        OR c.contacto_empresa LIKE ? OR e.nombre LIKE ? OR u.name LIKE ?)`,
    );
    const patron = `%${q}%`;
    params.push(patron, patron, patron, patron, patron, patron);
  }
  // Primero lo que se le debe al cliente y vence antes; luego lo más reciente.
  return db
    .prepare(
      `${COT_SELECT} WHERE ${clausulas.join(" AND ")}
        ORDER BY c.respuesta_debida_el IS NULL, c.respuesta_debida_el, c.actualizada DESC
        LIMIT 300`,
    )
    .all(...params) as CotizacionFila[];
}

export function contarCola(cola: Cola): number {
  return (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM cotizaciones c
           LEFT JOIN users u ON u.id = c.user_id LEFT JOIN empresas e ON e.id = u.empresa_id
          WHERE ${condicionDeCola(cola)}`,
      )
      .get() as { n: number }
  ).n;
}

/* ----------------------------------------------------------- clientes -- */

/**
 * Las cotizaciones que ve un cliente: las de su empresa si administración lo
 * vinculó a una, si no solo las suyas. Es la única puerta.
 */
export function cotizacionesVisibles(user: Pick<PublicUser, "id" | "empresa_id">): CotizacionFila[] {
  const donde = user.empresa_id ? "u.empresa_id = ?" : "c.user_id = ?";
  return db
    .prepare(`${COT_SELECT} WHERE ${donde} ORDER BY c.actualizada DESC`)
    .all(user.empresa_id ?? user.id) as CotizacionFila[];
}

/** Una cotización, si este cliente puede verla; si no, null, sin decir si existe. */
export function cotizacionDeCliente(
  user: Pick<PublicUser, "id" | "empresa_id">,
  id: number,
): CotizacionFila | null {
  const c = getCotizacion(id);
  if (!c) return null;
  if (c.user_id === user.id) return c;
  if (user.empresa_id && c.cliente_empresa_id === user.empresa_id) return c;
  return null;
}

/** Lo que espera una respuesta del cliente: para el panel y la campana. */
export function cotizacionesQueEsperanAlCliente(user: Pick<PublicUser, "id" | "empresa_id">): number {
  return cotizacionesVisibles(user).filter(
    (c) => (c.estado === "cotizada" || c.estado === "revisada") && c.vence_el && c.vence_el > aSqlite(new Date()),
  ).length;
}

/* ------------------------------------------------------------ detalle -- */

export function versionesDe(cotizacionId: number): Version[] {
  return db
    .prepare(
      `SELECT v.*, p.name AS product_name, u.name AS emisor_nombre
         FROM cotizacion_versiones v
         JOIN products p ON p.id = v.product_id
         LEFT JOIN users u ON u.id = v.emitida_por
        WHERE v.cotizacion_id = ? ORDER BY v.numero DESC`,
    )
    .all(cotizacionId) as Version[];
}

export function versionDe(cotizacionId: number, numero: number | null): Version | null {
  if (numero == null) return null;
  return (
    (db
      .prepare(
        `SELECT v.*, p.name AS product_name, u.name AS emisor_nombre
           FROM cotizacion_versiones v
           JOIN products p ON p.id = v.product_id
           LEFT JOIN users u ON u.id = v.emitida_por
          WHERE v.cotizacion_id = ? AND v.numero = ?`,
      )
      .get(cotizacionId, numero) as Version | undefined) ?? null
  );
}

export function mensajesDe(cotizacionId: number): Mensaje[] {
  return db
    .prepare("SELECT * FROM cotizacion_mensajes WHERE cotizacion_id = ? ORDER BY id")
    .all(cotizacionId) as Mensaje[];
}

export function aceptacionesDe(cotizacionId: number): Aceptacion[] {
  return db
    .prepare("SELECT * FROM aceptaciones WHERE cotizacion_id = ? ORDER BY id")
    .all(cotizacionId) as Aceptacion[];
}

export function aceptacionDe(cotizacionId: number, version: number | null): Aceptacion | null {
  if (version == null) return null;
  return (
    (db
      .prepare("SELECT * FROM aceptaciones WHERE cotizacion_id = ? AND version = ?")
      .get(cotizacionId, version) as Aceptacion | undefined) ?? null
  );
}

export function retencionesDe(cotizacionId: number): Retencion[] {
  return db
    .prepare(
      `SELECT r.*, u.name AS responsable_nombre FROM retenciones r
         LEFT JOIN users u ON u.id = r.responsable_id
        WHERE r.cotizacion_id = ? ORDER BY r.id DESC`,
    )
    .all(cotizacionId) as Retencion[];
}

/** Retenciones vivas cuya fecha de revisión ya pasó: alguien tiene que mirarlas. */
export function retencionesPorRevisar(): (Retencion & { code: string })[] {
  return db
    .prepare(
      `SELECT r.*, c.code, u.name AS responsable_nombre FROM retenciones r
         JOIN cotizaciones c ON c.id = r.cotizacion_id
         LEFT JOIN users u ON u.id = r.responsable_id
        WHERE r.estado = 'activa' AND r.revisar_el <= datetime('now')
        ORDER BY r.revisar_el`,
    )
    .all() as (Retencion & { code: string })[];
}
