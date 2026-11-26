import "server-only";
import { audit, db, nextCode } from "./db";
import { SITE_URL } from "./site-url";
import { encolarCorreo, notificar, notificarPersonal } from "./datos/avisos";
import { casoWhatsappVivo } from "./datos/mesa";
import { registrarContacto } from "./whatsapp/entrega";
import { despacharCorreos } from "./avisos/correo";
import { CANALES, origenPara, type Canal } from "./mesa/canales";
import type { WhatsappEntrante } from "./avisos/mensajeria";
import type { PublicUser, TicketPriority } from "./types";

/**
 * Tickets: se abren por cualquier canal —el portal, el formulario de contacto,
 * el asistente o WhatsApp— y todos pasan por aquí, de modo que todos avisan al
 * equipo igual. Un ticket que nadie ve es peor que no tenerlo.
 */

const PRIORITIES: TicketPriority[] = ["baja", "media", "alta", "urgente"];

interface NuevoTicket {
  canal: Canal;
  user: PublicUser | null;
  invitado?: { nombre?: string | null; correo?: string | null; telefono?: string | null; empresa?: string | null };
  asunto: string;
  categoria: string;
  prioridad: TicketPriority;
  /** El primer mensaje, del cliente o del visitante. */
  cuerpo: string;
  via: string;
  externoId?: string | null;
  creadoEl?: string;
}

/** Abre un ticket con su primer mensaje y avisa al equipo. Devuelve su código y su número. */
function abrirTicket(n: NuevoTicket): { code: string; id: number } {
  const code = nextCode("TK", "tickets");
  const nombre = n.user ? null : n.invitado?.nombre?.trim() || "Visitante";
  const id = db.transaction(() => {
    const ticketId = Number(
      db
        .prepare(
          `INSERT INTO tickets
             (code, user_id, guest_name, guest_email, guest_phone, guest_company, subject, category,
              priority, status, source, canal, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'abierto', ?, ?, COALESCE(?, datetime('now')), COALESCE(?, datetime('now')))`,
        )
        .run(
          code,
          n.user?.id ?? null,
          nombre,
          n.user ? null : n.invitado?.correo?.trim() || null,
          n.user ? null : n.invitado?.telefono || null,
          n.user ? null : n.invitado?.empresa?.trim() || null,
          n.asunto.slice(0, 160),
          n.categoria,
          n.prioridad,
          origenPara(n.canal),
          n.canal,
          n.creadoEl ?? null,
          n.creadoEl ?? null,
        ).lastInsertRowid,
    );
    db.prepare(
      `INSERT INTO ticket_messages
         (ticket_id, author_id, author_name, author_role, body, internal, via, externo_id, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?, COALESCE(?, datetime('now')))`,
    ).run(
      ticketId,
      n.user?.id ?? null,
      n.user?.name ?? nombre ?? "Visitante",
      n.user ? "customer" : "visitor",
      n.cuerpo,
      n.via,
      n.externoId ?? null,
      n.creadoEl ?? null,
    );
    return ticketId;
  })();

  audit({
    actorId: n.user?.id ?? null,
    actorName: n.user?.name ?? nombre ?? "visitante",
    action: "ticket.created",
    entity: "ticket",
    entityId: code,
    detail: `${CANALES[n.canal].nombre} — ${n.asunto.slice(0, 120)}`,
  });

  // Sin responsable todavía: lo ve todo el personal.
  notificarPersonal({
    evento: n.canal === "whatsapp" ? "whatsapp_nuevo" : "ticket_nuevo",
    titulo:
      n.canal === "whatsapp"
        ? `Nuevo WhatsApp de ${nombre ?? n.user?.name} sin atender`
        : `Nuevo ticket ${code} (${CANALES[n.canal].nombre})`,
    cuerpo: n.asunto.slice(0, 140),
    enlace: `/portal/tickets/${id}`,
  });
  return { code, id };
}

/* ------------------------------------------------------------- aperturas -- */

export interface ChatTicketInput {
  conversationId: number;
  user: PublicUser | null;
  asunto: string;
  detalle: string;
  categoria: string;
  prioridad: string;
  nombre?: string;
  correo?: string;
  transcript: string;
}

/**
 * Crea un ticket a partir de una conversación con el asistente virtual y lo
 * enlaza con ella, para que el ejecutivo vea el historial completo.
 */
