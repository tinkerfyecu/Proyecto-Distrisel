"use server";

import { headers } from "next/headers";
import { getCotizacion } from "@/lib/data";
import { db } from "@/lib/db";
import { SITE_URL } from "@/lib/site-url";
import { enlacePorToken, enlaceRenovable } from "@/lib/enlaces";
import { enviarCodigo } from "@/lib/codigos";
import { cuotaPorRed, direccionCliente } from "@/lib/intentos";
import { despacharCorreos } from "@/lib/avisos/correo";
import { enviarEnlaceAutomatico } from "@/lib/cotizaciones/operaciones";

/**
 * Las dos acciones públicas de los códigos automáticos. No tienen sesión que
 * comprobar porque son el paso anterior a tenerla; las protege el propio token
 * del enlace (sin él no hacen nada), los límites por enlace y por red, y que
 * solo mandan mensajes a donde ya estaba previsto: el móvil del enlace y el
 * correo con el que se pidió la cotización. `prueba-segmentos.mjs` las tiene en
 * su lista de públicas.
 */

export interface CodigoState {
  ok?: boolean;
  mensaje?: string;
  error?: string;
}

/** Pedir el código de un enlace. Se manda al móvil del enlace, nunca a otro. */
export async function solicitarCodigoAction(_prev: CodigoState, formData: FormData): Promise<CodigoState> {
  const tipo = formData.get("tipo") === "seguimiento" ? "seguimiento" : "cotizacion";
  const canal = formData.get("canal") === "whatsapp" ? "whatsapp" : "sms";
  const enlace = enlacePorToken(tipo, String(formData.get("token") ?? ""));
  if (!enlace) return { error: "Este enlace no está disponible." };
  const r = await enviarCodigo(enlace, canal, await direccionCliente());
  if (!r.ok) return { error: r.error };
  return {
    ok: true,
    mensaje: `Le enviamos un código por ${r.canal === "whatsapp" ? "WhatsApp" : "SMS"} al ${r.destino}. Vence en ${r.minutos} minutos.`,
  };
}

async function origenPublico(): Promise<string> {
  if (process.env.NEXT_PUBLIC_SITE_URL || process.env.RENDER_EXTERNAL_URL) return SITE_URL;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = (h.get("x-forwarded-proto") ?? "http").split(",")[0].trim();
  return host ? `${proto}://${host}` : SITE_URL;
}

const RESPUESTA_RENOVAR =
  "Si el enlace corresponde a una cotización vigente, le enviamos uno nuevo al correo con el que la pidió.";

/**
 * Un enlace de cotización vencido se renueva solo: se manda uno nuevo al correo
 * con el que se pidió la cotización —no a quien lo pide—, con los códigos al
 * mismo móvil. La respuesta es siempre la misma, exista el enlace o no, para no
 * confirmar a nadie qué tokens existieron. Un token viejo renueva una vez: el
 * nuevo deja de ser «el último» para él.
 */
export async function renovarEnlaceAction(_prev: CodigoState, formData: FormData): Promise<CodigoState> {
  const cuota = cuotaPorRed("renovar-enlace", await direccionCliente(), 5);
  if (cuota) return { error: cuota };
  const viejo = enlaceRenovable(String(formData.get("token") ?? ""));
  if (viejo?.modo === "automatico" && viejo.cotizacion_id) {
    const c = getCotizacion(viejo.cotizacion_id);
    const origen = await origenPublico();
    if (c && !c.user_id) {
      db.transaction(() => enviarEnlaceAutomatico(c, origen, null))();
      despacharCorreos();
    }
  }
  return { ok: true, mensaje: RESPUESTA_RENOVAR };
}
