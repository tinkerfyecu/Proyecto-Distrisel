import { NextResponse } from "next/server";
import { getImagenSitio } from "@/lib/data";
import { FORMA_CLAVE } from "@/lib/imagenes";

/**
 * Sirve una imagen del sitio desde la base de datos (las que administración sube
 * en «Imágenes del sitio» para sustituir a un dibujo).
 *
 * No están en `public/` porque de ahí solo se publica lo que existía al
 * compilar: una fotografía subida desde administración no se vería hasta el
 * siguiente despliegue.
 *
 * La dirección lleva la fecha del último cambio (`?v=`), así que la respuesta
 * puede cachearse mucho tiempo sin riesgo: al cambiar la foto cambia la
 * dirección. El `ETag` cubre el caso de quien la pida sin ese parámetro.
 */
export const dynamic = "force-dynamic";

export async function GET(
  peticion: Request,
  { params }: { params: Promise<{ clave: string }> },
) {
  const { clave } = await params;
  const foto = FORMA_CLAVE.test(clave) ? getImagenSitio(clave) : null;
  if (!foto) return new NextResponse("No hay imagen con ese nombre", { status: 404 });

  const etiqueta = `"${clave}-${Date.parse(`${foto.updated_at.replace(" ", "T")}Z`) || 0}"`;
  if (peticion.headers.get("if-none-match") === etiqueta) {
    return new NextResponse(null, { status: 304, headers: { ETag: etiqueta } });
  }

  return new NextResponse(new Uint8Array(foto.bytes), {
    headers: {
      "Content-Type": foto.mime,
      "Content-Length": String(foto.bytes.length),
      ETag: etiqueta,
      "Cache-Control": "public, max-age=31536000, must-revalidate",
    },
  });
}
