import { NextResponse } from "next/server";

/**
 * Señal de vida de la sesión.
 *
 * No hace nada por sí sola: lo que importa es que la petición pasa por el
 * middleware, que es quien mueve la marca de actividad y vuelve a firmar la
 * cookie. Hace falta porque quien pasa media hora escribiendo un ticket largo
 * está trabajando, pero no navega, y sin esto se quedaría fuera al guardar.
 *
 * El navegador solo la pide cuando hubo interacción de verdad; si no, la
 * ventana de inactividad no serviría de nada.
 */
export const dynamic = "force-dynamic";

export async function POST() {
  return new NextResponse(null, { status: 204 });
}
