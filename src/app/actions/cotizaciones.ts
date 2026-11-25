"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole, requireStaff } from "@/lib/auth";
import { cotizacionDeCliente, getCotizacion, getUser } from "@/lib/data";
import { crearEnlace, revocarEnlaces } from "@/lib/enlaces";
import { encolarCorreo } from "@/lib/datos/avisos";
import { despacharCorreos } from "@/lib/avisos/correo";
import { audit, db, getSetting } from "@/lib/db";
import { SITE_URL } from "@/lib/site-url";
import {
  aceptar,
  anotar,
  asignar,
  cerrar,
  crearCotizacion,
  crearPedido,
  emitirVersion,
  enviarEnlaceAutomatico,
  liberarRetencion,
  marcarTrabajo,
  pedirCambios,
  reabrir,
  rechazar,
  responderCambios,
  retener,
  revalidar,
  type Actor,
  type Resultado,
} from "@/lib/cotizaciones/operaciones";
import { aSqlite } from "@/lib/cotizaciones/reglas";
import { errores, leerCambios } from "@/lib/cotizaciones/formulario";
import type { PublicUser } from "@/lib/types";

/**
 * Acciones de las cotizaciones para clientes y personal. Cada una comprueba la
 * sesión por su cuenta (requireRole / requireStaff) y, si es de un cliente,
 * que la cotización sea suya: verla basta con ser de la misma empresa, pero
 * negociar, aceptar o rechazar es de quien la pidió.
 *
 * Las reglas —qué se puede hacer en cada estado, la versión vigente, los
 * plazos— están en `src/lib/cotizaciones/operaciones.ts`, no aquí.
 */

export interface CotizacionState {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
  /** Tras crear una cotización. */
  code?: string;
  id?: number;
  /** Tras crear un pedido. */
  pedidoId?: number;
  /** Un enlace privado recién creado: su dirección y su código, que solo se enseñan ahora. */
  enlace?: { url: string; pin: string | null };
  /** Un enlace automático enviado: a qué móvil (enmascarado) irán los códigos. */
  automatico?: string;
}

function respuesta(r: Resultado, id: number): CotizacionState {
  if (!r.ok) return { error: r.error };
  revalidar_(id);
  return { ok: true };
}

function revalidar_(id: number): void {
  revalidatePath(`/portal/cotizaciones/${id}`);
  revalidatePath("/portal/cotizaciones");
  revalidatePath(`/cuenta/cotizaciones/${id}`);
  revalidatePath("/cuenta/cotizaciones");
  revalidatePath("/portal", "layout");
  revalidatePath("/cuenta", "layout");
}

/**
 * La dirección pública del sitio para un enlace que se va a compartir. Si está
 * configurada, esa; si no, la de la petición —en una instalación local o de
 * pruebas no hay otra que funcione—.
 */
async function origenPublico(): Promise<string> {
  if (process.env.NEXT_PUBLIC_SITE_URL || process.env.RENDER_EXTERNAL_URL) return SITE_URL;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = (h.get("x-forwarded-proto") ?? "http").split(",")[0].trim();
  return host ? `${proto}://${host}` : SITE_URL;
}

const idSchema = z.coerce.number().int().positive();

/* ============================================================ clientes == */

const productoCantidad = {
  productId: z.coerce.number().int().positive("Seleccione un producto."),
  cantidad: z.coerce
    .number()
    .positive("Indique un volumen mayor que cero.")
    .max(10_000_000, "El volumen indicado es demasiado alto."),
  direccionEntrega: z.string().trim().min(8, "Indique la dirección o el punto de entrega.").max(300),
  fechaDeseada: z.string().trim().max(20).optional(),
  contactoSitio: z.string().trim().max(160).optional(),
  instrucciones: z.string().trim().max(1000).optional(),
};

const solicitudCuentaSchema = z.object(productoCantidad);

