import { z } from "zod";

/**
 * Lo que comparten los formularios de cotización del cliente y del visitante.
 * Fuera de los archivos «use server»: ahí cada función exportada es una acción
 * que cualquiera puede llamar, y esta no comprueba ninguna sesión.
 */

export function errores(issues: z.core.$ZodIssue[]): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const key = String(issue.path[0]);
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return fieldErrors;
}

const cambiosSchema = z.object({
  cuerpo: z.string().trim().min(10, "Explique qué quiere cambiar y por qué (al menos 10 caracteres).").max(2000),
  cantidad: z.string().trim().max(40).optional(),
  fecha: z.string().trim().max(40).optional(),
  direccion: z.string().trim().max(300).optional(),
  precio: z.string().trim().max(60).optional(),
  condiciones: z.string().trim().max(300).optional(),
});

/** Un pedido de cambios: la explicación y, campo a campo, solo lo que vino escrito. */
export function leerCambios(
  formData: FormData,
): { fieldErrors: Record<string, string> } | { cuerpo: string; cambios: Record<string, string> } {
  const parsed = cambiosSchema.safeParse({
    cuerpo: formData.get("cuerpo"),
    cantidad: formData.get("cambioCantidad") || undefined,
    fecha: formData.get("cambioFecha") || undefined,
    direccion: formData.get("cambioDireccion") || undefined,
    precio: formData.get("cambioPrecio") || undefined,
    condiciones: formData.get("cambioCondiciones") || undefined,
  });
  if (!parsed.success) return { fieldErrors: errores(parsed.error.issues) };
  const { cuerpo, ...resto } = parsed.data;
  const cambios = Object.fromEntries(Object.entries(resto).filter(([, v]) => v)) as Record<string, string>;
  return { cuerpo, cambios };
}

/** Las etiquetas de cada campo de un pedido de cambios, para enseñarlo. */
export const CAMPOS_CAMBIO: Record<string, string> = {
  cantidad: "Volumen",
  fecha: "Fecha de entrega",
  direccion: "Punto de entrega",
  precio: "Precio que esperaba",
  condiciones: "Condiciones",
};
