/**
 * La dirección pública desde la que se sirve la plataforma.
 *
 * Hace falta allí donde una ruta relativa no sirve: el `robots.txt`, el
 * `sitemap.xml` y la imagen que acompaña a un enlace compartido tienen que
 * nombrar direcciones absolutas, porque quien las lee —un buscador, el
 * previsualizador de WhatsApp o de LinkedIn— no está en el sitio y no sabe
 * completarlas.
 *
 * Orden de preferencia:
 *
 *   1. `NEXT_PUBLIC_SITE_URL`, si se configura a mano.
 *   2. `RENDER_EXTERNAL_URL`, que Render define solo en cada servicio: la
 *      demostración desplegada acierta su propia dirección sin configurar nada.
 *   3. El dominio oficial de Distrisel, con «www»: el dominio sin «www» redirige
 *      a este (ver Caddyfile), así que es la única dirección canónica.
 */

const DOMINIO_DE_LA_EMPRESA = "https://www.distrisel.com";

/** Deja el origen limpio (sin ruta ni barra final) o `null` si no es una dirección. */
function origen(valor: string | undefined): string | null {
  const limpio = (valor ?? "").trim();
  if (!limpio) return null;
  try {
    return new URL(/^https?:\/\//i.test(limpio) ? limpio : `https://${limpio}`).origin;
  } catch {
    return null;
  }
}

export const SITE_URL =
  origen(process.env.NEXT_PUBLIC_SITE_URL) ??
  origen(process.env.RENDER_EXTERNAL_URL) ??
  DOMINIO_DE_LA_EMPRESA;

/** La misma dirección como `URL`, que es lo que espera `metadataBase`. */
export const siteUrl = new URL(SITE_URL);
