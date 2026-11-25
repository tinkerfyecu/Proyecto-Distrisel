/**
 * SMS y WhatsApp: los números, la configuración de los proveedores y la forma
 * exacta de cada petición.
 *
 * Aquí no se envía nada: solo se arma lo que se enviaría, para poder probarlo
 * en el mismo proceso (`prueba-retencion.mjs`) contra lo que piden las API.
 * Quien envía es `correo.ts`, con la misma bandeja que los correos.
 *
 * Sin «server-only» y sin importar nada del proyecto, por lo mismo.
 *
 * Proveedores:
 *   SMS        Twilio (Programmable Messaging).
 *   WhatsApp   Twilio, o la API de WhatsApp Cloud de Meta directamente.
 *
 * Las dos API exigen, para un mensaje que empieza la empresa, una plantilla
 * aprobada. En Twilio se da con TWILIO_WHATSAPP_CONTENT_SID; en Meta, con
 * META_WHATSAPP_PLANTILLA (una plantilla de categoría «autenticación»). Sin
 * plantilla, Twilio manda el texto tal cual, que solo llega dentro de las 24
 * horas siguientes a un mensaje del cliente o en su entorno de pruebas.
 */

export type CanalCodigo = "sms" | "whatsapp";

/* =============================================================== números == */

/**
 * Un número móvil en formato internacional (E.164), o null si no lo es.
 *
 * Acepta como lo escribe la gente en Ecuador —«099 555 1234», «0995551234»,
 * «593 99 555 1234», «+593 99-555-1234»— y números de otros países si llevan
 * el «+». Un fijo ecuatoriano («(04) 244 0380») no recibe SMS ni WhatsApp: se
 * rechaza en vez de mandarle un código que nunca llegará.
 */
export function normalizarMovil(texto: string | null | undefined): string | null {
  if (!texto) return null;
  const crudo = texto.trim();
  const internacional = crudo.startsWith("+") || crudo.startsWith("00");
  let cifras = crudo.replace(/\D/g, "");
  if (crudo.startsWith("00")) cifras = cifras.slice(2);

  // Ecuador: 09XXXXXXXX dentro del país, 5939XXXXXXXX fuera.
  if (!internacional && /^09\d{8}$/.test(cifras)) return `+593${cifras.slice(1)}`;
  if (/^5939\d{8}$/.test(cifras)) return `+${cifras}`;
  if (/^593/.test(cifras)) return null; // un fijo o un número mal escrito de Ecuador
  if (internacional && /^[1-9]\d{7,14}$/.test(cifras)) return `+${cifras}`;
  return null;
}

/** El número como se enseña: solo los dos últimos dígitos. */
export function enmascararTelefono(e164: string | null | undefined): string {
  if (!e164) return "";
  return `•••• ${e164.slice(-2)}`;
}

/* ========================================================= configuración == */

export interface ConfigTwilio {
  url: string;
  cuenta: string;
  clave: string;
  /** Número remitente de los SMS, o en su lugar un servicio de mensajería. */
  remitenteSms: string | null;
  servicio: string | null;
  remitenteWhatsapp: string | null;
  plantillaWhatsapp: string | null;
}

export interface ConfigMeta {
  url: string;
  version: string;
  token: string;
  numero: string;
  plantilla: string;
  idioma: string;
  boton: boolean;
}

export interface ConfigMensajeria {
  sms: { proveedor: "twilio"; twilio: ConfigTwilio } | null;
  whatsapp: { proveedor: "twilio"; twilio: ConfigTwilio } | { proveedor: "meta"; meta: ConfigMeta } | null;
}

type Entorno = Record<string, string | undefined>;

function twilioDe(env: Entorno): ConfigTwilio | null {
  if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN) return null;
  return {
    url: (env.TWILIO_API_URL || "https://api.twilio.com").replace(/\/$/, ""),
    cuenta: env.TWILIO_ACCOUNT_SID,
    clave: env.TWILIO_AUTH_TOKEN,
    remitenteSms: env.TWILIO_SMS_FROM || null,
    servicio: env.TWILIO_MESSAGING_SERVICE_SID || null,
    remitenteWhatsapp: env.TWILIO_WHATSAPP_FROM || null,
    plantillaWhatsapp: env.TWILIO_WHATSAPP_CONTENT_SID || null,
  };
}

