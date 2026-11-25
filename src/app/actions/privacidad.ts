"use server";

import { exigirIdentidadReciente } from "@/lib/identidad";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/db";
import { requireRole, requireUser } from "@/lib/auth";
import {
  anonimizarCuenta,
  crearSolicitudDerecho,
  getSolicitudDerecho,
  purgarCaducados,
  resolverSolicitudDerecho,
} from "@/lib/data";
import { DERECHOS, DIAS_RESPUESTA, type TipoDerecho } from "@/lib/privacidad";

export interface PrivacidadState {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
}

/* ------------------------------------------------------ el titular pide -- */

const solicitudSchema = z.object({
  tipo: z.enum(Object.keys(DERECHOS) as [TipoDerecho, ...TipoDerecho[]]),
  detalle: z.string().trim().max(2000),
});

/**
 * Una persona ejerce uno de sus derechos. Queda registrado con su vencimiento
 * —quince días— y aparece en la cola de Privacidad de administración. No se
 * pide justificación (art. 13); para la rectificación sí conviene contar qué
 * dato está mal, así que ahí el detalle es obligatorio.
 */
export async function solicitarDerechoAction(
  _prev: PrivacidadState,
  formData: FormData,
): Promise<PrivacidadState> {
  const user = await requireUser();
  const parsed = solicitudSchema.safeParse({
    tipo: formData.get("tipo"),
    detalle: formData.get("detalle") ?? "",
  });
  if (!parsed.success) return { error: "Elija qué derecho quiere ejercer." };
  if (parsed.data.tipo === "rectificacion" && parsed.data.detalle.length < 5) {
    return { fieldErrors: { detalle: "Indique qué dato hay que corregir y cuál es el correcto." } };
  }

  const id = crearSolicitudDerecho(user, parsed.data.tipo, parsed.data.detalle);
  audit({
    actorId: user.id,
    actorName: user.name,
    action: "derecho.solicitado",
    entity: "solicitud_derecho",
    entityId: id,
    detail: `${DERECHOS[parsed.data.tipo].nombre} (vence en ${DIAS_RESPUESTA} días)`,
  });
  revalidatePath("/cuenta/datos");
  revalidatePath("/admin/privacidad");
  return { ok: true };
}

/* ------------------------------------------------- administración atiende */

const resolverSchema = z.object({
  id: z.coerce.number().int().positive(),
  decision: z.enum(["atender", "rechazar", "anonimizar"]),
  respuesta: z.string().trim().min(5, "Escriba la respuesta que recibirá la persona.").max(2000),
});

/**
 * Cerrar una solicitud. «Anonimizar» es atender una de eliminación dejando la
 * cuenta ilegible; solo vale para esas. Rechazar también exige respuesta: la
 * ley obliga a decir por qué (art. 18 enumera los casos).
 */
export async function resolverSolicitudDerechoAction(
  _prev: PrivacidadState,
  formData: FormData,
): Promise<PrivacidadState> {
  const admin = await requireRole("admin");
  await exigirIdentidadReciente();
  const parsed = resolverSchema.safeParse({
    id: formData.get("id"),
    decision: formData.get("decision"),
    respuesta: formData.get("respuesta"),
  });
  if (!parsed.success) {
    return { fieldErrors: { respuesta: parsed.error.issues[0]?.message ?? "Datos inválidos." } };
  }
  const solicitud = getSolicitudDerecho(parsed.data.id);
  if (!solicitud || solicitud.estado !== "pendiente") return { error: "Esa solicitud ya no está pendiente." };

  if (parsed.data.decision === "anonimizar") {
    if (solicitud.tipo !== "eliminacion" || !solicitud.user_id) {
      return { error: "Solo se anonimiza una cuenta para atender una solicitud de eliminación." };
    }
    if (solicitud.user_id === admin.id) return { error: "No puede anonimizar su propia cuenta." };
    anonimizarCuenta(solicitud.user_id);
  }

  resolverSolicitudDerecho(
    solicitud.id,
    parsed.data.decision === "rechazar" ? "rechazada" : "atendida",
    parsed.data.respuesta,
    admin.id,
  );
  audit({
    actorId: admin.id,
    actorName: admin.name,
    action: parsed.data.decision === "anonimizar" ? "derecho.cuenta_anonimizada" : `derecho.${parsed.data.decision === "rechazar" ? "rechazado" : "atendido"}`,
    entity: "solicitud_derecho",
    entityId: solicitud.id,
    detail: `${DERECHOS[solicitud.tipo].nombre} de ${solicitud.correo}`,
  });
  revalidatePath("/admin/privacidad");
  return { ok: true };
}

export async function purgarAhoraAction(): Promise<void> {
  const admin = await requireRole("admin");
  const r = purgarCaducados();
  audit({
    actorId: admin.id,
    actorName: admin.name,
    action: "privacidad.purga",
    entity: "privacidad",
    detail: `${r.visitas} visitas, ${r.conversaciones} conversaciones, ${r.contacto} mensajes`,
  });
  revalidatePath("/admin/privacidad");
}
