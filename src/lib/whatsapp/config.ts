/**
 * La configuración de WhatsApp, en un solo sitio.
 *
 * Todo lo que habla con WhatsApp —la mesa de ayuda, los códigos de los enlaces,
 * los avisos de caídas, el aviso de entrada y el estado del sistema— lee de
 * aquí. Puro (sin base ni «server-only») y sin importar nada del proyecto: lo
 * usan también el vigía y los recorridos, en el mismo proceso.
 *
 *   WHATSAPP_ENABLED              el interruptor: sin «true», WhatsApp no existe
 *   WHATSAPP_MODE                 test (por omisión) | production
 *   WHATSAPP_TEST_RECIPIENTS      en modo de prueba, los únicos números a los que se escribe
 *   WHATSAPP_ACCESS_TOKEN         token de un usuario del sistema (o el temporal de pruebas)
 *   WHATSAPP_PHONE_NUMBER_ID      el identificador del número (no el número)
 *   WHATSAPP_BUSINESS_ACCOUNT_ID  la cuenta de WhatsApp Business, para ver las plantillas
 *   WHATSAPP_VERIFY_TOKEN         la palabra que Meta repite al dar de alta el webhook
 *   META_APP_SECRET               el secreto de la aplicación: firma de cada aviso de entrada
 *   WHATSAPP_GRAPH_VERSION        versión de la Graph API (v27.0)
 *   WHATSAPP_TEMPLATE_CODE        plantilla de autenticación de los códigos
 *   WHATSAPP_TEMPLATE_ALERT       plantilla de utilidad de los avisos de caídas
 *   WHATSAPP_TEMPLATE_LANGUAGE    idioma de las plantillas (es)
 *   WHATSAPP_TIMEOUT_MS           cuánto se espera a Meta (15000)
 *
 * Los nombres de antes (WHATSAPP_PROVEEDOR=meta y META_WHATSAPP_*) siguen
 * valiendo cuando falta el nuevo, para no romper una instalación ya hecha; y
 * WHATSAPP_PROVEEDOR=twilio sigue eligiendo Twilio.
 *
 * Por qué dos llaves para escribir a los clientes: el interruptor dice que está
 * configurado; el modo, que alguien confirmó que se cumplen las políticas de
 * WhatsApp para un distribuidor de combustible (ver la documentación privada).
 * Hasta entonces, modo de prueba: solo a los números de prueba de Meta.
 */

type Entorno = Record<string, string | undefined>;

export type ModoWhatsapp = "prueba" | "produccion";

export interface ConfigMetaCloud {
  url: string;
  version: string;
  token: string;
  numero: string;
  cuenta: string | null;
}

export interface ConfigWhatsapp {
  /** El interruptor: apagado, ni se envía ni se recibe nada por WhatsApp. */
  habilitado: boolean;
  proveedor: "meta" | "twilio" | null;
  modo: ModoWhatsapp;
  /** Números E.164 a los que se puede escribir en modo de prueba. */
  pruebas: string[];
  /** Meta, si tiene lo mínimo para enviar (token y número). */
  meta: ConfigMetaCloud | null;
  /** Para los avisos de entrada de Meta. */
  secretoApp: string | null;
  palabraVerificacion: string | null;
  plantillas: {
    codigo: string | null;
    alerta: string | null;
    idioma: string;
    idiomaAlerta: string;
    botonCodigo: boolean;
  };
  timeoutMs: number;
  /** Por qué está apagado o qué le falta, para decirlo en pantalla. Null si está listo. */
  falta: string | null;
}

const VERSION_POR_OMISION = "v27.0";

const primero = (...valores: (string | undefined)[]) => {
  for (const v of valores) if (v && v.trim()) return v.trim();
  return null;
};

/** «+593 99 123 4567, +1 555…» → E.164. Lo que no tenga forma de número se descarta. */
function numerosDePrueba(texto: string | undefined): string[] {
  if (!texto) return [];
  return texto
    // Separados por comas (o punto y coma, o líneas): un número puede llevar espacios.
    .split(/[,;\n]+/)
    .map((n) => n.replace(/[\s().-]/g, ""))
    .map((n) => (n.startsWith("+") ? n : `+${n}`))
    .filter((n) => /^\+[1-9]\d{7,14}$/.test(n));
}

