import "server-only";
import { db } from "./db";
import type { Canal } from "./types";

/**
 * Analítica del negocio: qué se vende, a quién, por qué canal y quién lo
 * gestiona.
 *
 * Distinta de `analytics.ts`, que mide la audiencia del sitio. Aquí la unidad
 * es la solicitud de combustible, y el dinero solo cuenta cuando ya está
 * cotizado: una solicitud pendiente todavía no vale nada.
 */

// Las etiquetas de canal viven en `types.ts`, que no es server-only: los
// formularios del navegador también las necesitan.
export { CANALES, ETIQUETA_CANAL, type Canal } from "./types";

/** Estados que cuentan como venta cerrada. */
const CERRADOS = "('confirmado','despachado','entregado')";
/** Estados vivos: siguen dentro del embudo. */
const VIVOS = "('pendiente','cotizado','confirmado','despachado')";

const desde = (meses: number) => `-${Math.max(1, Math.round(meses))} months`;

export interface ResumenNegocio {
  ingresos: number;
  volumen: number;
  pedidos: number;
  entregados: number;
  ticketMedio: number;
  porCotizar: number;
  tasaCierre: number;
}

function resumenEntre(inicio: string, fin: string): ResumenNegocio {
  const f = db
    .prepare(/* sql */ `
      SELECT
        COUNT(*)                                                        AS pedidos,
        COALESCE(SUM(CASE WHEN status IN ${CERRADOS} THEN quoted_total END), 0) AS ingresos,
        COALESCE(SUM(CASE WHEN status IN ${CERRADOS} THEN quantity END), 0)     AS volumen,
        COALESCE(SUM(status = 'entregado'), 0)                          AS entregados,
        COALESCE(SUM(status = 'pendiente'), 0)                          AS por_cotizar,
        COALESCE(SUM(status IN ${CERRADOS}), 0)                         AS cerrados,
        COALESCE(SUM(status <> 'pendiente'), 0)                         AS cotizados
      FROM orders
      WHERE created_at >= datetime('now', @inicio)
        AND created_at <  datetime('now', @fin)
    `)
    .get({ inicio, fin }) as Record<string, number>;

  return {
    ingresos: f.ingresos,
    volumen: f.volumen,
    pedidos: f.pedidos,
    entregados: f.entregados,
    ticketMedio: f.cerrados ? Math.round(f.ingresos / f.cerrados) : 0,
    porCotizar: f.por_cotizar,
    tasaCierre: f.cotizados ? Math.round((f.cerrados / f.cotizados) * 100) : 0,
  };
}

export function resumenNegocio(meses: number): {
  actual: ResumenNegocio;
  anterior: ResumenNegocio;
} {
  return {
    actual: resumenEntre(desde(meses), "+0 seconds"),
    anterior: resumenEntre(desde(meses * 2), desde(meses)),
  };
}

export interface PuntoMes {
  mes: string;
  ingresos: number;
  volumen: number;
  pedidos: number;
}

/** Serie mensual completa: los meses sin ventas aparecen con cero. */
export function serieMensual(meses: number): PuntoMes[] {
  const filas = db
    .prepare(/* sql */ `
      SELECT strftime('%Y-%m', created_at) AS mes,
             COALESCE(SUM(CASE WHEN status IN ${CERRADOS} THEN quoted_total END), 0) AS ingresos,
             COALESCE(SUM(CASE WHEN status IN ${CERRADOS} THEN quantity END), 0)     AS volumen,
             COUNT(*)                                                                AS pedidos
      FROM orders
      WHERE created_at >= datetime('now', @inicio)
      GROUP BY mes
    `)
    .all({ inicio: desde(meses) }) as PuntoMes[];

  const porMes = new Map(filas.map((f) => [f.mes, f]));
  const salida: PuntoMes[] = [];
  const hoy = new Date();
  for (let i = meses - 1; i >= 0; i--) {
    const d = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1);
    const clave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    salida.push(porMes.get(clave) ?? { mes: clave, ingresos: 0, volumen: 0, pedidos: 0 });
  }
  return salida;
}

export interface FilaProducto {
  producto: string;
  slug: string;
  unidad: string;
  pedidos: number;
  volumen: number;
  ingresos: number;
}

export function ventasPorProducto(meses: number): FilaProducto[] {
  return db
    .prepare(/* sql */ `
      SELECT p.name AS producto, p.slug, p.unit AS unidad,
             COUNT(*)                                                                AS pedidos,
             COALESCE(SUM(CASE WHEN o.status IN ${CERRADOS} THEN o.quantity END), 0) AS volumen,
             COALESCE(SUM(CASE WHEN o.status IN ${CERRADOS} THEN o.quoted_total END), 0) AS ingresos
      FROM orders o JOIN products p ON p.id = o.product_id
      WHERE o.created_at >= datetime('now', @inicio)
      GROUP BY p.id
      ORDER BY ingresos DESC
    `)
    .all({ inicio: desde(meses) }) as FilaProducto[];
}