export function createTicketFromChat(input: ChatTicketInput): { code: string; id: number } {
  const prioridad = PRIORITIES.includes(input.prioridad as TicketPriority)
    ? (input.prioridad as TicketPriority)
    : "media";
  const cuerpo = [
    "Consulta derivada por el asistente virtual.",
    "",
    input.detalle,
    "",
    "— — —",
    "Transcripción de la conversación:",
    input.transcript,
  ].join("\n");
  const t = abrirTicket({
    canal: "asistente",
    user: input.user,
    invitado: { nombre: input.nombre, correo: input.correo },
    asunto: input.asunto,
    categoria: input.categoria,
    prioridad,
    cuerpo,
    via: "asistente",
  });
  db.prepare("UPDATE chat_conversations SET escalated = 1, ticket_id = ? WHERE id = ?").run(
    t.id,
    input.conversationId,
  );
  return t;
}

/** Crea un ticket abierto por un cliente desde su panel. */
export function createCustomerTicket(input: {
  user: PublicUser;
  subject: string;
  category: string;
  priority: TicketPriority;
  body: string;
}): { code: string; id: number } {
  return abrirTicket({
    canal: "portal",
    user: input.user,
    asunto: input.subject,
    categoria: input.category,
    prioridad: input.priority,
    cuerpo: input.body,
    via: "portal",
  });
}

/**
 * Un mensaje del formulario de contacto: antes iba a una bandeja aparte
 * («Mensajes web»); ahora es un ticket como cualquier otro, con responsable,
 * hilo y respuesta por correo.
 */
export function crearTicketContacto(datos: {
  nombre: string;
  correo: string;
  telefono?: string | null;
  empresa?: string | null;
  mensaje: string;
}): { code: string; id: number } {
  const resumen = datos.mensaje.replace(/\s+/g, " ").trim();
  return abrirTicket({
    canal: "contacto",
    user: null,
    invitado: { nombre: datos.nombre, correo: datos.correo, telefono: datos.telefono, empresa: datos.empresa },
    asunto: resumen.length > 80 ? `${resumen.slice(0, 77)}…` : resumen,
    categoria: "General",
    prioridad: "media",
    cuerpo: datos.mensaje,
    via: "web",
  });
}

/**
 * Un WhatsApp que llega. Si ese número tiene un caso vivo, el mensaje se suma a
 * él —y lo reabre si esperaba al cliente—; si no, abre uno nuevo, sin
 * responsable, que avisa a todo el personal.
 *
 * Devuelve null si el mensaje ya estaba: el proveedor reintenta los avisos y el
 * índice único de `externo_id` impide registrarlo dos veces.
 */
export function recibirWhatsapp(m: WhatsappEntrante): { id: number; code: string; nuevo: boolean } | null {
  const ya = db.prepare("SELECT 1 FROM ticket_messages WHERE externo_id = ?").get(m.id);
  if (ya) return null;
  // El número es un contacto, uno solo, y si pide la baja queda anotada.
  registrarContacto(m.telefono, m.nombre, m.texto);

  const vivo = casoWhatsappVivo(m.telefono);
  if (!vivo) {
    const resumen = m.texto.replace(/\s+/g, " ").trim();
    try {
      const t = abrirTicket({
        canal: "whatsapp",
        user: null,
        invitado: { nombre: m.nombre ?? m.telefono, telefono: m.telefono },
        asunto: resumen
          ? `WhatsApp: ${resumen.length > 70 ? `${resumen.slice(0, 67)}…` : resumen}`
          : `WhatsApp de ${m.telefono}`,
        categoria: "General",
        prioridad: "media",
        cuerpo: m.texto || "[Mensaje vacío]",
        via: "whatsapp",
        externoId: m.id,
      });
      return { ...t, nuevo: true };
    } catch (e) {
      // Dos avisos iguales a la vez: el segundo choca con el índice único.
      if (String(e).includes("UNIQUE")) return null;
      throw e;
    }
  }

  const ticket = db.prepare("SELECT guest_name FROM tickets WHERE id = ?").get(vivo.id) as { guest_name: string | null };
  try {
    db.transaction(() => {
      db.prepare(
        `INSERT INTO ticket_messages (ticket_id, author_name, author_role, body, internal, via, externo_id)
         VALUES (?, ?, 'visitor', ?, 0, 'whatsapp', ?)`,
      ).run(vivo.id, m.nombre ?? ticket.guest_name ?? m.telefono, m.texto || "[Mensaje vacío]", m.id);
      db.prepare(
        `UPDATE tickets SET updated_at = datetime('now'), closed_at = NULL,
                status = CASE WHEN status IN ('esperando_cliente','resuelto') THEN 'abierto' ELSE status END
          WHERE id = ?`,
      ).run(vivo.id);
    })();
  } catch (e) {
    if (String(e).includes("UNIQUE")) return null;
    throw e;
  }
  notificarPersonal(
    {
      evento: "whatsapp_respuesta",
      titulo: `${m.nombre ?? ticket.guest_name ?? m.telefono} escribió por WhatsApp en ${vivo.code}`,
      cuerpo: m.texto.slice(0, 140),
      enlace: `/portal/tickets/${vivo.id}`,
    },
    { responsable: vivo.assigned_to },
  );
  return { id: vivo.id, code: vivo.code, nuevo: false };
}