/**
 * Un cliente pide una cotización desde su cuenta. También con la cuenta en
 * revisión: negociar no exige estar aprobado, hacer un pedido sí.
 */
export async function solicitarCotizacionAction(
  _prev: CotizacionState,
  formData: FormData,
): Promise<CotizacionState> {
  const user = await requireRole("customer");
  const parsed = solicitudCuentaSchema.safeParse({
    productId: formData.get("productId"),
    cantidad: formData.get("cantidad"),
    direccionEntrega: formData.get("direccionEntrega"),
    fechaDeseada: formData.get("fechaDeseada") || undefined,
    contactoSitio: formData.get("contactoSitio") || undefined,
    instrucciones: formData.get("instrucciones") || undefined,
  });
  if (!parsed.success) return { fieldErrors: errores(parsed.error.issues) };
  const d = parsed.data;
  const r = crearCotizacion(
    {
      contactoNombre: user.name,
      contactoCorreo: user.email,
      contactoTelefono: user.phone,
      contactoEmpresa: user.company,
      contactoRuc: user.ruc,
      productId: d.productId,
      cantidad: d.cantidad,
      direccionEntrega: d.direccionEntrega,
      fechaDeseada: d.fechaDeseada,
      contactoSitio: d.contactoSitio,
      instrucciones: d.instrucciones,
    },
    "cuenta",
    { tipo: "cliente", user },
  );
  if (!r.ok) return { error: r.error };
  revalidar_(r.id);
  return { ok: true, code: r.code, id: r.id };
}

/** La cotización, si es de este cliente y la pidió él. Si no, nada. */
function propia(user: PublicUser, formData: FormData): { user: PublicUser; id: number } | null {
  const id = idSchema.safeParse(formData.get("cotizacionId"));
  if (!id.success) return null;
  const c = cotizacionDeCliente(user, id.data);
  if (!c || c.user_id !== user.id) return null;
  return { user, id: id.data };
}

const NO_ES_SUYA = "Esa cotización no está entre las suyas, o la pidió otra persona de su empresa.";

export async function pedirCambiosAction(_prev: CotizacionState, formData: FormData): Promise<CotizacionState> {
  const p = propia(await requireRole("customer"), formData);
  if (!p) return { error: NO_ES_SUYA };
  const datos = leerCambios(formData);
  if ("fieldErrors" in datos) return { fieldErrors: datos.fieldErrors };
  return respuesta(pedirCambios(p.id, { tipo: "cliente", user: p.user }, datos), p.id);
}

export async function aceptarAction(_prev: CotizacionState, formData: FormData): Promise<CotizacionState> {
  const p = propia(await requireRole("customer"), formData);
  if (!p) return { error: NO_ES_SUYA };
  const version = idSchema.safeParse(formData.get("version"));
  if (!version.success) return { error: "Falta la versión que acepta." };
  return respuesta(
    aceptar(p.id, { tipo: "cliente", user: p.user }, {
      version: version.data,
      cerrarCambios: formData.get("cerrarCambios") === "1",
    }),
    p.id,
  );
}

export async function rechazarAction(_prev: CotizacionState, formData: FormData): Promise<CotizacionState> {
  const p = propia(await requireRole("customer"), formData);
  if (!p) return { error: NO_ES_SUYA };
  const motivo = String(formData.get("motivo") ?? "").trim().slice(0, 1000);
  return respuesta(rechazar(p.id, { tipo: "cliente", user: p.user }, motivo), p.id);
}

/* ============================================================ personal == */

function delPersonal(user: PublicUser, formData: FormData): { actor: Actor; user: PublicUser; id: number } | null {
  const id = idSchema.safeParse(formData.get("cotizacionId"));
  if (!id.success || !getCotizacion(id.data)) return null;
  return { actor: { tipo: "personal", user }, user, id: id.data };
}

const NO_EXISTE = "La cotización no existe (o se borró al terminar su plazo).";

