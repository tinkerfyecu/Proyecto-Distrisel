/**
 * Cómo salen los avisos del estado del sistema: por correo (el mismo proveedor
 * de los avisos, con la forma de Resend) y por la API oficial de WhatsApp
 * Business —de Meta o a través de Twilio— con una plantilla aprobada.
 *
 * Si WhatsApp falla, el aviso se manda por correo a quien tenga uno
 * (`cola-alertas.ts`).
 *
 * WhatsApp no deja que una empresa escriba primero con texto libre: hace falta
 * una plantilla de categoría «utilidad» con tres variables ({{1}} el servicio,
 * {{2}} el estado, {{3}} el detalle). Es otra que la de los códigos, que es de
 * «autenticación» y solo admite un código. Sin ella, por WhatsApp no sale nada.
 *
 * Las claves vienen del entorno del servidor y nada de esto llega al navegador.
 * Puro (sin base ni «server-only»): lo usan la plataforma y el vigía.
 */
import type { Peticion } from "../avisos/mensajeria.ts";
import { direccionSegura } from "../integraciones/direccion-segura.ts";
import { configuracionWhatsapp, type ConfigWhatsapp } from "../whatsapp/config.ts";

type Entorno = Record<string, string | undefined>;

export interface ConfigCorreoAlertas {
  url: string;
  clave: string;
  remitente: string;
}

export type ConfigWhatsappAlertas =
  | { proveedor: "meta"; url: string; version: string; token: string; numero: string; plantilla: string; idioma: string }
  | { proveedor: "twilio"; url: string; cuenta: string; clave: string; remitente: string; plantilla: string };

export interface ConfigAlertas {
  correo: ConfigCorreoAlertas | null;
  whatsapp: ConfigWhatsappAlertas | null;
  /** La configuración central de WhatsApp: modo de prueba y esperas del cliente. */
  wa: ConfigWhatsapp;
  /** Por qué falta cada canal, para decirlo en la pantalla. */
  faltaCorreo: string | null;
  faltaWhatsapp: string | null;
}

export function configuracionAlertas(env: Entorno = process.env): ConfigAlertas {
  const correo =
    env.CORREO_API_URL && env.CORREO_API_CLAVE && env.CORREO_REMITENTE
      ? { url: env.CORREO_API_URL, clave: env.CORREO_API_CLAVE, remitente: env.CORREO_REMITENTE }
      : null;

  // WhatsApp sale de la configuración central (src/lib/whatsapp/config.ts): el
  // interruptor, el modo de prueba, el token, el número y la plantilla de avisos.
  const wa = configuracionWhatsapp(env);
  let whatsapp: ConfigWhatsappAlertas | null = null;
  let faltaWhatsapp: string | null = null;
  if (!wa.habilitado) {
    faltaWhatsapp = "WHATSAPP_ENABLED=true y la plantilla de avisos aprobada (WHATSAPP_TEMPLATE_ALERT)";
  } else if (wa.proveedor === "meta") {
    if (wa.meta && wa.plantillas.alerta) {
      whatsapp = {
        proveedor: "meta",
        url: wa.meta.url,
        version: wa.meta.version,
        token: wa.meta.token,
        numero: wa.meta.numero,
        plantilla: wa.plantillas.alerta,
        idioma: wa.plantillas.idiomaAlerta,
      };
    } else {
      faltaWhatsapp = wa.meta ? "WHATSAPP_TEMPLATE_ALERT (la plantilla de avisos aprobada)" : (wa.falta ?? "la configuración de Meta");
    }
  } else if (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_WHATSAPP_FROM && env.TWILIO_WHATSAPP_ALERTA_CONTENT_SID) {
    whatsapp = {
      proveedor: "twilio",
      url: (env.TWILIO_API_URL || "https://api.twilio.com").replace(/\/$/, ""),
      cuenta: env.TWILIO_ACCOUNT_SID,
      clave: env.TWILIO_AUTH_TOKEN,
      remitente: env.TWILIO_WHATSAPP_FROM,
      plantilla: env.TWILIO_WHATSAPP_ALERTA_CONTENT_SID,
    };
  } else {
    faltaWhatsapp = "TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM y TWILIO_WHATSAPP_ALERTA_CONTENT_SID";
  }

  return {
    correo,
    whatsapp,
    wa,
    faltaCorreo: correo ? null : "CORREO_API_URL, CORREO_API_CLAVE y CORREO_REMITENTE",
    faltaWhatsapp,
  };
}

/** Un correo con la forma de Resend: POST JSON con la clave como «Bearer». */
export function peticionCorreo(cfg: ConfigCorreoAlertas, datos: { para: string; asunto: string; texto: string }): Peticion {
  return {
    url: cfg.url,
    method: "POST",
    headers: { authorization: `Bearer ${cfg.clave}`, "content-type": "application/json" },
    body: JSON.stringify({ from: cfg.remitente, to: [datos.para], subject: datos.asunto, text: datos.texto }),
  };
}

/**
 * Las variables de una plantilla de WhatsApp no admiten saltos de línea,
 * tabuladores ni más de cuatro espacios seguidos, y tienen un largo máximo.
 */
export function variableWhatsapp(texto: string, max = 200): string {
  const limpio = texto.replace(/\s+/g, " ").trim();
  return limpio.length > max ? `${limpio.slice(0, max - 1)}…` : limpio || "—";
}

/** Un aviso por WhatsApp con la plantilla de alertas: servicio, estado y detalle. */
export function peticionWhatsappAlerta(
  cfg: ConfigWhatsappAlertas,
  datos: { destino: string; servicio: string; estado: string; detalle: string },
): Peticion {
  const variables = [datos.servicio, datos.estado, datos.detalle].map((v) => variableWhatsapp(v));
  if (cfg.proveedor === "meta") {
    return {
      url: `${cfg.url}/${cfg.version}/${encodeURIComponent(cfg.numero)}/messages`,
      method: "POST",
      headers: { authorization: `Bearer ${cfg.token}`, "content-type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: datos.destino.replace(/^\+/, ""),
        type: "template",
        template: {
          name: cfg.plantilla,
          language: { code: cfg.idioma },
          components: [{ type: "body", parameters: variables.map((text) => ({ type: "text", text })) }],
        },
      }),
    };
  }
  const campos = new URLSearchParams();
  campos.set("To", `whatsapp:${datos.destino}`);
  campos.set("From", `whatsapp:${cfg.remitente}`);
  campos.set("ContentSid", cfg.plantilla);
  campos.set("ContentVariables", JSON.stringify({ 1: variables[0], 2: variables[1], 3: variables[2] }));
  return {
    url: `${cfg.url}/2010-04-01/Accounts/${encodeURIComponent(cfg.cuenta)}/Messages.json`,
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${cfg.cuenta}:${cfg.clave}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: campos.toString(),
  };
}

/** Manda una petición ya armada. Solo por https (o a localhost, para las pruebas). */
export async function enviarPeticion(p: Peticion, nombre: string): Promise<void> {
  if (!direccionSegura(p.url)) throw new Error(`La dirección de ${nombre} tiene que ser https`);
  const r = await fetch(p.url, { method: p.method, headers: p.headers, body: p.body, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${nombre} respondió ${r.status}`);
}
