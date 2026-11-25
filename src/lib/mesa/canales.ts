/**
 * Por dónde llegó un ticket.
 *
 * `tickets.source` es un CHECK de la primera versión ('web', 'chatbot',
 * 'email', 'telefono') y SQLite no deja ampliarlo sin rehacer la tabla, que
 * tiene mensajes y conversaciones colgando. El canal va aparte, en
 * `tickets.canal`, sin CHECK; los tickets de antes no lo tienen y se deduce del
 * origen. Un WhatsApp se guarda con origen «telefono», que es lo más cercano.
 *
 * Pura: la usan las páginas, la capa de datos y la demostración.
 */

export type Canal = "portal" | "contacto" | "asistente" | "whatsapp" | "correo" | "telefono";

export const CANALES: Record<Canal, { nombre: string; descripcion: string }> = {
  portal: { nombre: "Portal", descripcion: "abierto por el cliente desde su cuenta" },
  contacto: { nombre: "Web", descripcion: "mensaje del formulario de contacto" },
  asistente: { nombre: "Asistente", descripcion: "derivado por el asistente virtual" },
  whatsapp: { nombre: "WhatsApp", descripcion: "llegó por WhatsApp" },
  correo: { nombre: "Correo", descripcion: "llegó por correo" },
  telefono: { nombre: "Teléfono", descripcion: "registrado tras una llamada" },
};

export function canalDe(t: { canal?: string | null; source: string }): Canal {
  if (t.canal && t.canal in CANALES) return t.canal as Canal;
  if (t.source === "chatbot") return "asistente";
  if (t.source === "email") return "correo";
  if (t.source === "telefono") return "telefono";
  return "portal";
}

/** El origen que admite el CHECK de la tabla para cada canal. */
export function origenPara(canal: Canal): "web" | "chatbot" | "email" | "telefono" {
  if (canal === "asistente") return "chatbot";
  if (canal === "correo") return "email";
  if (canal === "whatsapp" || canal === "telefono") return "telefono";
  return "web";
}
