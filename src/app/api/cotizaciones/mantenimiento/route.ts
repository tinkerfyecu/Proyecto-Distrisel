import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { mantener } from "@/lib/cotizaciones/mantenimiento";

/**
 * Pasada de mantenimiento de las cotizaciones (vencer, escalar, borrar lo que
 * terminó su semana) para programarla desde fuera —el cron de la plataforma de
 * despliegue—. No hace falta: la misma pasada corre sola, como mucho cada
 * minuto, cuando alguien abre el portal, una cuenta o un enlace privado. Sirve
 * para que el borrado llegue a su hora aunque nadie entre en días.
 *
 * Sin MANTENIMIENTO_CLAVE configurada no existe (404). Con ella, exige
 * `Authorization: Bearer <clave>`. No devuelve datos de nadie: solo cuántas.
 */
export const dynamic = "force-dynamic";

function claveCorrecta(recibida: string | null): boolean {
  const clave = process.env.MANTENIMIENTO_CLAVE;
  if (!clave || clave.length < 24 || !recibida?.startsWith("Bearer ")) return false;
  // Se comparan huellas de igual longitud: así comparar no delata la longitud.
  const a = createHash("sha256").update(recibida.slice(7)).digest();
  const b = createHash("sha256").update(clave).digest();
  return timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  if (!process.env.MANTENIMIENTO_CLAVE) return new NextResponse(null, { status: 404 });
  if (!claveCorrecta(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "no autorizado" }, { status: 401 });
  }
  const r = mantener();
  return NextResponse.json({
    vencidas: r.vencidas,
    escaladas: r.escaladas,
    retenciones: r.retencionesAvisadas,
    borradas: r.borradas.length,
  });
}
