"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { audit, getSetting } from "@/lib/db";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { getOrder, solicitudesVisibles } from "@/lib/data";
import {
  anotarUso,
  crearEnlace,
  enlacePorToken,
  pinCorrecto,
  revocarEnlaces,
} from "@/lib/enlaces";
import {
  comprobarPermitido,
  direccionCliente,
  registrarAcierto,
  registrarFallo,
} from "@/lib/intentos";
import { SEGUIMIENTO_COOKIE, firmarAccesoEnlace, seguimientoCookieOptions } from "@/lib/session";
import { SITE_URL } from "@/lib/site-url";
import { etapaDe } from "@/lib/pedidos/etapas";
import { MENSAJE_CODIGO, comprobarCodigo } from "@/lib/codigos";
import { canalesConfigurados, enmascararTelefono, normalizarMovil } from "@/lib/avisos/mensajeria";
import { encolarCorreo } from "@/lib/datos/avisos";
import { correoConfigurado, despacharCorreos } from "@/lib/avisos/correo";
import { z } from "zod";
import { aSqlite } from "@/lib/cotizaciones/reglas";
import type { PublicUser } from "@/lib/types";

/**
 * El enlace de seguimiento de un pedido: lo crea el personal o alguien de la
 * empresa del cliente, para pasárselo a quien recibe el combustible (el
 * supervisor de bodega, el guardia). Abre el estado del despacho de ese pedido y
 * nada más: ni precios, ni la cuenta, ni otros pedidos.
 *
 * Con código por defecto. Sin código solo si administración lo permite en los
 * ajustes y quien lo crea lo elige.
 */

export interface SeguimientoState {
  ok?: boolean;
  error?: string;
  enlace?: { url: string; pin: string | null };
  /** Con códigos automáticos: a dónde irán. */
  automatico?: string;
}

/** El pedido, si quien llama puede gestionar su seguimiento. */
function pedidoGestionable(user: PublicUser, formData: FormData): { user: PublicUser; orderId: number } | null {
  const orderId = Number(formData.get("orderId"));
  const order = Number.isInteger(orderId) ? getOrder(orderId) : null;
  if (!order) return null;
  if (user.role === "employee" || user.role === "admin") return { user, orderId };
  // Un cliente: los pedidos que ve son los de su empresa (o los suyos).
  if (user.role === "customer" && solicitudesVisibles(user).some((o) => o.id === orderId)) {
    return { user, orderId };
  }
  return null;
}

async function origenPublico(): Promise<string> {
  if (process.env.NEXT_PUBLIC_SITE_URL || process.env.RENDER_EXTERNAL_URL) return SITE_URL;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = (h.get("x-forwarded-proto") ?? "http").split(",")[0].trim();
  return host ? `${proto}://${host}` : SITE_URL;
}

