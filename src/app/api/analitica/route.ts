import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import {
  clasificarDispositivo,
  clasificarFuente,
  registrarDuracion,
  registrarVista,
} from "@/lib/analytics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Recolección de analítica del sitio público.
 *
 * El navegador manda dos cosas: que se abrió una página y, al abandonarla,
 * cuánto tiempo estuvo abierta. Nada más. La clasificación por dispositivo y
 * por procedencia se hace aquí, en el servidor, a partir de cabeceras que ya
 * viajan en la petición: así el user-agent y el referente completos no llegan
 * a guardarse nunca —solo la familia de dispositivo y el dominio.
 *
 * Este extremo no exige sesión (el sitio público es anónimo), de modo que
 * cualquiera podría escribirle: por eso valida con Zod, acota las longitudes y
 * no acepta ni fechas ni contadores del cliente.
 */

const cuerpoVista = z.object({
  tipo: z.literal("vista"),
  viewId: z.string().min(8).max(64),
  visitId: z.string().min(8).max(64),
  path: z.string().min(1).max(300),
  referrer: z.string().max(500).optional(),
  campana: z.boolean().optional(),
});

const cuerpoDuracion = z.object({
  tipo: z.literal("duracion"),
  viewId: z.string().min(8).max(64),
  ms: z.number().int().min(0).max(24 * 3600 * 1000),
});

const cuerpo = z.discriminatedUnion("tipo", [cuerpoVista, cuerpoDuracion]);

/** Dominio del referente, o null si no es una URL utilizable. */
function dominio(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  let datos: z.infer<typeof cuerpo>;
  try {
    datos = cuerpo.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Petición inválida" }, { status: 400 });
  }

  if (datos.tipo === "duracion") {
    registrarDuracion(datos.viewId, datos.ms);
    return new NextResponse(null, { status: 204 });
  }

  // Las páginas internas no se miden: esto es la audiencia del sitio público.
  // Tampoco los enlaces privados: su dirección lleva el token, y guardarlo en
  // la analítica sería dejar la llave en una tabla que lee administración.
  if (/^\/(admin|portal|cuenta|api|cotizacion|seguimiento)(\/|$)/.test(datos.path)) {
    return new NextResponse(null, { status: 204 });
  }

  const cabeceras = await headers();
  const usuario = await getCurrentUser();
  const referrerHost = dominio(datos.referrer);
  const hostPropio = (cabeceras.get("host") || "").replace(/^www\./, "").split(":")[0] || null;

  registrarVista({
    viewId: datos.viewId,
    visitId: datos.visitId,
    path: datos.path,
    source: clasificarFuente(referrerHost, Boolean(datos.campana), hostPropio),
    // El propio dominio no es una procedencia: es navegación interna.
    referrerHost: referrerHost && referrerHost !== hostPropio ? referrerHost : null,
    device: clasificarDispositivo(cabeceras.get("user-agent")),
    userId: usuario ? usuario.id : null,
  });

  return new NextResponse(null, { status: 204 });
}
