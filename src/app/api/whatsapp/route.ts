import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { audit } from "@/lib/db";
import { recibirWhatsapp } from "@/lib/tickets";
import { leerEntranteTwilio, leerEntrantesMeta, type WhatsappEntrante } from "@/lib/avisos/mensajeria";
import { firmaMetaValida, firmaTwilioValida } from "@/lib/mesa/firmas-whatsapp";
import { anotar } from "@/lib/estado/anotar";
import { configuracionWhatsapp } from "@/lib/whatsapp/config";
import { leerEstadosMeta, type AvisoEstado } from "@/lib/whatsapp/estados";
import { registrarEstado } from "@/lib/whatsapp/entrega";
import { SITE_URL } from "@/lib/site-url";

/**
 * El webhook de WhatsApp: por aquí llegan los mensajes de los clientes y los
 * estados de entrega de lo que manda el equipo.
 *
 * Sin sesión: llama el proveedor. Lo que demuestra que es él es la firma, sobre
 * los bytes del cuerpo tal como llegaron (src/lib/mesa/firmas-whatsapp.ts); sin
 * WhatsApp activado (WHATSAPP_ENABLED) o sin el secreto que la comprueba
 * (META_APP_SECRET), la ruta no existe. Cada mensaje entra en el ticket vivo de
 * ese número o abre uno; uno que ya estaba —el proveedor reintenta— no se
 * registra otra vez (índice único sobre su identificador). Un estado solo hace
 * avanzar el del mensaje, así que repetirlo o recibirlo desordenado no cambia nada.
 *
 * Se contesta enseguida y con 200 aunque algo no sirva: Meta deja de mandar
 * avisos a una dirección que falla a menudo. Lo que no está firmado no cuenta
 * para el estado del sistema: si contara, cualquiera podría provocar avisos.
 *
 *   META_APP_SECRET           el secreto de la aplicación (antes META_WHATSAPP_APP_SECRET)
 *   WHATSAPP_VERIFY_TOKEN     la palabra que Meta repite al dar de alta la dirección
 *   TWILIO_AUTH_TOKEN         con WHATSAPP_PROVEEDOR=twilio, para su firma
 *   TWILIO_WEBHOOK_URL        la dirección exacta configurada en Twilio, si no es
 *                             <dirección del sitio>/api/whatsapp
 */
export const dynamic = "force-dynamic";

const TOPE_BYTES = 1_000_000;

const igual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** El alta de la dirección en Meta: repite el desafío si la palabra coincide. */
export async function GET(request: Request) {
  const cfg = configuracionWhatsapp();
  const palabra = cfg.palabraVerificacion;
  if (!cfg.habilitado || cfg.proveedor !== "meta" || !palabra) return NextResponse.json({ error: "No encontrado." }, { status: 404 });
  const p = new URL(request.url).searchParams;
  if (p.get("hub.mode") === "subscribe" && igual(p.get("hub.verify_token") ?? "", palabra)) {
    return new Response((p.get("hub.challenge") ?? "").slice(0, 200), { status: 200, headers: { "content-type": "text/plain" } });
  }
  return NextResponse.json({ error: "No autorizado." }, { status: 403 });
}

export async function POST(request: Request) {
  const cfg = configuracionWhatsapp();
  const secreto = !cfg.habilitado
    ? null
    : cfg.proveedor === "meta"
      ? cfg.secretoApp
      : cfg.proveedor === "twilio"
        ? process.env.TWILIO_AUTH_TOKEN?.trim() || null
        : null;
  if (!secreto) return NextResponse.json({ error: "No encontrado." }, { status: 404 });

  const largo = Number(request.headers.get("content-length") ?? "0");
  if (largo > TOPE_BYTES) return NextResponse.json({ error: "Demasiado grande." }, { status: 413 });
  // La firma es de los bytes que mandó el proveedor, no de lo que quede tras decodificarlos.
  const crudo = Buffer.from(await request.arrayBuffer());
  if (crudo.length > TOPE_BYTES) return NextResponse.json({ error: "Demasiado grande." }, { status: 413 });
  const cuerpo = crudo.toString("utf8");

  let mensajes: WhatsappEntrante[] = [];
  let estados: AvisoEstado[] = [];
  if (cfg.proveedor === "meta") {
    if (!firmaMetaValida(crudo, request.headers.get("x-hub-signature-256"), secreto)) {
      return NextResponse.json({ error: "Firma inválida." }, { status: 401 });
    }
    try {
      const datos = JSON.parse(cuerpo);
      mensajes = leerEntrantesMeta(datos);
      estados = leerEstadosMeta(datos);
    } catch {
      return NextResponse.json({ error: "El cuerpo no es JSON." }, { status: 400 });
    }
  } else {
    const campos = new URLSearchParams(cuerpo);
    const direccion = process.env.TWILIO_WEBHOOK_URL?.trim() || `${SITE_URL}/api/whatsapp`;
    if (!firmaTwilioValida(direccion, campos, request.headers.get("x-twilio-signature"), secreto)) {
      return NextResponse.json({ error: "Firma inválida." }, { status: 401 });
    }
    const uno = leerEntranteTwilio(campos);
    mensajes = uno ? [uno] : [];
  }
  anotar("whatsapp_entrada", true);

  let registrados = 0;
  for (const m of mensajes) {
    if (recibirWhatsapp(m)) registrados++;
  }
  let actualizados = 0;
  for (const e of estados) {
    if (registrarEstado(e)) actualizados++;
  }
  if (registrados) {
    audit({
      actorName: cfg.proveedor === "meta" ? "WhatsApp (Meta)" : "WhatsApp (Twilio)",
      action: "whatsapp.recibido",
      entity: "ticket",
      detail: `${registrados} mensaje${registrados === 1 ? "" : "s"}`,
    });
  }
  // Twilio espera TwiML; una respuesta vacía no le contesta nada al cliente.
  if (cfg.proveedor === "twilio") {
    return new Response("<Response></Response>", { status: 200, headers: { "content-type": "text/xml" } });
  }
  return NextResponse.json({ recibidos: registrados, estados: actualizados });
}
