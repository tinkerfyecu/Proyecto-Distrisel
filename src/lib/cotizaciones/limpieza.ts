/**
 * El borrado de las cotizaciones sin venta cuando termina su semana de
 * recuperación.
 *
 * Sin «server-only» y con importaciones relativas con extensión: lo prueba
 * `prueba-retencion.mjs` en el mismo proceso, contra una base temporal, incluido
 * el caso de una reapertura que llega entre que se eligen las candidatas y se
 * borran.
 */
import { audit, db } from "../db.ts";
import { aSqlite, borrable, type EstadoCotizacion } from "./reglas.ts";

interface Fila {
  id: number;
  code: string;
  estado: EstadoCotizacion;
  respuesta_debida_el: string | null;
  borrar_desde: string | null;
  pedido_id: number | null;
  retenciones_activas: number;
  cliente_estado: string | null;
  vinculo_estado: string | null;
}

function leer(id: number): Fila | null {
  return (
    (db
      .prepare(
        `SELECT c.id, c.code, c.estado, c.respuesta_debida_el, c.borrar_desde, c.pedido_id,
                (SELECT COUNT(*) FROM retenciones r WHERE r.cotizacion_id = c.id AND r.estado = 'activa')
                  AS retenciones_activas,
                u.status AS cliente_estado, vp.status AS vinculo_estado
           FROM cotizaciones c
           LEFT JOIN users u ON u.id = c.user_id
           LEFT JOIN users vp ON vp.id = c.vinculo_pendiente
          WHERE c.id = ?`,
      )
      .get(id) as Fila | undefined) ?? null
  );
}

/** Las que podrían borrarse ya, a juzgar por el plazo. */
export function candidatasABorrar(ahora: Date = new Date()): number[] {
  return (
    db
      .prepare(
        `SELECT id FROM cotizaciones
          WHERE borrar_desde IS NOT NULL AND borrar_desde <= ? AND pedido_id IS NULL AND estado <> 'convertida'`,
      )
      .all(aSqlite(ahora)) as { id: number }[]
  ).map((r) => r.id);
}

/**
 * Borra una cotización si, mirándola otra vez dentro de la transacción, sigue
 * procediendo. La lista de candidatas se hizo antes: entretanto alguien pudo
 * reabrirla, retenerla o pedir cambios. La transacción es inmediata —toma el
 * cerrojo de escritura antes de leer—, así que una reapertura en curso en otro
 * proceso o termina antes, y aquí ya se ve, o espera a que esto termine, y
 * entonces la cotización ya no existe y la reapertura lo dice.
 */
export function borrarSiProcede(id: number, ahora: Date = new Date()): string | null {
  return db.transaction((): string | null => {
    const c = leer(id);
    if (!c) return null;
    const procede = borrable(
      {
        estado: c.estado,
        respuesta_debida_el: c.respuesta_debida_el,
        retenciones_activas: c.retenciones_activas,
        cuenta_en_revision:
          c.vinculo_estado === "pending" || (c.estado === "aceptada_aprobacion" && c.cliente_estado === "pending"),
        pedido_id: c.pedido_id,
        borrar_desde: c.borrar_desde,
      },
      ahora,
    );
    if (!procede) return null;
    // Con la cotización se van sus versiones, mensajes, aceptaciones,
    // retenciones y enlaces (ON DELETE CASCADE): un token viejo deja de abrir
    // nada. En la bitácora queda solo el código y por qué.
    db.prepare("DELETE FROM cotizaciones WHERE id = ?").run(id);
    audit({
      action: "cotizacion.eliminada",
      entity: "cotizacion",
      entityId: c.code,
      detail: `${c.estado} · plazo de recuperación terminado`,
    });
    return c.code;
  }).immediate();
}

export function limpiarCotizaciones(
  ahora: Date = new Date(),
  candidatas: number[] = candidatasABorrar(ahora),
): string[] {
  const borradas: string[] = [];
  for (const id of candidatas) {
    const code = borrarSiProcede(id, ahora);
    if (code) borradas.push(code);
  }
  return borradas;
}
