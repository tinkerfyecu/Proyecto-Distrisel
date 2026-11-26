import "server-only";
import { audit, db } from "../db";
import { addTicketMessage } from "../tickets";
import { configuracionWhatsappCasos, VENTANA_WHATSAPP_HORAS } from "../avisos/mensajeria";
import { telefonoDelCaso, ventanaWhatsappAbierta } from "../datos/mesa";
import { configuracionWhatsapp, destinoPermitido, pareceUnPrecio } from "../whatsapp/config";
import { bajaDe, intentarEnvio } from "../whatsapp/entrega";
import type { PublicUser } from "../types";

/**
 * Escribir a un cliente por WhatsApp desde un ticket.
 *
 * El mensaje se anota en el hilo antes de enviarlo (la cola de
 * `whatsapp/entrega.ts`) y se espera al primer intento: el ejecutivo está
 * delante y tiene que saber ahora si salió. Si WhatsApp lo rechaza para siempre
 * en ese primer intento, se quita del hilo y el texto sigue escrito, como antes;
 * si lo rechaza «por ahora», se queda y se reintenta solo; si no se sabe, se
 * queda «sin confirmar» y no se reenvía solo.
 *
 * Por WhatsApp no se mandan precios: WhatsApp no deja vender combustible por su
 * plataforma (ver `pareceUnPrecio`). El precio va en la cotización.
 */

export type EstadoWhatsapp =
  | { modo: "plataforma"; proveedor: "meta" | "twilio"; nota: string | null }
  | { modo: "manual"; motivo: "sin_proveedor" | "fuera_de_ventana" }
  | { modo: "sin_telefono" };

/** Qué se puede hacer por WhatsApp en este caso, para la pestaña del redactor. */
export function estadoWhatsapp(ticket: { id: number; guest_phone?: string | null; user_id: number | null }): EstadoWhatsapp {
  const telefono = telefonoDelCaso(ticket);
  if (!telefono) return { modo: "sin_telefono" };
  const cfg = configuracionWhatsappCasos();
  if (!cfg) return { modo: "manual", motivo: "sin_proveedor" };
  if (!ventanaWhatsappAbierta(ticket.id)) return { modo: "manual", motivo: "fuera_de_ventana" };
  const permitido = destinoPermitido(configuracionWhatsapp(), telefono);
  const nota = bajaDe(telefono)
    ? "Este cliente pidió no recibir WhatsApp: no se le enviará."
    : !permitido.ok
      ? `No saldrá: ${permitido.motivo}.`
      : null;
  return { modo: "plataforma", proveedor: cfg.proveedor, nota };
}

export async function enviarWhatsappCaso(datos: {
  ticket: { id: number; code: string; guest_phone?: string | null; user_id: number | null };
  autor: PublicUser;
  texto: string;
}): Promise<{ ok: true; aviso?: string } | { error: string }> {
  const destino = telefonoDelCaso(datos.ticket);
  if (!destino) return { error: "Este caso no tiene un móvil al que escribir por WhatsApp." };
  const cfg = configuracionWhatsappCasos();
  if (!cfg) return { error: "WhatsApp no está configurado: use «Abrir en WhatsApp»." };
  if (!ventanaWhatsappAbierta(datos.ticket.id)) {
    return {
      error: `Pasaron más de ${VENTANA_WHATSAPP_HORAS} horas desde el último WhatsApp del cliente y WhatsApp ya no deja escribirle desde aquí. Use «Abrir en WhatsApp» para escribirle desde su teléfono.`,
    };
  }
  if (pareceUnPrecio(datos.texto)) {
    return {
      error: "Por WhatsApp no se envían precios ni ofertas: la política de WhatsApp no permite vender combustible por su plataforma. Mande el precio en la cotización (con su enlace privado) o por correo.",
    };
  }
  if (bajaDe(destino)) return { error: "Este cliente pidió no recibir WhatsApp. Escríbale por correo o llámele." };
  const permitido = destinoPermitido(configuracionWhatsapp(), destino);
  if (!permitido.ok) return { error: `No se envió: ${permitido.motivo}.` };

  const id = addTicketMessage({ ticketId: datos.ticket.id, author: datos.autor, body: datos.texto, via: "whatsapp" });
  // Sin ningún «await» entre medias: la pasada de la cola no puede tomarlo antes.
  db.prepare("UPDATE ticket_messages SET entrega = 'pendiente' WHERE id = ?").run(id);
  const r = await intentarEnvio(id);
  if (!r || r.tipo === "aceptado") return { ok: true };
  if (r.tipo === "incierto") {
    return {
      ok: true,
      aviso: `WhatsApp no confirmó la entrega (${r.detalle}). No se reenviará solo, para no duplicarlo: si en unos minutos no aparece «Entregado», use «Reenviar».`,
    };
  }
  const queda = db.prepare("SELECT entrega FROM ticket_messages WHERE id = ?").get(id) as { entrega: string } | undefined;
  if (queda?.entrega === "pendiente") {
    return { ok: true, aviso: `WhatsApp no lo aceptó ahora (${r.detalle}). Se reintentará solo y verá su estado en el hilo.` };
  }
  db.prepare("DELETE FROM ticket_messages WHERE id = ? AND entrega IN ('fallido','bloqueado')").run(id);
  audit({
    actorId: datos.autor.id,
    actorName: datos.autor.name,
    action: "ticket.whatsapp_fallido",
    entity: "ticket",
    entityId: datos.ticket.code,
    detail: r.detalle,
  });
  return { error: `WhatsApp no aceptó el mensaje (${r.detalle}). No se envió nada; su texto sigue aquí.` };
}