export interface FilaCliente {
  id: number;
  nombre: string;
  empresa: string | null;
  pedidos: number;
  volumen: number;
  ingresos: number;
  ultimo: string;
}

export function mejoresClientes(meses: number, limite = 8): FilaCliente[] {
  return db
    .prepare(/* sql */ `
      SELECT u.id, u.name AS nombre, u.company AS empresa,
             COUNT(*)                                                                AS pedidos,
             COALESCE(SUM(CASE WHEN o.status IN ${CERRADOS} THEN o.quantity END), 0) AS volumen,
             COALESCE(SUM(CASE WHEN o.status IN ${CERRADOS} THEN o.quoted_total END), 0) AS ingresos,
             MAX(o.created_at)                                                       AS ultimo
      FROM orders o JOIN users u ON u.id = o.user_id
      WHERE o.created_at >= datetime('now', @inicio)
      GROUP BY u.id
      ORDER BY ingresos DESC, pedidos DESC
      LIMIT @limite
    `)
    .all({ inicio: desde(meses), limite }) as FilaCliente[];
}

export interface FilaEjecutivo {
  id: number;
  nombre: string;
  pedidos: number;
  cerrados: number;
  ingresos: number;
  registrados: number;
}

/** Rendimiento por ejecutivo: lo que gestiona y lo que registra él mismo. */
export function rendimientoEquipo(meses: number): FilaEjecutivo[] {
  return db
    .prepare(/* sql */ `
      SELECT u.id, u.name AS nombre,
             COUNT(o.id)                                                             AS pedidos,
             COALESCE(SUM(o.status IN ${CERRADOS}), 0)                               AS cerrados,
             COALESCE(SUM(CASE WHEN o.status IN ${CERRADOS} THEN o.quoted_total END), 0) AS ingresos,
             (SELECT COUNT(*) FROM orders c
               WHERE c.created_by = u.id AND c.created_at >= datetime('now', @inicio)) AS registrados
      FROM users u
      LEFT JOIN orders o
        ON o.assigned_to = u.id AND o.created_at >= datetime('now', @inicio)
      WHERE u.role IN ('employee','admin')
      GROUP BY u.id
      ORDER BY ingresos DESC
    `)
    .all({ inicio: desde(meses) }) as FilaEjecutivo[];
}

export interface FilaCanal {
  canal: Canal;
  pedidos: number;
  ingresos: number;
}

export function ventasPorCanal(meses: number): FilaCanal[] {
  return db
    .prepare(/* sql */ `
      SELECT channel AS canal, COUNT(*) AS pedidos,
             COALESCE(SUM(CASE WHEN status IN ${CERRADOS} THEN quoted_total END), 0) AS ingresos
      FROM orders
      WHERE created_at >= datetime('now', @inicio)
      GROUP BY channel
      ORDER BY pedidos DESC
    `)
    .all({ inicio: desde(meses) }) as FilaCanal[];
}

export interface EtapaEmbudo {
  estado: string;
  pedidos: number;
}

/**
 * Embudo por etapa, contando acumulado: cada etapa incluye las solicitudes que
 * ya la pasaron. Sin acumular, «entregado» parecería una fuga cuando en
 * realidad es el final feliz del recorrido.
 */
export function embudo(meses: number): EtapaEmbudo[] {
  const f = db
    .prepare(/* sql */ `
      SELECT
        COALESCE(SUM(status <> 'cancelado'), 0)                    AS recibidas,
        COALESCE(SUM(status IN ('cotizado','confirmado','despachado','entregado')), 0) AS cotizadas,
        COALESCE(SUM(status IN ${CERRADOS}), 0)                    AS confirmadas,
        COALESCE(SUM(status IN ('despachado','entregado')), 0)     AS despachadas,
        COALESCE(SUM(status = 'entregado'), 0)                     AS entregadas
      FROM orders
      WHERE created_at >= datetime('now', @inicio)
    `)
    .get({ inicio: desde(meses) }) as Record<string, number>;

  return [
    { estado: "Recibidas", pedidos: f.recibidas },
    { estado: "Cotizadas", pedidos: f.cotizadas },
    { estado: "Confirmadas", pedidos: f.confirmadas },
    { estado: "Despachadas", pedidos: f.despachadas },
    { estado: "Entregadas", pedidos: f.entregadas },
  ];
}

/** Solicitudes vivas que esperan una acción del equipo. */
export function pendientesDeAccion(): { porCotizar: number; porDespachar: number } {
  const f = db
    .prepare(/* sql */ `
      SELECT COALESCE(SUM(status = 'pendiente'), 0)  AS por_cotizar,
             COALESCE(SUM(status = 'confirmado'), 0) AS por_despachar
      FROM orders WHERE status IN ${VIVOS}
    `)
    .get() as Record<string, number>;
  return { porCotizar: f.por_cotizar, porDespachar: f.por_despachar };
}

export function hayVentas(): boolean {
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM orders").get() as { n: number };
  return n > 0;
}
