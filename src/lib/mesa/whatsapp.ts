import "server-only";
import { audit } from "../db";
import { addTicketMessage } from "../tickets";
import { direccionSegura } from "../integraciones/direccion-segura";
import {
  configuracionWhatsappCasos,
  idEnviado,
  peticionWhatsappTexto,
  VENTANA_WHATSAPP_HORAS,
} from "../avisos/mensajeria";
import { telefonoDelCaso, ventanaWhatsappAbierta } from "../datos/mesa";
import type { PublicUser } from "../types";

/**
 * Escribir a un cliente por WhatsApp desde un ticket.
 *
 * Se espera al proveedor, como con los códigos: el ejecutivo está delante, y si
 * el mensaje no sale tiene que saberlo ahora, con su texto todavía escrito, y no
 * descubrirlo cuando el cliente llame preguntando. Solo se registra en el hilo
 * lo que el proveedor aceptó.
 */

export type EstadoWhatsapp =
  | { modo: "plataforma"; proveedor: "meta" | "twilio" }
  | { modo: "manual"; motivo: "sin_proveedor" | "fuera_de_ventana" }
  | { modo: "sin_telefono" };

/** Qué se puede hacer por WhatsApp en este caso, para la pestaña del redactor. */
export function estadoWhatsapp(ticket: { id: number; guest_phone?: string | null; user_id: number | null }): EstadoWhatsapp {
  if (!telefonoDelCaso(ticket)) return { modo: "sin_telefono" };
  const cfg = configuracionWhatsappCasos();
  if (!cfg) return { modo: "manual", motivo: "sin_proveedor" };
  if (!ventanaWhatsappAbierta(ticket.id)) return { modo: "manual", motivo: "fuera_de_ventana" };
  return { modo: "plataforma", proveedor: cfg.proveedor };
}

export async function enviarWhatsappCaso(datos: {
  ticket: { id: number; code: string; guest_phone?: string | null; user_id: number | null };
  autor: PublicUser;
  texto: string;
}): Promise<{ ok: true } | { error: string }> {
  const destino = telefonoDelCaso(datos.ticket);
  if (!destino) return { error: "Este caso no tiene un móvil al que escribir por WhatsApp." };
  const cfg = configuracionWhatsappCasos();
  if (!cfg) return { error: "WhatsApp no está configurado: use «Abrir en WhatsApp»." };
  if (!ventanaWhatsappAbierta(datos.ticket.id)) {
    return {
      error: `Pasaron más de ${VENTANA_WHATSAPP_HORAS} horas desde el último WhatsApp del cliente y WhatsApp ya no deja escribirle desde aquí. Use «Abrir en WhatsApp» para escribirle desde su teléfono.`,
    };
  }

  const p = peticionWhatsappTexto(cfg, { destino, texto: datos.texto });
  if (!direccionSegura(p.url)) return { error: "La dirección del proveedor de WhatsApp tiene que ser https." };
  let externo: string | null = null;
  try {
    const r = await fetch(p.url, {
      method: p.method,
      headers: p.headers,
      body: p.body,
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) {
      audit({
        actorId: datos.autor.id,
        actorName: datos.autor.name,
        action: "ticket.whatsapp_fallido",
        entity: "ticket",
        entityId: datos.ticket.code,
        detail: `${cfg.proveedor} respondió ${r.status}`,
      });
      return { error: `WhatsApp no aceptó el mensaje (${cfg.proveedor} respondió ${r.status}). No se envió nada; su texto sigue aquí.` };
    }
    externo = idEnviado(cfg.proveedor, await r.json().catch(() => null));
  } catch {
    return { error: "No se pudo hablar con WhatsApp. No se envió nada; su texto sigue aquí." };
  }

  addTicketMessage({
    ticketId: datos.ticket.id,
    author: datos.autor,
    body: datos.texto,
    via: "whatsapp",
    externoId: externo,
  });
  return { ok: true };
}
