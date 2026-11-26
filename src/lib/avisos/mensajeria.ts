/**
 * SMS y WhatsApp: los números, la configuración de los proveedores y la forma
 * exacta de cada petición.
 *
 * Aquí no se envía nada: solo se arma lo que se enviaría, para poder probarlo
 * en el mismo proceso (`prueba-retencion.mjs`) contra lo que piden las API.
 * Quien envía es `correo.ts`, con la misma bandeja que los correos.
 *
 * Sin «server-only», por lo mismo; lo único que importa es la configuración
 * de WhatsApp, que es tan pura como esto (`../whatsapp/config.ts`).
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

import { configuracionWhatsapp } from "../whatsapp/config.ts";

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

  // WhatsApp sale de la configuración central: WHATSAPP_ENABLED, el token, el
  // número y la plantilla de los códigos (src/lib/whatsapp/config.ts).
  let whatsapp: ConfigMensajeria["whatsapp"] = null;
  const wa = configuracionWhatsapp(env);
  if (wa.proveedor === "meta" && wa.meta && wa.plantillas.codigo) {
    whatsapp = {
      proveedor: "meta",
      meta: {
        url: wa.meta.url,
        version: wa.meta.version,
        token: wa.meta.token,
        numero: wa.meta.numero,
        plantilla: wa.plantillas.codigo,
        idioma: wa.plantillas.idioma,
        boton: wa.plantillas.botonCodigo,
      },
    };
  } else if (wa.proveedor === "twilio" && twilio?.remitenteWhatsapp) {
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

/* ================================================== WhatsApp de los tickets ==
 *
 * Responder a un cliente por WhatsApp desde un ticket es otra cosa que mandarle
 * un código: es texto libre, y WhatsApp solo lo deja enviar dentro de las 24
 * horas siguientes al último mensaje del cliente (la «ventana de atención»).
 * Fuera de ella exige una plantilla aprobada, que aquí no se usa: el ejecutivo
 * escribe desde su propio WhatsApp con el enlace que abre la conversación.
 *
 * No hace falta la plantilla de los códigos para esto: basta el número y su
 * clave. Por eso tiene su propia configuración.
 */

export type ConfigWhatsappCasos =
  | { proveedor: "meta"; meta: Pick<ConfigMeta, "url" | "version" | "token" | "numero"> }
  | { proveedor: "twilio"; twilio: ConfigTwilio };

export function configuracionWhatsappCasos(env: Entorno = process.env): ConfigWhatsappCasos | null {
  const wa = configuracionWhatsapp(env);
  if (wa.proveedor === "meta" && wa.meta) {
    const { url, version, token, numero } = wa.meta;
    return { proveedor: "meta", meta: { url, version, token, numero } };
  }
  const twilio = twilioDe(env);
  if (wa.proveedor === "twilio" && twilio?.remitenteWhatsapp) return { proveedor: "twilio", twilio };
  return null;
}

/** Horas que WhatsApp deja escribir texto libre tras el último mensaje del cliente. */
export const VENTANA_WHATSAPP_HORAS = 24;

/**
 * Un texto libre a un cliente, dentro de la ventana de atención. La referencia
 * (`biz_opaque_callback_data`) vuelve en cada aviso de estado de Meta: con ella
 * se sabe qué mensaje es aunque la respuesta del envío se perdiera.
 */
export function peticionWhatsappTexto(
  cfg: ConfigWhatsappCasos,
  datos: { destino: string; texto: string; referencia?: string },
): Peticion {
  if (cfg.proveedor === "meta") {
    const m = cfg.meta;
    return {
      url: `${m.url}/${m.version}/${encodeURIComponent(m.numero)}/messages`,
      method: "POST",
      headers: { authorization: `Bearer ${m.token}`, "content-type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: datos.destino.replace(/^\+/, ""),
        type: "text",
        text: { preview_url: false, body: datos.texto },
        ...(datos.referencia ? { biz_opaque_callback_data: datos.referencia.slice(0, 512) } : {}),
      }),
    };
  }
  const t = cfg.twilio;
  const campos = new URLSearchParams();
  campos.set("To", `whatsapp:${datos.destino}`);
  campos.set("From", `whatsapp:${t.remitenteWhatsapp}`);
  campos.set("Body", datos.texto);
  return {
    url: `${t.url}/2010-04-01/Accounts/${encodeURIComponent(t.cuenta)}/Messages.json`,
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${t.cuenta}:${t.clave}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: campos.toString(),
  };
}

