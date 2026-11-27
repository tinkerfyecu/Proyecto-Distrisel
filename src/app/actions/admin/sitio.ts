"use server";

import { exigirIdentidadReciente } from "@/lib/identidad";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, setSetting } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { borrarImagenSitio, editarDatosImagen, guardarImagenSitio, listProducts } from "@/lib/data";
import { tipoDeImagen } from "@/lib/imagen";
import { FORMA_CLAVE, huecosDeImagen } from "@/lib/imagenes";
import type { AdminState, ImagenState } from "./estado";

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
  "mesa_ia",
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


/* ------------------------------------------------ imágenes del sitio ---- */

/** Lo que cabe en una tarjeta: 1200×675 en JPEG ronda los 200 KB. */
const TOPE_FOTO = 2 * 1024 * 1024;

/**
 * La clave tiene que ser la de un hueco que existe hoy —un equipo, un sector, un
 * producto del catálogo o la franja de la portada—: con cualquier otra, la tabla
 * acabaría guardando imágenes que no se ven en ninguna parte.
 */
function huecoValido(clave: string) {
  if (!FORMA_CLAVE.test(clave)) return null;
  return huecosDeImagen(listProducts(true)).find((h) => h.clave === clave) ?? null;
}

const textoCorto = (max: number, nombre: string) =>
  z
    .string()
    .trim()
    .max(max, `${nombre}: como mucho ${max} caracteres`)
    .optional()
    .transform((v) => v || null);

const datosImagenSchema = z.object({
  etiqueta: textoCorto(80, "El nombre"),
  descripcion: textoCorto(200, "La descripción"),
});

const imagenSchema = z.object({
  imagen: z
    .string()
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, "Formato de imagen no admitido"),
});

function revalidarImagenes() {
  // La portada, el catálogo y las fichas leen las imágenes: todas a la vez.
  revalidatePath("/", "layout");
}

/**
 * Guarda la fotografía de un hueco del sitio.
 *
 * Llega ya recortada a su medida y comprimida por el navegador —de ahí que venga
 * como `data:`—, así que el servidor no necesita ninguna biblioteca de imágenes:
 * solo comprueba el formato, el tamaño y que el hueco exista.
 */
export async function guardarImagenSitioAction(
  _prev: ImagenState,
  formData: FormData,
): Promise<ImagenState> {
  const admin = await requireRole("admin");

  const clave = String(formData.get("clave") ?? "");
  const hueco = huecoValido(clave);
  if (!hueco) return { error: "Esa imagen no existe en el sitio" };

  const datos = imagenSchema.safeParse({ imagen: formData.get("imagen") });
  if (!datos.success) {
    return { clave, error: datos.error.issues[0]?.message ?? "No se pudo leer la imagen" };
  }
  // El nombre del archivo es la primera pista de cuál es cuál; solo se usa si la
  // imagen aún no tiene nombre propio. Se recorta en vez de rechazarse.
  const nombreArchivo = String(formData.get("nombre_archivo") ?? "").trim().slice(0, 80) || null;

  const [cabecera, base64] = datos.data.imagen.split(",");
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length === 0) return { clave, error: "La imagen llegó vacía" };
  if (bytes.length > TOPE_FOTO) {
    return { clave, error: `La imagen pesa ${(bytes.length / 1024 / 1024).toFixed(1)} MB y el tope son 2 MB` };
  }

  // Lo que dice la cabecera lo escribe quien envía; lo que vale es lo que dicen
  // los bytes. Se guarda el tipo real, y si no es una imagen, nada.
  const declarado = cabecera.slice("data:".length, cabecera.indexOf(";"));
  const mime = tipoDeImagen(bytes);
  if (!mime || mime !== declarado) {
    return { clave, error: "El archivo no es una imagen JPEG, PNG o WebP válida" };
  }
  guardarImagenSitio(clave, mime, bytes, admin.name, nombreArchivo);

  audit({
    actorId: admin.id,
    actorName: admin.name,
    action: "imagen.actualizada",
    entity: "imagen",
    entityId: clave,
    detail: `${hueco.nombre} · ${(bytes.length / 1024).toFixed(0)} KB`,
  });

  revalidarImagenes();
  return { ok: true, clave, mensaje: `La fotografía de «${hueco.nombre}» se guardó y ya está en el sitio.` };
}

/** Cambia el nombre y la descripción de una fotografía ya subida. */
export async function datosImagenSitioAction(
  _prev: ImagenState,
  formData: FormData,
): Promise<ImagenState> {
  const admin = await requireRole("admin");
  const clave = String(formData.get("clave") ?? "");
  const hueco = huecoValido(clave);
  if (!hueco) return { error: "Esa imagen no existe en el sitio" };

  const textos = datosImagenSchema.safeParse({
    etiqueta: formData.get("etiqueta") ?? undefined,
    descripcion: formData.get("descripcion") ?? undefined,
  });
  if (!textos.success) return { clave, error: textos.error.issues[0]?.message };
  if (!editarDatosImagen(clave, textos.data.etiqueta, textos.data.descripcion)) {
    return { clave, error: "Primero suba una fotografía: el dibujo no lleva nombre propio" };
  }

  audit({
    actorId: admin.id,
    actorName: admin.name,
    action: "imagen.datos",
    entity: "imagen",
    entityId: clave,
    detail: textos.data.etiqueta ?? "(sin nombre)",
  });
  revalidarImagenes();
  return { ok: true, clave, mensaje: "Nombre y descripción guardados." };
}

/** Retira la fotografía: el hueco vuelve a mostrar su ilustración. */
export async function borrarImagenSitioAction(
  _prev: ImagenState,
  formData: FormData,
): Promise<ImagenState> {
  const admin = await requireRole("admin");
  const clave = String(formData.get("clave") ?? "");
  const hueco = huecoValido(clave);
  if (!hueco) return { error: "Esa imagen no existe en el sitio" };

  if (borrarImagenSitio(clave)) {
    audit({
      actorId: admin.id,
      actorName: admin.name,
      action: "imagen.retirada",
      entity: "imagen",
      entityId: clave,
      detail: hueco.nombre,
    });
    revalidarImagenes();
  }
  return { ok: true, clave, mensaje: "Fotografía retirada: vuelve a verse el dibujo." };
}
