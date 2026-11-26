/**
 * Los estados de entrega de un WhatsApp que sale, y cómo se pasa de uno a otro.
 *
 *   pendiente   anotado, por enviar (o esperando un reintento)
 *   enviando    tomado por un envío en curso
 *   enviado     Meta lo aceptó (o avisó «sent»)
 *   entregado   llegó al teléfono
 *   leido       el cliente lo abrió (si tiene activadas las confirmaciones)
 *   fallido     no se pudo entregar: no se reintenta solo
 *   incierto    puede haber llegado o no; no se reintenta solo
 *   bloqueado   no se intentó (modo de prueba, baja, WhatsApp apagado)
 *
 * Meta manda los avisos de estado sin orden garantizado y a veces repetidos: un
 * «delivered» puede llegar después de un «read». Por eso solo se avanza, nunca
 * se retrocede, y repetir un aviso no cambia nada.
 *
 * Puro: lo prueban los recorridos en el mismo proceso.
 */

export type EstadoEntrega =
  | "pendiente" | "enviando" | "enviado" | "entregado" | "leido" | "fallido" | "incierto" | "bloqueado";

export const NOMBRE_ENTREGA: Record<EstadoEntrega, string> = {
  pendiente: "Pendiente",
  enviando: "Enviando",
  enviado: "Enviado",
  entregado: "Entregado",
  leido: "Leído",
  fallido: "No entregado",
  incierto: "Sin confirmar",
  bloqueado: "No enviado",
};

const RANGO: Partial<Record<EstadoEntrega, number>> = { enviado: 1, entregado: 2, leido: 3 };

/** El estado que queda tras un aviso de Meta, o null si no cambia nada. */
export function estadoTrasAviso(actual: EstadoEntrega | null, aviso: "enviado" | "entregado" | "leido" | "fallido"): EstadoEntrega | null {
  const rango = RANGO[actual ?? "pendiente"] ?? 0;
  if (aviso === "fallido") return actual === "fallido" || rango >= 2 ? null : "fallido";
  return (RANGO[aviso] ?? 0) > rango ? aviso : null;
}

export interface AvisoEstado {
  /** El identificador de Meta (wamid). */
  id: string;
  estado: "enviado" | "entregado" | "leido" | "fallido";
  /** Lo que mandamos en `biz_opaque_callback_data`: «tm:<id del mensaje>». */
  referencia: string | null;
  /** El código y título del error, si falló. */
  error: string | null;
}

const DE_META: Record<string, AvisoEstado["estado"]> = { sent: "enviado", delivered: "entregado", read: "leido", failed: "fallido" };

/** Los avisos de estado de un webhook de WhatsApp Cloud. Lo que no se reconoce se ignora. */
export function leerEstadosMeta(datos: unknown): AvisoEstado[] {
  const salida: AvisoEstado[] = [];
  const entradas = (datos as { entry?: unknown[] })?.entry;
  if (!Array.isArray(entradas)) return salida;
  for (const entrada of entradas) {
    for (const cambio of ((entrada as { changes?: unknown[] }).changes ?? []) as { value?: Record<string, unknown> }[]) {
      for (const s of ((cambio.value ?? {}).statuses ?? []) as Record<string, unknown>[]) {
        const estado = DE_META[String(s.status ?? "")];
        const id = String(s.id ?? "");
        if (!estado || !id || id.length > 200) continue;
        const ref = typeof s.biz_opaque_callback_data === "string" ? s.biz_opaque_callback_data : null;
        const e = Array.isArray(s.errors) ? (s.errors[0] as { code?: number; title?: string; message?: string } | undefined) : undefined;
        salida.push({
          id,
          estado,
          referencia: ref && /^tm:\d{1,12}$/.test(ref) ? ref : null,
          error: e ? `código ${e.code ?? "?"}: ${String(e.title ?? e.message ?? "").slice(0, 160)}` : null,
        });
      }
    }
  }
  return salida;
}

/** La referencia que viaja con cada mensaje y vuelve en sus avisos de estado. */
export const referenciaDe = (mensajeId: number) => `tm:${mensajeId}`;
export const mensajeDeReferencia = (ref: string | null) => (ref && /^tm:\d+$/.test(ref) ? Number(ref.slice(3)) : null);