/* --------------------------------------------------------------- mensajes -- */

/**
 * Añade un mensaje a un ticket y avisa a quien corresponda:
 *
 * - Del cliente: al responsable, o a todo el personal si no tiene.
 * - Del personal, visible: al cliente. Si tiene cuenta, un aviso en la campana
 *   y un correo que no repite el texto —lo lee al entrar, como con las
 *   cotizaciones—; si es un visitante sin cuenta, el correo lleva la respuesta,
 *   porque no tiene dónde leerla.
 * - Una nota interna no avisa a nadie fuera del equipo.
 */
export function addTicketMessage(input: {
  ticketId: number;
  author: PublicUser;
  body: string;
  internal?: boolean;
  via?: string;
  externoId?: string | null;
}): number {
  const esCliente = input.author.role === "customer";
  const id = db.transaction(() => {
    const mensajeId = Number(
      db
        .prepare(
          `INSERT INTO ticket_messages
             (ticket_id, author_id, author_name, author_role, body, internal, via, externo_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          input.ticketId,
          input.author.id,
          input.author.name,
          input.author.role,
          input.body,
          input.internal ? 1 : 0,
          input.via ?? "portal",
          input.externoId ?? null,
        ).lastInsertRowid,
    );

    // Una respuesta del cliente reabre un ticket que esperaba su respuesta.
    if (esCliente) {
      db.prepare(
        `UPDATE tickets
            SET updated_at = datetime('now'),
                status = CASE WHEN status IN ('esperando_cliente','resuelto')
                              THEN 'abierto' ELSE status END
          WHERE id = ?`,
      ).run(input.ticketId);
    } else {
      db.prepare("UPDATE tickets SET updated_at = datetime('now') WHERE id = ?").run(input.ticketId);
    }
    return mensajeId;
  })();

  const t = db
    .prepare(
      `SELECT t.id, t.code, t.subject, t.user_id, t.assigned_to, t.guest_name, t.guest_email,
              u.name AS cuenta_nombre, u.email AS cuenta_correo
         FROM tickets t LEFT JOIN users u ON u.id = t.user_id WHERE t.id = ?`,
    )
    .get(input.ticketId) as {
    id: number;
    code: string;
    subject: string;
    user_id: number | null;
    assigned_to: number | null;
    guest_name: string | null;
    guest_email: string | null;
    cuenta_nombre: string | null;
    cuenta_correo: string | null;
  };

  if (esCliente) {
    notificarPersonal(
      {
        evento: "ticket_respuesta_cliente",
        titulo: `${input.author.name} respondió en ${t.code}`,
        cuerpo: input.body.slice(0, 140),
        enlace: `/portal/tickets/${t.id}`,
      },
      { responsable: t.assigned_to },
    );
  } else if (!input.internal && input.via !== "whatsapp" && input.via !== "whatsapp_manual") {
    if (t.user_id) {
      notificar(t.user_id, {
        evento: "ticket_respuesta",
        titulo: `Distrisel respondió a su ticket ${t.code}`,
        cuerpo: t.subject,
        enlace: `/cuenta/tickets/${t.id}`,
      });
      if (t.cuenta_correo) {
        encolarCorreo({
          clave: `ticket:${t.id}:respuesta:${id}`,
          destinatario: t.cuenta_correo,
          asunto: `Respuesta a su ticket ${t.code}`,
          cuerpo: `Hola ${t.cuenta_nombre}:\n\nTiene una respuesta de Distrisel en su ticket ${t.code} («${t.subject}»). Puede leerla y contestar en su cuenta: ${SITE_URL}/cuenta/tickets/${t.id}\n\nDistrisel S.A.`,
          evento: "ticket_respuesta",
        });
      }
    } else if (t.guest_email) {
      encolarCorreo({
        clave: `ticket:${t.id}:respuesta:${id}`,
        destinatario: t.guest_email,
        asunto: `Respuesta a su consulta ${t.code}`,
        cuerpo: `Hola ${t.guest_name ?? ""}:\n\n${input.body}\n\n— ${input.author.name}, Distrisel S.A.\n\nSu consulta quedó registrada con el código ${t.code}. Si necesita algo más, cítelo al escribirnos.`,
        evento: "ticket_respuesta",
      });
    }
    despacharCorreos();
  }
  return id;
}
