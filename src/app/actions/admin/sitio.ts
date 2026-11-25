"use server";

import { exigirIdentidadReciente } from "@/lib/identidad";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, db, setSetting } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { borrarFotoEquipo, guardarFotoEquipo } from "@/lib/data";
import { tipoDeImagen } from "@/lib/imagen";
import { EQUIPOS } from "@/lib/equipos";
import type { AdminState } from "./estado";

/* ---------------------------------------------------------- mensajes ----- */

export async function toggleContactHandledAction(formData: FormData) {
  await requireRole("admin");
  const messageId = Number(formData.get("messageId"));
  if (!Number.isInteger(messageId)) return;

  db.prepare(
    "UPDATE contact_messages SET handled = CASE handled WHEN 1 THEN 0 ELSE 1 END WHERE id = ?",
  ).run(messageId);

  revalidatePath("/admin/mensajes");
  revalidatePath("/admin");
}

/* ----------------------------------------------------------- ajustes ----- */

const SETTING_KEYS = [
  "company_name",
  "company_legal",
  "tagline",
  "address",
  "city",
  "phone_pbx",
  "phone_mobile",
  "fax",
  "email",
  "hours",
  "map_lat",
  "map_lng",
  "chatbot_name",
  "chatbot_greeting",
  "support_sla_hours",
  "2fa_plazo_dias",
  "delegado_datos",
  "alojamiento_datos",
] as const;

/** Ajustes numéricos de cotizaciones y seguimiento, con su mínimo y su máximo. */
const AJUSTES_NUMERICOS: Record<string, [number, number]> = {
  cotizacion_dias_validez: [1, 30],
  cotizacion_horas_respuesta: [1, 240],
  enlace_cotizacion_dias: [1, 90],
  seguimiento_dias_tras_entrega: [0, 60],
  codigo_minutos: [3, 30],
};

const TOGGLE_KEYS = [
  "chatbot_enabled",
  "registration_open",
  "maintenance_mode",
  "seguimiento_pin_obligatorio",
] as const;

export async function saveSettingsAction(
  _prev: AdminState,
  formData: FormData,
): Promise<AdminState> {
  const admin = await requireRole("admin");
  await exigirIdentidadReciente();

  for (const key of SETTING_KEYS) {
    const value = formData.get(key);
    if (value !== null) setSetting(key, String(value).slice(0, 2000));
  }
  // El personal siempre lleva segundo factor; lo que se decide aquí es si los
  // clientes también. Se guarda como lista de figuras de usuario porque es lo
  // que lee `rolesObligados()`.
  setSetting(
    "2fa_obligatorio",
    formData.get("2fa_clientes") === "on" ? "customer,employee,admin" : "employee,admin",
  );

  for (const key of TOGGLE_KEYS) {
    setSetting(key, formData.get(key) === "on" ? "1" : "0");
  }
  // Un número fuera de rango —o vacío— no se guarda: se queda el que había.
  for (const [key, [min, max]] of Object.entries(AJUSTES_NUMERICOS)) {
    const n = Number(formData.get(key));
    if (formData.get(key) !== null && String(formData.get(key)).trim() !== "" && Number.isInteger(n) && n >= min && n <= max) {
      setSetting(key, String(n));
    }
  }

  audit({
    actorId: admin.id,
    actorName: admin.name,
    action: "settings.updated",
    entity: "platform",
  });

  // Los ajustes alimentan la cabecera, el pie y el asistente virtual.
  revalidatePath("/", "layout");
  return { ok: true };
}


/* ------------------------------------- fotografías de los equipos -------- */

/** Lo que cabe en una tarjeta: 1200×675 en JPEG ronda los 200 KB. */
const TOPE_FOTO = 2 * 1024 * 1024;

const fotoSchema = z.object({
  clave: z.string().refine((v) => EQUIPOS.some((e) => e.icon === v), "Ese equipo no existe"),
  imagen: z
    .string()
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, "Formato de imagen no admitido"),
});

/**
 * Guarda la fotografía de un equipo.
 *
 * Llega ya recortada a 16:9 y comprimida por el navegador —de ahí que venga
 * como `data:`—, así que el servidor no necesita ninguna biblioteca de
 * imágenes: solo comprueba el formato, el tamaño y que el equipo exista.
 */
export async function guardarFotoEquipoAction(
  _prev: AdminState,
  formData: FormData,
): Promise<AdminState> {
  const admin = await requireRole("admin");

  const datos = fotoSchema.safeParse({
    clave: formData.get("clave"),
    imagen: formData.get("imagen"),
  });
  if (!datos.success) {
    const error = datos.error.issues[0]?.message ?? "No se pudo leer la imagen";
    return { error };
  }

  const [cabecera, base64] = datos.data.imagen.split(",");
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length === 0) return { error: "La imagen llegó vacía" };
  if (bytes.length > TOPE_FOTO) {
    return { error: `La imagen pesa ${(bytes.length / 1024 / 1024).toFixed(1)} MB y el tope son 2 MB` };
  }

  // Lo que dice la cabecera lo escribe quien envía; lo que vale es lo que dicen
  // los bytes. Se guarda el tipo real, y si no es una imagen, nada.
  const declarado = cabecera.slice("data:".length, cabecera.indexOf(";"));
  const mime = tipoDeImagen(bytes);
  if (!mime || mime !== declarado) {
    return { error: "El archivo no es una imagen JPEG, PNG o WebP válida" };
  }
  guardarFotoEquipo(datos.data.clave, mime, bytes, admin.name);

  audit({
    actorId: admin.id,
    actorName: admin.name,
    action: "equipo.foto.actualizada",
    entity: "equipo",
    entityId: datos.data.clave,
    detail: `${(bytes.length / 1024).toFixed(0)} KB`,
  });

  revalidatePath("/");
  revalidatePath("/admin/equipos");
  return { ok: true };
}

/** Retira la fotografía: el equipo vuelve a mostrar su ilustración. */
export async function borrarFotoEquipoAction(formData: FormData): Promise<void> {
  const admin = await requireRole("admin");
  const clave = String(formData.get("clave") ?? "");
  if (!EQUIPOS.some((e) => e.icon === clave)) return;

  if (borrarFotoEquipo(clave)) {
    audit({
      actorId: admin.id,
      actorName: admin.name,
      action: "equipo.foto.retirada",
      entity: "equipo",
      entityId: clave,
    });
    revalidatePath("/");
    revalidatePath("/admin/equipos");
  }
}
