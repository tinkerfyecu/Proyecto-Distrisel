"use server";

import { revalidatePath } from "next/cache";
import { audit, db, setSetting } from "@/lib/db";
import { requireRole, requireStaff } from "@/lib/auth";
import { normalizarMovil } from "@/lib/avisos/mensajeria";
import { anotar } from "@/lib/estado/anotar";
import { configuracionWhatsapp } from "@/lib/whatsapp/config";
import { consultarMeta } from "@/lib/whatsapp/cliente";
import { intentarEnvio, reencolar, vincularContacto } from "@/lib/whatsapp/entrega";
import type { AdminState } from "./admin/estado";

/**
 * Lo que el equipo hace con WhatsApp fuera del redactor: reenviar a mano lo que
 * no salió, unir un número a la cuenta de su cliente y, administración,
 * comprobar la conexión con Meta.
 */

/** Reenviar un WhatsApp no entregado o sin confirmar: una decisión de una persona, nunca un reintento solo. */
export async function reenviarWhatsappAction(formData: FormData): Promise<void> {
  const user = await requireStaff();
  const id = Number(formData.get("mensajeId"));
  if (!Number.isInteger(id) || id <= 0) return;
  const fila = db.prepare("SELECT ticket_id FROM ticket_messages WHERE id = ?").get(id) as { ticket_id: number } | undefined;
  if (!fila || !reencolar(id)) return;
  audit({ actorId: user.id, actorName: user.name, action: "whatsapp.reenviar", entity: "ticket_message", entityId: id });
  await intentarEnvio(id);
  revalidatePath(`/portal/tickets/${fila.ticket_id}`);
  revalidatePath("/portal/whatsapp");
}

/** Unir un número de WhatsApp a la cuenta de un cliente, si es el móvil de esa cuenta. */
export async function vincularContactoAction(formData: FormData): Promise<void> {
  const user = await requireStaff();
  const contactoId = Number(formData.get("contactoId"));
  const userId = Number(formData.get("userId"));
  if (!Number.isInteger(contactoId) || !Number.isInteger(userId)) return;
  const r = vincularContacto(contactoId, userId, normalizarMovil);
  if ("ok" in r) {
    audit({ actorId: user.id, actorName: user.name, action: "whatsapp.vincular", entity: "whatsapp_contacto", entityId: contactoId, detail: `cuenta #${userId}` });
  }
  revalidatePath("/portal/whatsapp");
}

/**
 * Preguntar a Meta por el número y las plantillas. Solo cuando lo pide una
 * persona: comprobarlo solo cada minuto gastaría cuota para nada. Guarda lo que
 * contestó para enseñarlo en «Estado del sistema».
 */
export async function probarConexionWhatsappAction(_prev: AdminState, _formData: FormData): Promise<AdminState> {
  const admin = await requireRole("admin");
  const cfg = configuracionWhatsapp();
  if (!cfg.habilitado || !cfg.meta) return { error: `No se puede comprobar: ${cfg.falta ?? "WhatsApp no usa Meta"}.` };

  const numero = await consultarMeta(cfg, `${encodeURIComponent(cfg.meta.numero)}?fields=display_phone_number,verified_name,quality_rating`);
  let plantillas: { nombre: string; estado: string; categoria: string; idioma: string }[] | null = null;
  if (numero.ok && cfg.meta.cuenta) {
    const p = await consultarMeta(cfg, `${encodeURIComponent(cfg.meta.cuenta)}/message_templates?fields=name,status,category,language&limit=50`);
    if (p.ok) {
      const lista = ((p.datos as { data?: { name?: string; status?: string; category?: string; language?: string }[] })?.data ?? []);
      plantillas = lista.slice(0, 50).map((t) => ({
        nombre: String(t.name ?? "").slice(0, 80),
        estado: String(t.status ?? "").slice(0, 30),
        categoria: String(t.category ?? "").slice(0, 30),
        idioma: String(t.language ?? "").slice(0, 10),
      }));
    }
  }
  const d = numero.ok ? (numero.datos as { display_phone_number?: string; verified_name?: string; quality_rating?: string }) : null;
  setSetting(
    "whatsapp_conexion",
    JSON.stringify({
      en: new Date().toISOString().slice(0, 19).replace("T", " "),
      ok: numero.ok,
      numero: d?.display_phone_number ? String(d.display_phone_number).slice(0, 30) : null,
      nombre: d?.verified_name ? String(d.verified_name).slice(0, 80) : null,
      calidad: d?.quality_rating ? String(d.quality_rating).slice(0, 20) : null,
      plantillas,
      error: numero.ok ? null : numero.detalle,
    }),
  );
  anotar("whatsapp", numero.ok, numero.ok ? null : numero.detalle);
  audit({ actorId: admin.id, actorName: admin.name, action: "whatsapp.probar", entity: "whatsapp", detail: numero.ok ? "conectado" : numero.detalle });
  revalidatePath("/admin/estado");
  return numero.ok ? { ok: true } : { error: `Meta no contestó bien: ${numero.detalle}` };
}
