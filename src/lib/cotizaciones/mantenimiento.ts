import "server-only";
import { audit, db, getSetting, setSetting } from "../db";
import { SITE_URL } from "../site-url";
import { encolarCorreo, notificar, notificarPersonal, quiereCorreo } from "../datos/avisos";
import { despacharCorreos } from "../avisos/correo";
import { aSqlite, borrarDesdeTrasVencer } from "./reglas";
import { limpiarCotizaciones } from "./limpieza";

/**
 * Lo que el paso del tiempo le hace a las cotizaciones: vencer, volverse
 * críticas, recordar retenciones por revisar y, pasada la semana de
 * recuperación, borrarse.
 *
 * No hay un proceso aparte: corre cada minuto como mucho, cuando alguien abre el
 * portal, su cuenta o un enlace privado, y desde fuera con un POST a
 * /api/cotizaciones/mantenimiento (el cron de la plataforma). Ninguna regla
 * depende de que corra a tiempo: aceptar comprueba la validez en el momento, y
 * el borrado vuelve a mirar cada cotización antes de borrarla.
 */

const INTERVALO_MS = 60 * 1000;

export interface ResultadoMantenimiento {
  vencidas: number;
  escaladas: number;
  retencionesAvisadas: number;
  borradas: string[];
}

export function mantenerSiToca(): void {
  const ultima = Number(getSetting("cotizaciones_mantenimiento", "0"));
  if (Date.now() - ultima < INTERVALO_MS) return;
  setSetting("cotizaciones_mantenimiento", String(Date.now()));
  mantener();
}

export function mantener(ahora: Date = new Date()): ResultadoMantenimiento {
  const resultado: ResultadoMantenimiento = {
    vencidas: vencer(ahora),
    escaladas: escalar(ahora),
    retencionesAvisadas: avisarRetenciones(ahora),
    borradas: limpiarCotizaciones(ahora),
  };
  // Los códigos y los mensajes con números de móvil no se guardan más de lo
  // que sirven: los retos, un día (los límites miran la última hora); los SMS y
  // WhatsApp ya enviados o perdidos —vacíos desde que salieron—, un mes.
  db.prepare("DELETE FROM retos_verificacion WHERE creado < datetime('now', '-1 day')").run();
  db.prepare(
    `DELETE FROM correos_salientes WHERE canal IN ('sms','whatsapp') AND estado IN ('enviado','error')
       AND creado < datetime('now', '-30 days')`,
  ).run();
  despacharCorreos();
  return resultado;
}

/**
 * Al vencer, el precio deja de poder aceptarse y empieza la semana de
 * recuperación. Las que esperaban algo de Distrisel o una revisión de cuenta
 * no cambian de estado —su deuda sigue ahí—, pero el plazo queda anotado.
 */
