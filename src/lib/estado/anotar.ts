import "server-only";
import { db } from "../db";
import { anotarLlamada } from "./cola-alertas";

/**
 * Anota cómo fue una llamada de verdad a un servicio externo. Es lo que mira el
 * estado del sistema: así no hace falta llamar a nadie solo para comprobarlo
 * —cada llamada de prueba a un proveedor cuesta dinero o cuota—.
 *
 * Nunca lanza: anotar no puede romper el envío que se está anotando.
 */
export function anotar(servicio: string, ok: boolean, error?: string | null): void {
  try {
    anotarLlamada(db, servicio, ok, error);
  } catch {
    /* sin la tabla (una base a medio migrar) o de solo lectura: se pierde la anotación, no el envío */
  }
}
