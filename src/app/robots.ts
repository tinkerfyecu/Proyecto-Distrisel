import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site-url";

/**
 * `robots.txt`.
 *
 * El sitio público se indexa entero; lo que hay detrás de una sesión, no. No es
 * una medida de seguridad —de eso se encargan el middleware y la comprobación
 * de permisos de cada página— sino de higiene: un buscador que rastrea
 * `/cuenta` solo recoge redirecciones al formulario de acceso, y la pantalla de
 * «sin permiso» no es un resultado que le sirva a nadie.
 *
 * Se resuelve en cada petición porque la dirección del sitio puede venir del
 * entorno del servidor (ver `lib/site-url`), que en tiempo de compilación
 * todavía no se conoce.
 */
export const dynamic = "force-dynamic";

const TRAS_LA_SESION = [
  "/cuenta/",
  "/portal/",
  "/admin/",
  "/api/",
  "/sin-permiso",
  // Los enlaces privados ya mandan «noindex»; esto evita además que se rastreen.
  "/cotizacion/",
  "/seguimiento/",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: TRAS_LA_SESION }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