const solicitudPersonalSchema = z.object({
  ...productoCantidad,
  customerId: z.coerce.number().int().optional(),
  contactoNombre: z.string().trim().max(120).optional(),
  contactoCorreo: z.string().trim().max(160).optional(),
  contactoTelefono: z.string().trim().max(40).optional(),
  contactoEmpresa: z.string().trim().max(160).optional(),
});

/** El personal registra una solicitud que llegó por teléfono, correo o en persona. */
export async function crearCotizacionPersonalAction(
  _prev: CotizacionState,
  formData: FormData,
): Promise<CotizacionState> {
  const user = await requireStaff();
  const parsed = solicitudPersonalSchema.safeParse({
    productId: formData.get("productId"),
    cantidad: formData.get("cantidad"),
    direccionEntrega: formData.get("direccionEntrega"),
    fechaDeseada: formData.get("fechaDeseada") || undefined,
    contactoSitio: formData.get("contactoSitio") || undefined,
    instrucciones: formData.get("instrucciones") || undefined,
    customerId: formData.get("customerId") || undefined,
    contactoNombre: formData.get("contactoNombre") || undefined,
    contactoCorreo: formData.get("contactoCorreo") || undefined,
    contactoTelefono: formData.get("contactoTelefono") || undefined,
    contactoEmpresa: formData.get("contactoEmpresa") || undefined,
  });
  if (!parsed.success) return { fieldErrors: errores(parsed.error.issues) };
  const d = parsed.data;
  const cliente = d.customerId ? getUser(d.customerId) : null;
  if (d.customerId && (!cliente || cliente.role !== "customer" || cliente.status === "suspended")) {
    return { fieldErrors: { customerId: "Ese cliente no existe o está suspendido." } };
  }
  if (!cliente) {
    const correo = z.string().email().safeParse(d.contactoCorreo ?? "");
    if (!d.contactoNombre || d.contactoNombre.length < 3) {
      return { fieldErrors: { contactoNombre: "Escriba el nombre del contacto." } };
    }
    if (!correo.success) return { fieldErrors: { contactoCorreo: "Hace falta un correo válido." } };
  }
  const r = crearCotizacion(
    {
      contactoNombre: cliente?.name ?? d.contactoNombre!,
      contactoCorreo: cliente?.email ?? d.contactoCorreo!,
      contactoTelefono: cliente?.phone ?? d.contactoTelefono,
      contactoEmpresa: cliente?.company ?? d.contactoEmpresa,
      contactoRuc: cliente?.ruc ?? null,
      productId: d.productId,
      cantidad: d.cantidad,
      direccionEntrega: d.direccionEntrega,
      fechaDeseada: d.fechaDeseada,
      contactoSitio: d.contactoSitio,
      instrucciones: d.instrucciones,
      // Para un cliente registrado, la cotización es suya desde el principio.
      userId: cliente?.id ?? null,
    },
    "personal",
    { tipo: "personal", user },
  );
  if (!r.ok) return { error: r.error };
  revalidar_(r.id);
  return { ok: true, code: r.code, id: r.id };
}

export async function asignarCotizacionAction(_prev: CotizacionState, formData: FormData): Promise<CotizacionState> {
  const p = delPersonal(await requireStaff(), formData);
  if (!p) return { error: NO_EXISTE };
  const responsable = Number(formData.get("asignadaA")) || null;
  return respuesta(asignar(p.id, p.actor, responsable), p.id);
}

export async function marcarTrabajoAction(_prev: CotizacionState, formData: FormData): Promise<CotizacionState> {
  const p = delPersonal(await requireStaff(), formData);
  if (!p) return { error: NO_EXISTE };
  const estado = formData.get("estado") === "preparando" ? "preparando" : "en_revision";
  return respuesta(marcarTrabajo(p.id, p.actor, estado), p.id);
}

