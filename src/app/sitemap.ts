import type { MetadataRoute } from "next";
import { listProducts } from "@/lib/data";
import { SITE_URL } from "@/lib/site-url";

/**
 * `sitemap.xml`.
 *
 * Las páginas fijas se enumeran aquí; el catálogo sale de la base de datos, de
 * modo que dar de alta un producto en `/admin/productos` lo publica también en
 * el mapa del sitio, y retirarlo lo quita. Un mapa que hay que editar a mano
 * envejece mal.
 *
 * Se resuelve en cada petición por dos razones: la dirección del sitio puede
 * venir del entorno (ver `lib/site-url`) y el catálogo vive en la base, que
 * durante la compilación no se consulta.
 */
export const dynamic = "force-dynamic";

/** Páginas fijas del sitio público y su importancia relativa dentro del sitio. */
const PAGINAS: [ruta: string, prioridad: number][] = [
  ["", 1],
  ["/productos", 0.9],
  ["/servicios", 0.8],
  ["/solicitar-cotizacion", 0.8],
  ["/contacto", 0.7],
  ["/nosotros", 0.6],
  ["/preguntas-frecuentes", 0.6],
  ["/registro", 0.5],
  ["/politica-de-datos", 0.3],
];

/** SQLite guarda las fechas como `YYYY-MM-DD HH:MM:SS` en UTC. */
function fecha(valor: string): Date | undefined {
  const d = new Date(`${valor.replace(" ", "T")}Z`);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export default function sitemap(): MetadataRoute.Sitemap {
  const fijas: MetadataRoute.Sitemap = PAGINAS.map(([ruta, priority]) => ({
    url: `${SITE_URL}${ruta}`,
    changeFrequency: "monthly",
    priority,
  }));

  const catalogo: MetadataRoute.Sitemap = listProducts().map((producto) => ({
    url: `${SITE_URL}/productos/${producto.slug}`,
    lastModified: fecha(producto.created_at),
    changeFrequency: "monthly",
    priority: 0.8,
  }));

  return [...fijas, ...catalogo];
}