/** Qué canales están configurados, y con qué. Lee el entorno en cada llamada. */
export function configuracionMensajeria(env: Entorno = process.env): ConfigMensajeria {
  const twilio = twilioDe(env);
  const sms = twilio && (twilio.remitenteSms || twilio.servicio) ? { proveedor: "twilio" as const, twilio } : null;

  let whatsapp: ConfigMensajeria["whatsapp"] = null;
  const elegido = (env.WHATSAPP_PROVEEDOR || "").toLowerCase();
  if (elegido === "meta") {
    if (env.META_WHATSAPP_TOKEN && env.META_WHATSAPP_PHONE_NUMBER_ID && env.META_WHATSAPP_PLANTILLA) {
      whatsapp = {
        proveedor: "meta",
        meta: {
          url: (env.META_API_URL || "https://graph.facebook.com").replace(/\/$/, ""),
          version: env.META_WHATSAPP_VERSION || "v21.0",
          token: env.META_WHATSAPP_TOKEN,
          numero: env.META_WHATSAPP_PHONE_NUMBER_ID,
          plantilla: env.META_WHATSAPP_PLANTILLA,
          idioma: env.META_WHATSAPP_IDIOMA || "es",
          boton: env.META_WHATSAPP_BOTON !== "0",
        },
      };
    }
  } else if (elegido === "twilio" && twilio?.remitenteWhatsapp) {
    whatsapp = { proveedor: "twilio", twilio };
  }
  return { sms, whatsapp };
}

export function canalesConfigurados(env: Entorno = process.env): CanalCodigo[] {
  const c = configuracionMensajeria(env);
  return [...(c.whatsapp ? (["whatsapp"] as const) : []), ...(c.sms ? (["sms"] as const) : [])];
}

/* ============================================================ peticiones == */

export interface Peticion {
  url: string;
  method: "POST";
  headers: Record<string, string>;
  body: string;
}

/**
 * Un mensaje por la API de Twilio: el mismo recurso para SMS y para WhatsApp
 * (con el prefijo «whatsapp:» en los dos números). Formulario, no JSON, y
 * autenticación básica con la cuenta y su clave.
 */
export function peticionTwilio(
  cfg: ConfigTwilio,
  datos: { canal: CanalCodigo; destino: string; texto: string; codigo: string },
): Peticion {
  const campos = new URLSearchParams();
  if (datos.canal === "whatsapp") {
    campos.set("To", `whatsapp:${datos.destino}`);
    campos.set("From", `whatsapp:${cfg.remitenteWhatsapp}`);
    if (cfg.plantillaWhatsapp) {
      // La plantilla aprobada lleva el código como variable {{1}}.
      campos.set("ContentSid", cfg.plantillaWhatsapp);
      campos.set("ContentVariables", JSON.stringify({ 1: datos.codigo }));
    } else {
      campos.set("Body", datos.texto);
    }
  } else {
    campos.set("To", datos.destino);
    if (cfg.servicio) campos.set("MessagingServiceSid", cfg.servicio);
    else campos.set("From", cfg.remitenteSms!);
    campos.set("Body", datos.texto);
  }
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

/**
 * Un código por la API de WhatsApp Cloud de Meta, con una plantilla de
 * autenticación: el código va en el cuerpo y, si la plantilla tiene el botón de
 * «copiar código», también en el botón. El número va sin «+».
 */
export function peticionMeta(cfg: ConfigMeta, datos: { destino: string; codigo: string }): Peticion {
  const componentes: unknown[] = [
    { type: "body", parameters: [{ type: "text", text: datos.codigo }] },
  ];
  if (cfg.boton) {
    componentes.push({
      type: "button",
      sub_type: "url",
      index: "0",
      parameters: [{ type: "text", text: datos.codigo }],
    });
  }
  return {
    url: `${cfg.url}/${cfg.version}/${encodeURIComponent(cfg.numero)}/messages`,
    method: "POST",
    headers: { authorization: `Bearer ${cfg.token}`, "content-type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: datos.destino.replace(/^\+/, ""),
      type: "template",
      template: { name: cfg.plantilla, language: { code: cfg.idioma }, components: componentes },
    }),
  };
}

/** El texto de un código. Sin enlaces, sin precios, sin decir de qué cotización o pedido. */
export function textoCodigo(codigo: string, para: "cotizacion" | "seguimiento", minutos: number): string {
  const que = para === "cotizacion" ? "ver su cotización" : "ver el seguimiento del despacho";
  return `Distrisel: su código para ${que} es ${codigo}. Vence en ${minutos} minutos. No lo comparta con nadie.`;
}
