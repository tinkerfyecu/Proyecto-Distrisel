"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getCotizacion, registrarConsentimiento } from "@/lib/data";
import {
  comprobarPermitido,
  cuotaPorRed,
  direccionCliente,
  registrarAcierto,
  registrarFallo,
} from "@/lib/intentos";
import {
  accesoVerificado,
  anotarUso,
  enlacePorToken,
  pinCorrecto,
} from "@/lib/enlaces";
import {
  COTIZACION_COOKIE,
  cotizacionCookieOptions,
  firmarAccesoEnlace,
} from "@/lib/session";
import {
  aceptar,
  crearCotizacion,
  pedirCambios,
  pedirVinculo,
  rechazar,
  type Actor,
} from "@/lib/cotizaciones/operaciones";
import { errores, leerCambios } from "@/lib/cotizaciones/formulario";
import { MENSAJE_CODIGO, comprobarCodigo } from "@/lib/codigos";
import type { CotizacionState } from "./cotizaciones";

/**
 * Las acciones de quien no tiene cuenta: pedir una cotización desde el sitio,
 * verificar el código de un enlace privado y, ya verificado, responder a la
 * oferta.
 *
 * `exigirAccesoCotizacion()` es la comprobación de estas últimas, y
 * `prueba-segmentos.mjs` la cuenta como tal.
 *
 * Pedir y verificar son públicas a propósito (`prueba-segmentos.mjs` las tiene
 * en su lista). Las demás exigen la sesión del enlace —`accesoVerificado()`—, que
 * solo abre la cotización de ese enlace y se comprueba contra la base en cada
 * llamada: un enlace revocado o una cotización borrada la cortan al instante.
 */

/* ------------------------------------------------- pedir sin cuenta -- */

const solicitudSchema = z.object({
  nombre: z.string().trim().min(3, "Escriba su nombre completo.").max(120),
  correo: z.string().trim().email("Ingrese un correo válido.").max(160),
  telefono: z.string().trim().max(40).optional(),
  empresa: z.string().trim().max(160).optional(),
  ruc: z
    .string()
    .trim()
    .regex(/^\d{10,13}$/, "El RUC tiene entre 10 y 13 dígitos.")
    .optional(),
  canal: z.enum(["correo", "telefono", "whatsapp"]).optional(),
  productId: z.coerce.number().int().positive("Seleccione un producto."),
  cantidad: z.coerce
    .number({ error: "Indique el volumen en galones." })
    .positive("Indique un volumen mayor que cero.")
    .max(10_000_000, "El volumen indicado es demasiado alto."),
  direccionEntrega: z.string().trim().min(8, "Indique dónde hay que entregarlo.").max(300),
  fechaDeseada: z.string().trim().max(20).optional(),
  contactoSitio: z.string().trim().max(160).optional(),
  instrucciones: z.string().trim().max(1000).optional(),
  // Campo trampa: invisible para una persona.
  website: z.string().max(0).optional(),
  aceptaPolitica: z.literal("1", {
    error: "Para preparar la cotización necesitamos su autorización para usar estos datos.",
  }),
});

/**
 * Pedir una cotización sin registrarse. El sitio no pone precio: responde con
 * el código de la solicitud y un ejecutivo prepara la oferta.
 */