const ofertaSchema = z.object({
  productId: z.coerce.number().int().positive("Seleccione el producto."),
  cantidad: z.coerce.number().positive("El volumen tiene que ser mayor que cero.").max(10_000_000),
  precioUnitario: z.coerce
    .number({ error: "Escriba el precio por unidad." })
    .positive("Escriba el precio por unidad.")
    .max(1000, "Ese precio por unidad es demasiado alto."),
  cargoEntrega: z.coerce.number().min(0).max(1_000_000).default(0),
  impuestoPorcentaje: z.coerce.number().min(0, "El impuesto no puede ser negativo.").max(100),
  condicionesPago: z.string().trim().max(500).default(""),
  condicionesEntrega: z.string().trim().max(500).default(""),
  otrasCondiciones: z.string().trim().max(1000).default(""),
  diasValidez: z.coerce.number().int().min(1, "Al menos un día.").max(30, "Como mucho 30 días."),
  motivo: z.string().trim().max(1000).default(""),
});

export async function emitirVersionAction(_prev: CotizacionState, formData: FormData): Promise<CotizacionState> {
  const p = delPersonal(await requireStaff(), formData);
  if (!p) return { error: NO_EXISTE };
  const vacioACero = (v: FormDataEntryValue | null) => (v === "" || v == null ? "0" : v);
  const parsed = ofertaSchema.safeParse({
    productId: formData.get("productId"),
    cantidad: formData.get("cantidad"),
    precioUnitario: formData.get("precioUnitario") || undefined,
    cargoEntrega: vacioACero(formData.get("cargoEntrega")),
    impuestoPorcentaje: vacioACero(formData.get("impuestoPorcentaje")),
    condicionesPago: formData.get("condicionesPago") ?? "",
    condicionesEntrega: formData.get("condicionesEntrega") ?? "",
    otrasCondiciones: formData.get("otrasCondiciones") ?? "",
    diasValidez: formData.get("diasValidez") || 3,
    motivo: formData.get("motivo") ?? "",
  });
  if (!parsed.success) return { fieldErrors: errores(parsed.error.issues) };
  return respuesta(emitirVersion(p.id, p.actor, parsed.data, { origen: await origenPublico() }), p.id);
}

export async function responderCambiosAction(_prev: CotizacionState, formData: FormData): Promise<CotizacionState> {
  const p = delPersonal(await requireStaff(), formData);
  if (!p) return { error: NO_EXISTE };
  const cuerpo = String(formData.get("cuerpo") ?? "").trim().slice(0, 2000);
  if (cuerpo.length < 10) return { fieldErrors: { cuerpo: "Explíquele al cliente el motivo (al menos 10 caracteres)." } };
  const decision = formData.get("decision") === "aclaracion" ? "aclaracion" : "rechazar";
  return respuesta(responderCambios(p.id, p.actor, { decision, cuerpo }), p.id);
}

export async function anotarAction(_prev: CotizacionState, formData: FormData): Promise<CotizacionState> {
  const p = delPersonal(await requireStaff(), formData);
  if (!p) return { error: NO_EXISTE };
  const cuerpo = String(formData.get("cuerpo") ?? "").trim().slice(0, 2000);
  if (cuerpo.length < 3) return { fieldErrors: { cuerpo: "Escriba la nota." } };
  const tipo = formData.get("tipo") === "llamada" ? "llamada" : "nota";
  return respuesta(anotar(p.id, p.actor, tipo, cuerpo), p.id);
}

