import "server-only";
import { db } from "../db";
import { normalizarMovil, VENTANA_WHATSAPP_HORAS } from "../avisos/mensajeria";
import type { EstadoEntrega } from "../whatsapp/estados";

/**
 * Lo que lee la bandeja de WhatsApp: una fila por contacto (un número), con su
 * caso de ahora —el vivo, o el último— y lo justo para decidir a quién atender
 * primero. Las conversaciones son los tickets de siempre: la bandeja es otra
 * forma de mirarlos, no otra copia de los mensajes.
 */

export type FiltroBandeja = "todos" | "sin-atender" | "mios" | "sin-asignar" | "ventana";

export interface ConversacionWhatsapp {
  contacto_id: number;
  telefono: string;
  nombre_perfil: string | null;
  user_id: number | null;
  cuenta_nombre: string | null;
  cuenta_empresa: string | null;
  baja_el: string | null;
  ultimo_entrante: string | null;
  ventana_abierta: number;
  ticket_id: number | null;
  code: string | null;
  status: string | null;
  assigned_to: number | null;
  responsable: string | null;
  ultimo_texto: string | null;
  ultimo_rol: string | null;
  ultimo_el: string | null;
  ultima_entrega: EstadoEntrega | null;
}

export function conversacionesWhatsapp(filtro: FiltroBandeja, userId: number, limite = 100): ConversacionWhatsapp[] {
  const filas = db
    .prepare(
      `WITH caso AS (
         SELECT c.id AS contacto_id,
                (SELECT t.id FROM tickets t WHERE t.canal = 'whatsapp' AND t.guest_phone = c.telefono
                  ORDER BY (t.status NOT IN ('resuelto','cerrado')) DESC, t.id DESC LIMIT 1) AS ticket_id
           FROM whatsapp_contactos c
       )
       SELECT c.id AS contacto_id, c.telefono, c.nombre_perfil, c.user_id, c.baja_el, c.ultimo_entrante,
              (c.ultimo_entrante > datetime('now', ?)) AS ventana_abierta,
              u.name AS cuenta_nombre, u.company AS cuenta_empresa,
              t.id AS ticket_id, t.code, t.status, t.assigned_to, a.name AS responsable,
              m.body AS ultimo_texto, m.author_role AS ultimo_rol, m.created_at AS ultimo_el,
              (SELECT s.entrega FROM ticket_messages s
                WHERE s.ticket_id = t.id AND s.via = 'whatsapp' AND s.internal = 0 AND s.author_role IN ('employee','admin')
                ORDER BY s.id DESC LIMIT 1) AS ultima_entrega
         FROM whatsapp_contactos c
         JOIN caso ON caso.contacto_id = c.id
         LEFT JOIN users u ON u.id = c.user_id
         LEFT JOIN tickets t ON t.id = caso.ticket_id
         LEFT JOIN users a ON a.id = t.assigned_to
         LEFT JOIN ticket_messages m ON m.id = (
           SELECT x.id FROM ticket_messages x WHERE x.ticket_id = t.id AND x.internal = 0 ORDER BY x.id DESC LIMIT 1)
        ORDER BY COALESCE(m.created_at, c.ultimo_entrante) DESC
        LIMIT ?`,
    )
    .all(`-${VENTANA_WHATSAPP_HORAS} hours`, limite * 3) as ConversacionWhatsapp[];

  const abierto = (c: ConversacionWhatsapp) => c.status !== null && !["resuelto", "cerrado"].includes(c.status);
  return filas
    .filter((c) => {
      if (filtro === "sin-atender") return abierto(c) && (c.ultimo_rol === "customer" || c.ultimo_rol === "visitor");
      if (filtro === "mios") return c.assigned_to === userId;
      if (filtro === "sin-asignar") return abierto(c) && c.assigned_to === null;
      if (filtro === "ventana") return Boolean(c.ventana_abierta);
      return true;
    })
    .slice(0, limite);
}

/** Las cuentas de cliente cuyo móvil es ese número, para proponer unirlas. Se cargan una vez. */
export function cuentasPorMovil(): Map<string, { id: number; name: string; company: string | null }[]> {
  const mapa = new Map<string, { id: number; name: string; company: string | null }[]>();
  const filas = db
    .prepare("SELECT id, name, company, phone FROM users WHERE role = 'customer' AND status = 'active' AND phone IS NOT NULL")
    .all() as { id: number; name: string; company: string | null; phone: string }[];
  for (const u of filas) {
    const e164 = normalizarMovil(u.phone);
    if (!e164) continue;
    mapa.set(e164, [...(mapa.get(e164) ?? []), { id: u.id, name: u.name, company: u.company }]);
  }
  return mapa;
}

/** Para el estado del sistema y la bandeja: lo que espera, lo que no salió, lo que no se sabe. */
export function resumenWhatsapp(): {
  pendientes: number;
  inciertos: number;
  fallidos24h: number;
  masViejo: string | null;
  ultimoEntrante: string | null;
  contactos: number;
  bajas: number;
} {
  const uno = <T>(sql: string) => db.prepare(sql).get() as T;
  const cola = uno<{ n: number; viejo: string | null }>(
    "SELECT COUNT(*) AS n, MIN(created_at) AS viejo FROM ticket_messages WHERE entrega IN ('pendiente','enviando')",
  );
  const codigos = uno<{ n: number; viejo: string | null }>(
    `SELECT COUNT(*) AS n, MIN(creado) AS viejo FROM correos_salientes
      WHERE canal = 'whatsapp' AND estado IN ('pendiente','enviando','error') AND intentos < 8`,
  );
  const masViejo = [cola.viejo, codigos.viejo].filter(Boolean).sort()[0] ?? null;
  return {
    pendientes: cola.n + codigos.n,
    inciertos: uno<{ n: number }>("SELECT COUNT(*) AS n FROM ticket_messages WHERE entrega = 'incierto'").n,
    fallidos24h: uno<{ n: number }>(
      "SELECT COUNT(*) AS n FROM ticket_messages WHERE entrega = 'fallido' AND entrega_el > datetime('now', '-1 day')",
    ).n,
    masViejo,
    ultimoEntrante: uno<{ t: string | null }>("SELECT MAX(ultimo_entrante) AS t FROM whatsapp_contactos").t,
    contactos: uno<{ n: number }>("SELECT COUNT(*) AS n FROM whatsapp_contactos").n,
    bajas: uno<{ n: number }>("SELECT COUNT(*) AS n FROM whatsapp_contactos WHERE baja_el IS NOT NULL").n,
  };
}