export async function solicitarCotizacionPublicaAction(
  _prev: CotizacionState,
  formData: FormData,
): Promise<CotizacionState> {
  const campo = (n: string) => formData.get(n) || undefined;
  const parsed = solicitudSchema.safeParse({
    nombre: formData.get("nombre"),
    correo: formData.get("correo"),
    telefono: campo("telefono"),
    empresa: campo("empresa"),
    ruc: campo("ruc"),
    canal: campo("canal"),
    productId: formData.get("productId"),
    cantidad: formData.get("cantidad"),
    direccionEntrega: formData.get("direccionEntrega"),
    fechaDeseada: campo("fechaDeseada"),
    contactoSitio: campo("contactoSitio"),
    instrucciones: campo("instrucciones"),
    website: campo("website"),
    aceptaPolitica: formData.get("aceptaPolitica") ?? undefined,
  });
  if (!parsed.success) {
    const fieldErrors = errores(parsed.error.issues);
    // El campo trampa no se ve: a quien lo rellenó se le responde como si nada.
    if (fieldErrors.website) return { ok: true, code: "COT-recibida" };
    return { fieldErrors };
  }

  const cuota = cuotaPorRed("cotizacion", await direccionCliente(), 10);
  if (cuota) return { error: cuota };

  const d = parsed.data;
  // Primero el consentimiento: si no se pudiera guardar, no queda una
  // solicitud a medias de la que la persona no sabe nada.
  registrarConsentimiento({ correo: d.correo, finalidad: "cotizacion", otorgado: true });
  const r = crearCotizacion(
    {
      contactoNombre: d.nombre,
      contactoCorreo: d.correo,
      contactoTelefono: d.telefono,
      contactoEmpresa: d.empresa,
      contactoRuc: d.ruc,
      canalPreferido: d.canal,
      productId: d.productId,
      cantidad: d.cantidad,
      direccionEntrega: d.direccionEntrega,
      fechaDeseada: d.fechaDeseada,
      contactoSitio: d.contactoSitio,
      instrucciones: d.instrucciones,
    },
    "publico",
    null,
  );
  if (!r.ok) return { error: r.error };
  revalidatePath("/portal/cotizaciones");
  return { ok: true, code: r.code };
}

/* ----------------------------------------------- verificar el código -- */

export interface VerificacionState {
  error?: string;
}

/**
 * El código del enlace. Cinco fallos seguidos bloquean ese enlace un cuarto de
 * hora, y cincuenta desde una misma red, todos —el mismo límite que la
 * contraseña (`intentos.ts`)—. El error es el mismo si el código está mal, si el
 * enlace no existe o si se revocó: el mensaje no ayuda a adivinar nada.
 *
 * Entre comprobar el límite y anotar el fallo no hay ningún `await`.
 */
export async function verificarCotizacionAction(
  _prev: VerificacionState,
  formData: FormData,
): Promise<VerificacionState> {
  const token = String(formData.get("token") ?? "");
  const pin = String(formData.get("pin") ?? "");
  const ip = await direccionCliente();
  const enlace = enlacePorToken("cotizacion", token);
  const clave = enlace ? `enlace:${enlace.id}` : "enlace:desconocido";
  const bloqueo = comprobarPermitido("enlace", clave, ip);
  if (bloqueo) return { error: bloqueo };
  // Un enlace automático se abre con el último código enviado al móvil; uno
  // manual, con el código fijo que dio el ejecutivo. Los dos, con el mismo
  // límite de intentos alrededor.
  const resultado = !enlace
    ? "incorrecto"
    : enlace.modo === "automatico"
      ? comprobarCodigo(enlace, pin)
      : pinCorrecto(enlace, pin) ? "ok" : "incorrecto";
  if (!enlace || resultado !== "ok") {
    registrarFallo("enlace", clave, ip);
    return {
      error:
        resultado === "incorrecto"
          ? enlace?.modo === "automatico"
            ? MENSAJE_CODIGO.incorrecto
            : "El código no es correcto. Compruébelo con su ejecutivo de Distrisel."
          : MENSAJE_CODIGO[resultado as Exclude<typeof resultado, "ok">],
    };
  }
  registrarAcierto("enlace", clave);
  anotarUso(enlace.id);
  const store = await cookies();
  store.set(
    COTIZACION_COOKIE,
    await firmarAccesoEnlace("cotizacion", { enl: enlace.id, rec: enlace.cotizacion_id! }),
    cotizacionCookieOptions,
  );
  const c = getCotizacion(enlace.cotizacion_id!);
  audit({
    actorName: c?.contacto_nombre ?? "visitante",
    action: "cotizacion.enlace_verificado",
    entity: "cotizacion",
    entityId: c?.code ?? enlace.cotizacion_id,
  });
  redirect(`/cotizacion/${token}`);
}