/** El cliente aceptó por teléfono, en una visita…: lo registra el personal. */
export async function registrarAceptacionAction(_prev: CotizacionState, formData: FormData): Promise<CotizacionState> {
  const p = delPersonal(await requireStaff(), formData);
  if (!p) return { error: NO_EXISTE };
  const version = idSchema.safeParse(formData.get("version"));
  if (!version.success) return { error: "Falta la versión." };
  const canal = ["telefono", "correo", "visita", "whatsapp"].includes(String(formData.get("canal")))
    ? String(formData.get("canal"))
    : "telefono";
  const nota = String(formData.get("nota") ?? "").trim().slice(0, 500);
  if (nota.length < 5) return { fieldErrors: { nota: "Anote quién aceptó y cómo (al menos 5 caracteres)." } };
  return respuesta(
    aceptar(p.id, p.actor, {
      version: version.data,
      cerrarCambios: formData.get("cerrarCambios") === "1",
      canal,
      nota,
    }),
    p.id,
  );
}

export async function cerrarCotizacionAction(_prev: CotizacionState, formData: FormData): Promise<CotizacionState> {
  const p = delPersonal(await requireStaff(), formData);
  if (!p) return { error: NO_EXISTE };
  const motivo = String(formData.get("motivo") ?? "").trim().slice(0, 1000);
  if (motivo.length < 5) return { fieldErrors: { motivo: "Escriba el motivo." } };
  const como = formData.get("como") === "rechazada" ? "rechazada" : "cerrada";
  return respuesta(cerrar(p.id, p.actor, { como, motivo }), p.id);
}

export async function reabrirAction(_prev: CotizacionState, formData: FormData): Promise<CotizacionState> {
  const user = await requireStaff();
  const id = idSchema.safeParse(formData.get("cotizacionId"));
  if (!id.success) return { error: NO_EXISTE };
  const motivo = String(formData.get("motivo") ?? "").trim().slice(0, 1000);
  if (motivo.length < 5) return { fieldErrors: { motivo: "Anote por qué se recupera." } };
  // Sin comprobar antes que exista: si la limpieza la borró, lo dice la operación.
  return respuesta(reabrir(id.data, { tipo: "personal", user }, motivo), id.data);
}

export async function retenerAction(_prev: CotizacionState, formData: FormData): Promise<CotizacionState> {
  const p = delPersonal(await requireStaff(), formData);
  if (!p) return { error: NO_EXISTE };
  const parsed = z
    .object({
      motivo: z.string().trim().min(5, "Escriba el motivo.").max(500),
      responsableId: z.coerce.number().int().positive("Elija un responsable."),
      revisarEl: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Elija la fecha de revisión."),
    })
    .safeParse({
      motivo: formData.get("motivo"),
      responsableId: formData.get("responsableId"),
      revisarEl: formData.get("revisarEl"),
    });
  if (!parsed.success) return { fieldErrors: errores(parsed.error.issues) };
  if (`${parsed.data.revisarEl} 23:59:59` < aSqlite(new Date())) {
    return { fieldErrors: { revisarEl: "La revisión tiene que ser hoy o más adelante." } };
  }
  return respuesta(retener(p.id, p.actor, parsed.data), p.id);
}

export async function liberarRetencionAction(_prev: CotizacionState, formData: FormData): Promise<CotizacionState> {
  const p = delPersonal(await requireStaff(), formData);
  if (!p) return { error: NO_EXISTE };
  const resolucion = String(formData.get("resolucion") ?? "").trim().slice(0, 500);
  if (resolucion.length < 5) return { fieldErrors: { resolucion: "Anote cómo se resolvió." } };
  return respuesta(liberarRetencion(Number(formData.get("retencionId")), p.actor, resolucion), p.id);
}

export async function revalidarAction(_prev: CotizacionState, formData: FormData): Promise<CotizacionState> {
  const p = delPersonal(await requireStaff(), formData);
  if (!p) return { error: NO_EXISTE };
  const hasta = String(formData.get("hasta") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(hasta)) return { fieldErrors: { hasta: "Elija hasta cuándo se mantiene." } };
  const nota = String(formData.get("nota") ?? "").trim().slice(0, 500);
  return respuesta(revalidar(p.id, p.actor, { hasta, nota }), p.id);
}

