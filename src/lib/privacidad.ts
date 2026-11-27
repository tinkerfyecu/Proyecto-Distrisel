/**
 * Lo que la plataforma promete sobre los datos personales, en un solo sitio.
 *
 * La política publicada lee de aquí los plazos y la versión, y el código que
 * borra datos caducados y registra consentimientos también. Así lo que dice la
 * página y lo que hace la plataforma no pueden separarse: cambiar un plazo es
 * cambiar una línea, y la política se actualiza sola.
 *
 * Ley Orgánica de Protección de Datos Personales del Ecuador (LOPDP), Registro
 * Oficial Suplemento 459, 26 de mayo de 2021.
 */

/**
 * La versión de la política. Cada consentimiento guarda la que estaba vigente,
 * para poder demostrar a qué texto dijo que sí cada persona (art. 8: informado
 * y específico). Cámbiela cada vez que cambie el texto de la política: la fecha
 * del cambio y, si es el segundo del mismo día, «.2» detrás. La del 26-11-2026
 * cambió dos veces: WhatsApp, y el proveedor de la IA del asistente.
 */
export const VERSION_POLITICA = "2026-11-26.2";

/** El día desde el que vale, para decirlo en la página. */
export const FECHA_POLITICA = VERSION_POLITICA.slice(0, 10);

/**
 * Días para atender una solicitud de acceso, rectificación, eliminación u
 * oposición (arts. 13 a 16). La ley dice «plazo», no «término»: son días
 * corridos, no hábiles.
 */
export const DIAS_RESPUESTA = 15;

/** Cuánto se guarda cada cosa que no hace falta para siempre (art. 10, i). */
export const CONSERVACION = {
  /** Páginas vistas del sitio: un año y un mes, para comparar con el año anterior. */
  visitasMeses: 13,
  /** Conversaciones del asistente que no acabaron en un ticket. */
  conversacionesMeses: 12,
  /** Mensajes del formulario de contacto ya atendidos. */
  contactoMeses: 24,
  /**
   * Cotizaciones que no acabaron en venta: se borran siete días naturales
   * después de vencer, salvo que Distrisel deba una respuesta o haya una
   * retención documentada (src/lib/cotizaciones/reglas.ts). Las que acabaron en
   * pedido se conservan con él.
   */
  cotizacionSinVentaDias: 7,
} as const;

/**
 * Las conversaciones de WhatsApp sin cuenta, una vez resueltas, y los números
 * que ya no tienen ninguna: un año por omisión, ajustable en el servidor con
 * WHATSAPP_RETENTION_DAYS (de 30 a 3650). Lo de un cliente con cuenta se guarda
 * con su cuenta, como sus demás tickets. Quien pidió la baja se recuerda —solo
 * el número y la fecha—: olvidarlo sería volver a escribirle.
 */
export function diasConservacionWhatsapp(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.WHATSAPP_RETENTION_DAYS);
  return Number.isInteger(n) && n >= 30 && n <= 3650 ? n : 365;
}

export type TipoDerecho =
  | "acceso"
  | "rectificacion"
  | "eliminacion"
  | "oposicion"
  | "portabilidad"
  | "suspension";

export const DERECHOS: Record<TipoDerecho, { nombre: string; articulo: number; texto: string }> = {
  acceso: {
    nombre: "Acceso",
    articulo: 13,
    texto: "Saber qué datos suyos tenemos y para qué. Puede descargarlos usted mismo en «Mis datos».",
  },
  rectificacion: {
    nombre: "Rectificación y actualización",
    articulo: 14,
    texto: "Corregir datos inexactos o incompletos. La mayoría los edita usted en «Mi perfil»; el correo y el RUC, pídalo aquí.",
  },
  eliminacion: {
    nombre: "Eliminación",
    articulo: 15,
    texto: "Que borremos sus datos. Las solicitudes y su facturación se conservan el tiempo que exige la ley tributaria (art. 18), sin su nombre ni sus datos de contacto.",
  },
  oposicion: {
    nombre: "Oposición",
    articulo: 16,
    texto: "Que dejemos de tratar sus datos para un fin concreto, como las comunicaciones comerciales.",
  },
  portabilidad: {
    nombre: "Portabilidad",
    articulo: 17,
    texto: "Recibir sus datos en un formato estructurado y de lectura mecánica. La descarga de «Mis datos» es un archivo JSON.",
  },
  suspension: {
    nombre: "Suspensión del tratamiento",
    articulo: 19,
    texto: "Que dejemos de usar sus datos mientras se resuelve una reclamación sobre ellos.",
  },
};

/** Las finalidades para las que se pide consentimiento, con su texto exacto. */
export const FINALIDADES = {
  cuenta: "Gestionar mi cuenta de cliente, mis solicitudes de combustible y mi soporte",
  contacto: "Responder a este mensaje",
  cotizacion: "Preparar la cotización que solicito y avisarme de su estado",
  asistente_ia:
    "Que el asistente con IA procese esta conversación, enviándola a Google LLC (Gemini), en Estados Unidos",
  comunicaciones: "Recibir comunicaciones comerciales y avisos de precios",
} as const;

export type Finalidad = keyof typeof FINALIDADES;

/** La clave del navegador con la que alguien pide que no se midan sus visitas. */
export const CLAVE_SIN_MEDICION = "distrisel.sin-medicion";