/** El número del mensaje que devuelve cada proveedor, para no registrarlo dos veces. */
export function idEnviado(proveedor: "meta" | "twilio", respuesta: unknown): string | null {
  const r = respuesta as { messages?: { id?: string }[]; sid?: string } | null;
  const id = proveedor === "meta" ? r?.messages?.[0]?.id : r?.sid;
  return typeof id === "string" && id ? id : null;
}

/**
 * El enlace que abre una conversación de WhatsApp con el texto ya escrito, en
 * el teléfono o el ordenador de quien lo pulsa. Es la salida cuando no hay
 * proveedor o la ventana se cerró.
 */
export function enlaceWhatsapp(e164: string, texto: string): string {
  return `https://wa.me/${e164.replace(/^\+/, "")}${texto ? `?text=${encodeURIComponent(texto)}` : ""}`;
}

/* ------------------------------------------------------------- entrantes -- */

export interface WhatsappEntrante {
  /** El número de quien escribe, en E.164. */
  telefono: string;
  /** El nombre de su perfil de WhatsApp, si lo da. */
  nombre: string | null;
  texto: string;
  /** El número del mensaje en el proveedor: uno repetido se ignora. */
  id: string;
}

const TIPO_SIN_TEXTO: Record<string, string> = {
  image: "[Imagen]",
  audio: "[Nota de voz]",
  voice: "[Nota de voz]",
  video: "[Vídeo]",
  document: "[Documento]",
  sticker: "[Sticker]",
  location: "[Ubicación]",
  contacts: "[Contacto]",
};

/**
 * Los mensajes de un aviso de Meta (webhook de WhatsApp Cloud). Un mismo aviso
 * puede traer varios, y también estados de entrega, que no son mensajes.
 * Lo que no es texto se anota por su tipo: el archivo se ve en WhatsApp.
 */
export function leerEntrantesMeta(datos: unknown): WhatsappEntrante[] {
  const salida: WhatsappEntrante[] = [];
  const entradas = (datos as { entry?: unknown[] })?.entry;
  if (!Array.isArray(entradas)) return salida;
  for (const entrada of entradas) {
    for (const cambio of ((entrada as { changes?: unknown[] }).changes ?? []) as { value?: Record<string, unknown> }[]) {
      const valor = cambio.value ?? {};
      const contactos = (valor.contacts ?? []) as { wa_id?: string; profile?: { name?: string } }[];
      for (const m of (valor.messages ?? []) as Record<string, unknown>[]) {
        const de = String(m.from ?? "");
        const id = String(m.id ?? "");
        if (!/^\d{8,15}$/.test(de) || !id) continue;
        const tipo = String(m.type ?? "");
        const texto =
          tipo === "text"
            ? String((m.text as { body?: string } | undefined)?.body ?? "")
            : tipo === "button"
              ? String((m.button as { text?: string } | undefined)?.text ?? "")
              : TIPO_SIN_TEXTO[tipo] ?? `[Mensaje de tipo ${tipo || "desconocido"}]`;
        const perfil = contactos.find((c) => c.wa_id === de)?.profile?.name ?? null;
        salida.push({ telefono: `+${de}`, nombre: perfil ? perfil.slice(0, 120) : null, texto: texto.slice(0, 4000), id });
      }
    }
  }
  return salida;
}

/** Un mensaje que Twilio reenvía como formulario. */
export function leerEntranteTwilio(campos: URLSearchParams): WhatsappEntrante | null {
  const de = (campos.get("From") ?? "").replace(/^whatsapp:/, "");
  const id = campos.get("MessageSid") ?? "";
  if (!/^\+\d{8,15}$/.test(de) || !id) return null;
  const adjuntos = Number(campos.get("NumMedia") ?? "0");
  const texto = (campos.get("Body") ?? "").trim() || (adjuntos > 0 ? "[Archivo adjunto]" : "");
  const nombre = campos.get("ProfileName");
  return { telefono: de, nombre: nombre ? nombre.slice(0, 120) : null, texto: texto.slice(0, 4000), id };
}