export async function crearPedidoAction(_prev: CotizacionState, formData: FormData): Promise<CotizacionState> {
  const p = delPersonal(await requireStaff(), formData);
  if (!p) return { error: NO_EXISTE };
  const r = crearPedido(p.id, p.actor);
  if (!r.ok) return { error: r.error };
  revalidar_(p.id);
  revalidatePath("/portal/pedidos", "layout");
  revalidatePath("/cuenta/pedidos", "layout");
  return { ok: true, pedidoId: r.pedidoId };
}

/* ---------------------------------------------------- enlace privado -- */

/**
 * Crea —o vuelve a crear— el enlace privado de una cotización de visitante, con
 * su código. El enlace sale por correo, sin precio y sin código; el código lo
 * da el ejecutivo por otro canal (teléfono, WhatsApp). Se enseñan una sola vez:
 * en la base no quedan legibles.
 */
export async function enviarEnlaceAction(_prev: CotizacionState, formData: FormData): Promise<CotizacionState> {
  const p = delPersonal(await requireStaff(), formData);
  if (!p) return { error: NO_EXISTE };
  const c = getCotizacion(p.id)!;
  if (c.user_id) {
    return { error: "Esta cotización ya está en la cuenta del cliente: la ve al entrar, sin enlace." };
  }
  // Automático: enlace por correo y códigos por SMS o WhatsApp, sin que nadie
  // tenga que llamar. Si no se puede (sin móvil, sin proveedor), se dice por qué.
  if (formData.get("modo") === "automatico") {
    const origen = await origenPublico();
    const r = db.transaction(() => enviarEnlaceAutomatico(c, origen, p.user.id))();
    if (!r.ok) return { error: r.motivo };
    despacharCorreos();
    revalidar_(p.id);
    return { ok: true, automatico: r.destino };
  }
  const dias = Number(getSetting("enlace_cotizacion_dias", "30")) || 30;
  const { token, pin } = crearEnlace({
    tipo: "cotizacion",
    recurso: c.id,
    creadoPor: p.user.id,
    conPin: true,
    venceEl: aSqlite(new Date(Date.now() + dias * 86400000)),
  });
  const url = `${await origenPublico()}/cotizacion/${token}`;
  encolarCorreo({
    clave: `cot:${c.id}:enlace:${Date.now()}`,
    destinatario: c.contacto_correo,
    asunto: `Su cotización de Distrisel — ${c.code}`,
    cuerpo:
      `Hola ${c.contacto_nombre}:\n\nPuede revisar su cotización ${c.code} en este enlace privado:\n${url}\n\n` +
      "Para abrirla necesitará además un código de seis cifras que le dará su ejecutivo de Distrisel por teléfono. " +
      "Desde ahí podrá aceptarla, pedir cambios o rechazarla, y crear su cuenta de cliente si quiere hacer el pedido.\n\n" +
      "Si no pidió esta cotización, ignore este mensaje.\n\nDistrisel S.A.",
    evento: "enlace",
    cifrar: true,
  });
  despacharCorreos();
  audit({
    actorId: p.user.id,
    actorName: p.user.name,
    action: "cotizacion.enlace_creado",
    entity: "cotizacion",
    entityId: c.code,
    detail: `para ${c.contacto_correo}; los anteriores quedan revocados`,
  });
  revalidar_(p.id);
  return { ok: true, enlace: { url, pin } };
}

export async function revocarEnlaceAction(_prev: CotizacionState, formData: FormData): Promise<CotizacionState> {
  const p = delPersonal(await requireStaff(), formData);
  if (!p) return { error: NO_EXISTE };
  const c = getCotizacion(p.id)!;
  const n = revocarEnlaces("cotizacion", c.id, p.user.id);
  audit({
    actorId: p.user.id,
    actorName: p.user.name,
    action: "cotizacion.enlace_revocado",
    entity: "cotizacion",
    entityId: c.code,
    detail: `${n} enlace(s)`,
  });
  revalidar_(p.id);
  return { ok: true };
}
