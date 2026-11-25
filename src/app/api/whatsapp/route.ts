import { NextResponse } from "next/server";
import { audit } from "@/lib/db";
import { recibirWhatsapp } from "@/lib/tickets";
import { leerEntranteTwilio, leerEntrantesMeta, type WhatsappEntrante } from "@/lib/avisos/mensajeria";
import { firmaMetaValida, firmaTwilioValida } from "@/lib/mesa/firmas-whatsapp";
import { SITE_URL } from "@/lib/site-url";

/**
 * Por donde llegan los WhatsApp de los clientes.
 *
 * Sin sesión: llama el proveedor. Lo que demuestra que es él es la firma
 * (src/lib/mesa/firmas-whatsapp.ts); sin el secreto que la comprueba, la ruta
 * no existe. Cada mensaje entra en el ticket vivo de ese número o abre uno, y un
 * mensaje que ya estaba —el proveedor reintenta— no se registra otra vez.
 *
 * Se contesta enseguida y con 200 aunque algún mensaje no sirva: Meta deja de
 * mandar avisos a una dirección que falla a menudo.
 *
 *   WHATSAPP_PROVEEDOR           meta | twilio
 *   META_WHATSAPP_APP_SECRET     para comprobar la firma de Meta
 *   META_WHATSAPP_VERIFY_TOKEN   la palabra que Meta repite al dar de alta la dirección
 *   TWILIO_AUTH_TOKEN            para comprobar la firma de Twilio
 *   TWILIO_WEBHOOK_URL           la dirección exacta configurada en Twilio, si no es
 *                                <dirección del sitio>/api/whatsapp
 */
export const dynamic = "force-dynamic";

const TOPE_BYTES = 1_000_000;

const proveedor = () => (process.env.WHATSAPP_PROVEEDOR || "").toLowerCase();

/** El alta de la dirección en Meta: repite el desafío si la palabra coincide. */
export async function GET(request: Request) {
  const palabra = process.env.META_WHATSAPP_VERIFY_TOKEN?.trim();
  if (proveedor() !== "meta" || !palabra) return NextResponse.json({ error: "No encontrado." }, { status: 404 });
  const p = new URL(request.url).searchParams;
  if (p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === palabra) {
    return new Response(p.get("hub.challenge") ?? "", { status: 200, headers: { "content-type": "text/plain" } });
  }
  return NextResponse.json({ error: "No autorizado." }, { status: 403 });
}

export async function POST(request: Request) {
  const cual = proveedor();
  const secreto =
    cual === "meta" ? process.env.META_WHATSAPP_APP_SECRET?.trim() : cual === "twilio" ? process.env.TWILIO_AUTH_TOKEN?.trim() : "";
  if (!secreto) return NextResponse.json({ error: "No encontrado." }, { status: 404 });

  const cuerpo = await request.text();
  if (cuerpo.length > TOPE_BYTES) return NextResponse.json({ error: "Demasiado grande." }, { status: 413 });

  let mensajes: WhatsappEntrante[];
  if (cual === "meta") {
    if (!firmaMetaValida(cuerpo, request.headers.get("x-hub-signature-256"), secreto)) {
      return NextResponse.json({ error: "Firma inválida." }, { status: 401 });
    }
    try {
      mensajes = leerEntrantesMeta(JSON.parse(cuerpo));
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

  let registrados = 0;
  for (const m of mensajes) {
    if (recibirWhatsapp(m)) registrados++;
  }
  if (registrados) {
    audit({
      actorName: cual === "meta" ? "WhatsApp (Meta)" : "WhatsApp (Twilio)",
      action: "whatsapp.recibido",
      entity: "ticket",
      detail: `${registrados} mensaje${registrados === 1 ? "" : "s"}`,
    });
  }
  // Twilio espera TwiML; una respuesta vacía no le contesta nada al cliente.
  if (cual === "twilio") {
    return new Response("<Response></Response>", { status: 200, headers: { "content-type": "text/xml" } });
  }
  return NextResponse.json({ recibidos: registrados });
}