function vencer(ahora: Date): number {
  const filas = db
    .prepare(
      `SELECT c.id, c.code, c.estado, c.user_id, c.contacto_nombre, c.contacto_correo, c.asignada_a, v.vence_el
         FROM cotizaciones c
         JOIN cotizacion_versiones v ON v.cotizacion_id = c.id AND v.numero = c.version_actual
        WHERE v.vence_el <= ? AND c.borrar_desde IS NULL
          AND c.estado NOT IN ('convertida','reabierta','vencida','rechazada','cerrada')`,
    )
    .all(aSqlite(ahora)) as {
      id: number; code: string; estado: string; user_id: number | null; contacto_nombre: string;
      contacto_correo: string; asignada_a: number | null; vence_el: string;
    }[];
  for (const c of filas) {
    db.transaction(() => {
      const abierta = ["cotizada", "revisada", "aceptada_registro"].includes(c.estado);
      db.prepare(
        `UPDATE cotizaciones SET borrar_desde = ?, estado = CASE WHEN ? THEN 'vencida' ELSE estado END,
                actualizada = datetime('now') WHERE id = ? AND borrar_desde IS NULL`,
      ).run(borrarDesdeTrasVencer(c.vence_el), abierta ? 1 : 0, c.id);
      db.prepare(
        `INSERT INTO cotizacion_mensajes (cotizacion_id, autor_tipo, autor_nombre, tipo, cuerpo)
         VALUES (?, 'sistema', 'Distrisel (automático)', 'vencimiento', ?)`,
      ).run(c.id, "La validez de la oferta terminó. Ese precio ya no se puede aceptar.");
      audit({ action: "cotizacion.vencida", entity: "cotizacion", entityId: c.code, detail: c.estado });
      if (abierta) {
        const cuenta = c.user_id
          ? (db.prepare("SELECT id, email, name FROM users WHERE id = ?").get(c.user_id) as
              | { id: number; email: string; name: string }
              | undefined)
          : undefined;
        if (cuenta) {
          notificar(cuenta.id, {
            evento: "vencida",
            titulo: `La cotización ${c.code} venció`,
            cuerpo: "Si todavía le interesa, pida una oferta nueva desde la cotización o llámenos.",
            enlace: `/cuenta/cotizaciones/${c.id}`,
          });
        }
        if (!cuenta || quiereCorreo(cuenta.id)) {
          encolarCorreo({
            clave: `cot:${c.id}:vencida:${c.vence_el}`,
            destinatario: cuenta?.email ?? c.contacto_correo,
            asunto: `La cotización ${c.code} venció`,
            cuerpo: `Hola ${cuenta?.name ?? c.contacto_nombre}:\n\nLa validez de la cotización ${c.code} terminó y ese precio ya no se puede aceptar. Si todavía le interesa, pida una oferta nueva${cuenta ? ` desde su cuenta: ${SITE_URL}/cuenta/cotizaciones/${c.id}` : " desde el enlace privado, o llámenos"}.\n\nDistrisel S.A.`,
            evento: "vencida",
          });
        }
      } else {
        notificarPersonal(
          { evento: "precio_vencido", titulo: `${c.code}: venció el precio mientras se esperaba`, enlace: `/portal/cotizaciones/${c.id}` },
          { responsable: c.asignada_a },
        );
      }
    })();
  }
  return filas.length;
}

/** Lo que Distrisel debía responder y no respondió a tiempo: crítico, a todo el personal. */
function escalar(ahora: Date): number {
  const filas = db
    .prepare(
      `SELECT id, code FROM cotizaciones
        WHERE respuesta_debida_el IS NOT NULL AND respuesta_debida_el <= ? AND escalada_el IS NULL`,
    )
    .all(aSqlite(ahora)) as { id: number; code: string }[];
  for (const c of filas) {
    db.transaction(() => {
      db.prepare("UPDATE cotizaciones SET escalada_el = datetime('now') WHERE id = ? AND escalada_el IS NULL")
        .run(c.id);
      audit({ action: "cotizacion.critica", entity: "cotizacion", entityId: c.code, detail: "respuesta vencida" });
      notificarPersonal(
        {
          evento: "critica",
          titulo: `${c.code}: CRÍTICA — respuesta de Distrisel vencida`,
          cuerpo: "El plazo para responder pasó. Cualquiera del personal puede atenderla.",
          enlace: `/portal/cotizaciones/${c.id}`,
        },
        { todos: true },
      );
    })();
  }
  return filas.length;
}

/** Retenciones cuya fecha de revisión llegó: que nadie las olvide. */
function avisarRetenciones(ahora: Date): number {
  const filas = db
    .prepare(
      `SELECT r.id, r.responsable_id, c.id AS cotizacion_id, c.code FROM retenciones r
         JOIN cotizaciones c ON c.id = r.cotizacion_id
        WHERE r.estado = 'activa' AND r.revisar_el <= ? AND r.avisada_el IS NULL`,
    )
    .all(aSqlite(ahora)) as { id: number; responsable_id: number | null; cotizacion_id: number; code: string }[];
  for (const r of filas) {
    db.prepare("UPDATE retenciones SET avisada_el = datetime('now') WHERE id = ?").run(r.id);
    notificarPersonal(
      {
        evento: "retencion_revisar",
        titulo: `${r.code}: toca revisar la retención`,
        enlace: `/portal/cotizaciones/${r.cotizacion_id}`,
      },
      { responsable: r.responsable_id },
    );
  }
  return filas.length;
}