/** Cerrar la sesión del enlace en este equipo. */
export async function salirCotizacionAction(formData: FormData): Promise<void> {
  const store = await cookies();
  store.delete(COTIZACION_COOKIE);
  redirect(`/cotizacion/${String(formData.get("token") ?? "")}`);
}

/* ------------------------------------------------ ya verificado ------ */

const CADUCADO = "Su acceso a esta cotización caducó. Vuelva a escribir el código para seguir.";

async function exigirAccesoCotizacion(formData: FormData): Promise<{ actor: Actor; id: number } | null> {
  const enlace = await accesoVerificado("cotizacion", String(formData.get("token") ?? ""));
  if (!enlace?.cotizacion_id) return null;
  const c = getCotizacion(enlace.cotizacion_id);
  if (!c) return null;
  return { actor: { tipo: "visitante", enlaceId: enlace.id, nombre: c.contacto_nombre }, id: c.id };
}

function hecho(r: { ok: true } | { ok: false; error: string }, formData: FormData): CotizacionState {
  if (!r.ok) return { error: r.error };
  revalidatePath(`/cotizacion/${String(formData.get("token") ?? "")}`);
  revalidatePath("/portal/cotizaciones", "layout");
  return { ok: true };
}

export async function pedirCambiosInvitadoAction(
  _prev: CotizacionState,
  formData: FormData,
): Promise<CotizacionState> {
  const v = await exigirAccesoCotizacion(formData);
  if (!v) return { error: CADUCADO };
  const datos = leerCambios(formData);
  if ("fieldErrors" in datos) return { fieldErrors: datos.fieldErrors };
  return hecho(pedirCambios(v.id, v.actor, datos), formData);
}

export async function aceptarInvitadoAction(
  _prev: CotizacionState,
  formData: FormData,
): Promise<CotizacionState> {
  const v = await exigirAccesoCotizacion(formData);
  if (!v) return { error: CADUCADO };
  const version = Number(formData.get("version"));
  if (!Number.isInteger(version) || version < 1) return { error: "Falta la versión que acepta." };
  return hecho(
    aceptar(v.id, v.actor, { version, cerrarCambios: formData.get("cerrarCambios") === "1" }),
    formData,
  );
}

export async function rechazarInvitadoAction(
  _prev: CotizacionState,
  formData: FormData,
): Promise<CotizacionState> {
  const v = await exigirAccesoCotizacion(formData);
  if (!v) return { error: CADUCADO };
  return hecho(rechazar(v.id, v.actor, String(formData.get("motivo") ?? "").trim().slice(0, 1000)), formData);
}

/**
 * Quien ya tiene cuenta de cliente y abre su enlace verificado puede llevarse
 * la cotización a su cuenta. El código prueba que la solicitud es suya; que la
 * empresa es suya lo prueba la aprobación de la cuenta: si aún no está
 * aprobada, el vínculo espera a esa aprobación.
 */
export async function vincularMiCuentaAction(
  _prev: CotizacionState,
  formData: FormData,
): Promise<CotizacionState> {
  const v = await exigirAccesoCotizacion(formData);
  if (!v || v.actor.tipo !== "visitante") return { error: CADUCADO };
  const cuenta = await getCurrentUser();
  if (!cuenta || cuenta.role !== "customer") return { error: "Entre con su cuenta de cliente para vincularla." };
  const r = pedirVinculo(v.id, cuenta, v.actor.enlaceId);
  if (!r.ok) return { error: r.error };
  revalidatePath("/cuenta", "layout");
  if (r.inmediato) redirect(`/cuenta/cotizaciones/${v.id}`);
  return hecho({ ok: true }, formData);
}