export async function crearSeguimientoAction(
  _prev: SeguimientoState,
  formData: FormData,
): Promise<SeguimientoState> {
  const g = pedidoGestionable(await requireUser(), formData);
  if (!g) return { error: "Ese pedido no está entre los que puede gestionar." };
  const order = getOrder(g.orderId)!;
  const etapa = etapaDe(order);
  // Solo de un pedido en firme: antes de confirmar no hay despacho que seguir.
  if (["pendiente_confirmacion", "cambios_pendientes", "rechazado"].includes(etapa)) {
    return { error: "El seguimiento se comparte cuando el pedido está confirmado." };
  }
  // Quién lo recibe. Con su móvil, los códigos le llegan solos por SMS o
  // WhatsApp; con su correo, también el enlace. Sin móvil, el enlace lleva el
  // código fijo de siempre, que pasa quien lo crea.
  const telefonoEscrito = String(formData.get("telefonoReceptor") ?? "").trim();
  const correoEscrito = String(formData.get("correoReceptor") ?? "").trim();
  const telefono = telefonoEscrito ? normalizarMovil(telefonoEscrito) : null;
  if (telefonoEscrito && !telefono) {
    return { error: "Ese número no es un móvil válido. Escríbalo como 099 123 4567 o con el prefijo del país." };
  }
  if (correoEscrito && !z.string().email().max(160).safeParse(correoEscrito).success) {
    return { error: "Ese correo no es válido." };
  }
  if (correoEscrito && !telefono) {
    return { error: "Para mandarle el enlace por correo hace falta también su móvil: el código le llega ahí." };
  }
  if (correoEscrito && !correoConfigurado()) {
    return { error: "El correo no está configurado: deje ese campo en blanco y pásele usted el enlace." };
  }
  const canales = canalesConfigurados();
  if (telefono && !canales.length) {
    return { error: "Los códigos automáticos no están disponibles. Deje el móvil en blanco: el enlace llevará un código que usted le pasa." };
  }
  const pedido = formData.get("canalReceptor") === "whatsapp" ? "whatsapp" : "sms";
  const canal = canales.includes(pedido) ? pedido : canales[0];

  const sinPinPermitido = getSetting("seguimiento_pin_obligatorio", "1") !== "1";
  const conPin = !(sinPinPermitido && formData.get("sinPin") === "1");
  const crudo = getSetting("seguimiento_dias_tras_entrega", "7").trim();
  const diasTras = crudo !== "" && Number(crudo) >= 0 ? Number(crudo) : 7;
  const terminado = ["entregado", "cancelado"].includes(etapa);
  const { token, pin } = crearEnlace({
    tipo: "seguimiento",
    recurso: order.id,
    creadoPor: g.user.id,
    conPin,
    venceEl: terminado
      ? aSqlite(new Date(Date.parse(`${(order.entregado_el ?? order.updated_at).replace(" ", "T")}Z`) + diasTras * 86400000))
      : null,
    automatico: telefono ? { telefono, canal: canal!, correo: correoEscrito || null } : undefined,
  });
  const url = `${await origenPublico()}/seguimiento/${token}`;
  if (telefono && correoEscrito) {
    encolarCorreo({
      clave: `seguimiento:${order.id}:${token.slice(0, 12)}`,
      destinatario: correoEscrito,
      asunto: "Seguimiento de un despacho de Distrisel",
      cuerpo:
        `Hola:\n\nLe compartieron el seguimiento de un despacho de combustible de Distrisel. Puede verlo en este enlace:\n${url}\n\n` +
        `Al abrirlo le enviaremos un código por ${canal === "whatsapp" ? "WhatsApp" : "SMS"} a su teléfono terminado en ${telefono.slice(-2)}. ` +
        "Verá en qué etapa está el despacho; nada más.\n\nSi no esperaba este mensaje, ignórelo.\n\nDistrisel S.A.",
      evento: "enlace_seguimiento",
      cifrar: true,
    });
    despacharCorreos();
  }
  audit({
    actorId: g.user.id,
    actorName: g.user.name,
    action: "seguimiento.enlace_creado",
    entity: "order",
    entityId: order.code,
    detail: telefono
      ? `códigos automáticos por ${canal} a ${enmascararTelefono(telefono)}${correoEscrito ? ", enlace por correo" : ""}`
      : conPin ? "con código" : "sin código",
  });
  revalidatePath(`/cuenta/pedidos/${order.id}`);
  revalidatePath(`/portal/pedidos/${order.id}`);
  return {
    ok: true,
    enlace: { url, pin },
    automatico: telefono
      ? `${correoEscrito ? `Enviamos el enlace a ${correoEscrito}. ` : ""}Los códigos le llegarán por ${canal === "whatsapp" ? "WhatsApp" : "SMS"} al ${enmascararTelefono(telefono)} cuando los pida.`
      : undefined,
  };
}

export async function revocarSeguimientoAction(
  _prev: SeguimientoState,
  formData: FormData,
): Promise<SeguimientoState> {
  const g = pedidoGestionable(await requireUser(), formData);
  if (!g) return { error: "Ese pedido no está entre los que puede gestionar." };
  const order = getOrder(g.orderId)!;
  const n = revocarEnlaces("seguimiento", order.id, g.user.id);
  audit({
    actorId: g.user.id,
    actorName: g.user.name,
    action: "seguimiento.enlace_revocado",
    entity: "order",
    entityId: order.code,
    detail: `${n} enlace(s)`,
  });
  revalidatePath(`/cuenta/pedidos/${order.id}`);
  revalidatePath(`/portal/pedidos/${order.id}`);
  return { ok: true };
}

/* ------------------------------------------------ verificar (público) -- */

export interface VerificacionSeguimientoState {
  error?: string;
}

/** El código del seguimiento, con el mismo límite de intentos que la cotización. */
export async function verificarSeguimientoAction(
  _prev: VerificacionSeguimientoState,
  formData: FormData,
): Promise<VerificacionSeguimientoState> {
  const token = String(formData.get("token") ?? "");
  const pin = String(formData.get("pin") ?? "");
  const ip = await direccionCliente();
  const enlace = enlacePorToken("seguimiento", token);
  const clave = enlace ? `seguimiento:${enlace.id}` : "seguimiento:desconocido";
  const bloqueo = comprobarPermitido("enlace", clave, ip);
  if (bloqueo) return { error: bloqueo };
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
            : "El código no es correcto. Pídaselo a quien le compartió el enlace."
          : MENSAJE_CODIGO[resultado as Exclude<typeof resultado, "ok">],
    };
  }
  registrarAcierto("enlace", clave);
  anotarUso(enlace.id);
  const store = await cookies();
  store.set(
    SEGUIMIENTO_COOKIE,
    await firmarAccesoEnlace("seguimiento", { enl: enlace.id, rec: enlace.pedido_id! }),
    seguimientoCookieOptions,
  );
  // Solo se registra quién: nadie con sesión, o la cuenta si la hay.
  const quien = await getCurrentUser();
  audit({
    actorId: quien?.id ?? null,
    actorName: quien?.name ?? "receptor del enlace",
    action: "seguimiento.enlace_verificado",
    entity: "order",
    entityId: getOrder(enlace.pedido_id!)?.code ?? enlace.pedido_id,
  });
  redirect(`/seguimiento/${token}`);
}