export function configuracionWhatsapp(env: Entorno = process.env): ConfigWhatsapp {
  const interruptor = (env.WHATSAPP_ENABLED ?? "").trim().toLowerCase();
  const elegido = (env.WHATSAPP_PROVEEDOR ?? "").trim().toLowerCase();
  // Con WHATSAPP_ENABLED decide él; sin él, una instalación de antes con
  // WHATSAPP_PROVEEDOR sigue como estaba.
  const habilitado = interruptor
    ? interruptor === "true" || interruptor === "1"
    : elegido === "meta" || elegido === "twilio";
  const proveedor: ConfigWhatsapp["proveedor"] = !habilitado
    ? null
    : elegido === "twilio"
      ? "twilio"
      : "meta";

  const token = primero(env.WHATSAPP_ACCESS_TOKEN, env.META_WHATSAPP_TOKEN);
  const numero = primero(env.WHATSAPP_PHONE_NUMBER_ID, env.META_WHATSAPP_PHONE_NUMBER_ID);
  const version = primero(env.WHATSAPP_GRAPH_VERSION, env.META_WHATSAPP_VERSION) ?? VERSION_POR_OMISION;
  const meta =
    proveedor === "meta" && token && numero && /^\d{1,25}$/.test(numero)
      ? {
          url: (primero(env.META_API_URL) ?? "https://graph.facebook.com").replace(/\/$/, ""),
          version: /^v\d{1,3}\.\d{1,2}$/.test(version) ? version : VERSION_POR_OMISION,
          token,
          numero,
          cuenta: primero(env.WHATSAPP_BUSINESS_ACCOUNT_ID),
        }
      : null;

  const idioma = primero(env.WHATSAPP_TEMPLATE_LANGUAGE, env.META_WHATSAPP_IDIOMA) ?? "es";
  const timeout = Number(env.WHATSAPP_TIMEOUT_MS);

  let falta: string | null = null;
  if (!habilitado) falta = "WHATSAPP_ENABLED no está en «true»";
  else if (proveedor === "meta" && !meta) falta = "WHATSAPP_ACCESS_TOKEN y WHATSAPP_PHONE_NUMBER_ID";

  return {
    habilitado,
    proveedor,
    modo: (env.WHATSAPP_MODE ?? "").trim().toLowerCase() === "production" ? "produccion" : "prueba",
    pruebas: numerosDePrueba(env.WHATSAPP_TEST_RECIPIENTS),
    meta,
    secretoApp: primero(env.META_APP_SECRET, env.META_WHATSAPP_APP_SECRET),
    palabraVerificacion: primero(env.WHATSAPP_VERIFY_TOKEN, env.META_WHATSAPP_VERIFY_TOKEN),
    plantillas: {
      codigo: primero(env.WHATSAPP_TEMPLATE_CODE, env.META_WHATSAPP_PLANTILLA),
      alerta: primero(env.WHATSAPP_TEMPLATE_ALERT, env.META_WHATSAPP_PLANTILLA_ALERTA),
      idioma,
      idiomaAlerta: primero(env.META_WHATSAPP_IDIOMA_ALERTA) ?? idioma,
      botonCodigo: env.META_WHATSAPP_BOTON !== "0",
    },
    timeoutMs: Number.isFinite(timeout) && timeout >= 1000 && timeout <= 30000 ? timeout : 15000,
    falta,
  };
}

/**
 * Si se le puede escribir a ese número ahora. En modo de prueba, solo a los de
 * la lista: con el número de prueba de Meta no llegaría a nadie más, y en
 * producción sin confirmar no debe llegar.
 */
export function destinoPermitido(cfg: ConfigWhatsapp, e164: string): { ok: true } | { ok: false; motivo: string } {
  if (!cfg.habilitado) return { ok: false, motivo: "WhatsApp está desactivado" };
  if (cfg.modo === "prueba" && !cfg.pruebas.includes(e164)) {
    return { ok: false, motivo: "modo de prueba: solo se escribe a los números de WHATSAPP_TEST_RECIPIENTS" };
  }
  return { ok: true };
}

/* ============================================================ políticas == */

/**
 * WhatsApp no deja vender ni promocionar por su plataforma bienes peligrosos, y
 * el combustible lo es (Política de WhatsApp Business y Política de Comercio de
 * Meta). Por WhatsApp se atiende y se avisa; los precios van en la cotización,
 * con su enlace privado, o por correo. Esto frena un texto libre con un importe.
 */
export function pareceUnPrecio(texto: string): boolean {
  return /(?:US?\$|\$|USD)\s?\d|\d[\d.,]*\s?(?:USD|US\$|d[óo]lares)\b|\bpor\s+gal[óo]n\b/i.test(texto);
}

/** «BAJA», «STOP»…: la persona pide que no le escriban más por WhatsApp. */
export function pideBaja(texto: string): boolean {
  return /^\s*(?:baja|stop|parar|cancelar|darme de baja|no (?:quiero|deseo) (?:recibir )?(?:mensajes|whatsapp))\s*[.!]*\s*$/i.test(texto);
}

/** «ALTA», «START»: vuelve a aceptar mensajes. */
export function pideAlta(texto: string): boolean {
  return /^\s*(?:alta|start|reanudar|volver a recibir)\s*[.!]*\s*$/i.test(texto);
}
