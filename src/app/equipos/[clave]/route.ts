/**
 * La dirección de antes de «Imágenes del sitio», cuando solo los equipos de la
 * portada tenían fotografía. Sirve lo mismo que `/imagenes/<clave>`, para que una
 * página guardada en una caché o un enlace copiado sigan viéndose.
 */
export const dynamic = "force-dynamic";
export { GET } from "../../imagenes/[clave]/route";
