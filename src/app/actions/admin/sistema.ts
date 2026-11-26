"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, db, setSetting } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { exigirIdentidadReciente } from "@/lib/identidad";
import { normalizarMovil } from "@/lib/avisos/mensajeria";
import { encolarAvisos, enviarAvisosPendientes } from "@/lib/estado/cola-alertas";
import { configuracionAlertas } from "@/lib/estado/envio-alertas";
import { SITE_URL } from "@/lib/site-url";
import type { AdminState } from "./estado";

/*
 * Quién recibe los avisos del estado del sistema y cómo. Cambiarlo es grave
 * —quien desvía los avisos puede hacer que una caída pase sin que nadie se
 * entere—, así que cada acción pide identidad reciente y queda en la bitácora.
 */

const destinatarioSchema = z.object({
  nombre: z.string().trim().min(2, "Escriba un nombre.").max(80),
  correo: z.union([z.literal(""), z.string().trim().email("Ese correo no es válido.").max(160)]),
  telefono: z.string().trim().max(40),
});

const marcado = (f: FormData, k: string) => (f.get(k) === "on" ? 1 : 0);

export async function crearDestinatarioAction(_prev: AdminState, formData: FormData): Promise<AdminState> {
  const admin = await requireRole("admin");
  await exigirIdentidadReciente();
  const d = destinatarioSchema.safeParse({
    nombre: formData.get("nombre") ?? "",
    correo: formData.get("correo") ?? "",
    telefono: formData.get("telefono") ?? "",
  });
  if (!d.success) {
    return { fieldErrors: Object.fromEntries(d.error.issues.map((i) => [String(i.path[0]), i.message])) };
  }
  const telefono = d.data.telefono ? normalizarMovil(d.data.telefono) : null;
  if (d.data.telefono && !telefono) return { fieldErrors: { telefono: "Escriba un móvil, con el prefijo si no es de Ecuador." } };
  if (!d.data.correo && !telefono) return { error: "Hace falta un correo o un móvil: si no, no hay por dónde avisar." };

  // Por WhatsApp solo con su consentimiento: lo exige WhatsApp a toda empresa.
  const consiente = Boolean(telefono) && marcado(formData, "consiente") === 1;
  db.prepare(
    `INSERT INTO alertas_destinatarios
       (nombre, correo, telefono, por_correo, por_whatsapp, caidas, degradados, recuperaciones, whatsapp_consentido_el)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? THEN datetime('now') END)`,
  ).run(
    d.data.nombre, d.data.correo || null, telefono,
    d.data.correo ? 1 : 0, consiente ? 1 : 0,
    1, marcado(formData, "degradados"), 1, consiente ? 1 : 0,
  );
  audit({ actorId: admin.id, actorName: admin.name, action: "alertas.destinatario", entity: "alertas", detail: `añadido ${d.data.nombre}` });
  revalidatePath("/admin/estado");
  return { ok: true };
}

export async function actualizarDestinatarioAction(formData: FormData): Promise<void> {
  const admin = await requireRole("admin");
  await exigirIdentidadReciente();
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) return;
  // WhatsApp no se enciende sin un consentimiento anotado, se marque lo que se marque.
  const r = db.prepare(
    `UPDATE alertas_destinatarios SET por_correo = ?,
       por_whatsapp = CASE WHEN whatsapp_consentido_el IS NOT NULL THEN ? ELSE 0 END,
       caidas = ?, degradados = ?, recuperaciones = ?, activo = ?
      WHERE id = ?`,
  ).run(
    marcado(formData, "por_correo"), marcado(formData, "por_whatsapp"), marcado(formData, "caidas"),
    marcado(formData, "degradados"), marcado(formData, "recuperaciones"), marcado(formData, "activo"), id,
  );
  if (r.changes) {
    audit({ actorId: admin.id, actorName: admin.name, action: "alertas.destinatario", entity: "alertas", entityId: id, detail: "preferencias cambiadas" });
  }
  revalidatePath("/admin/estado");
}

export async function borrarDestinatarioAction(formData: FormData): Promise<void> {
  const admin = await requireRole("admin");
  await exigirIdentidadReciente();
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) return;
  const fila = db.prepare("SELECT nombre FROM alertas_destinatarios WHERE id = ?").get(id) as { nombre: string } | undefined;
  if (!fila) return;
  db.prepare("DELETE FROM alertas_destinatarios WHERE id = ?").run(id);
  audit({ actorId: admin.id, actorName: admin.name, action: "alertas.destinatario", entity: "alertas", entityId: id, detail: `quitado ${fila.nombre}` });
  revalidatePath("/admin/estado");
}

export async function guardarEsperaAction(formData: FormData): Promise<void> {
  const admin = await requireRole("admin");
  await exigirIdentidadReciente();
  const n = Number(formData.get("espera"));
  if (!Number.isInteger(n) || n < 5 || n > 1440) return;
  setSetting("alertas_espera_minutos", String(n));
  audit({ actorId: admin.id, actorName: admin.name, action: "alertas.espera", entity: "alertas", detail: `${n} minutos` });
  revalidatePath("/admin/estado");
}

/** Un aviso de prueba a todos los destinatarios activos, por cada canal configurado. */
export async function enviarPruebaAction(_prev: AdminState, _formData: FormData): Promise<AdminState> {
  const admin = await requireRole("admin");
  await exigirIdentidadReciente();
  const config = configuracionAlertas();
  if (!config.correo && !config.whatsapp) {
    return { error: "No hay ningún canal configurado: falta el proveedor de correo o la plantilla de WhatsApp." };
  }
  // Una prueba por minuto como mucho: la clave lleva el minuto.
  const minuto = new Date().toISOString().slice(0, 16);
  const n = encolarAvisos(db, { aviso: "prueba", incidenteId: null, nombre: "Prueba", detalle: "", excluir: null, prueba: minuto }, config);
  if (!n) return { error: "Nadie la recibiría: ningún destinatario activo con un canal configurado, o ya se mandó una este minuto." };
  const enviados = await enviarAvisosPendientes(db, config, SITE_URL);
  audit({ actorId: admin.id, actorName: admin.name, action: "alertas.prueba", entity: "alertas", detail: `${n} en cola, ${enviados} enviados` });
  revalidatePath("/admin/estado");
  return { ok: true, error: enviados < n ? `Salieron ${enviados} de ${n}: mire «Avisos enviados» para ver por qué.` : undefined };
}
