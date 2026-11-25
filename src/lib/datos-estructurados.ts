import { SITE_URL } from "./site-url";
import type { Product } from "./types";

/**
 * Datos estructurados (schema.org) para los buscadores.
 *
 * Las etiquetas del `<head>` dicen de qué trata una página; esto dice qué es la
 * empresa y qué vende, en el formato que Google lee para armar la ficha lateral
 * y el bloque de resultados locales. Es lo que hace que una búsqueda de
 * «comercializadora de combustible Guayaquil» pueda mostrar la dirección, el
 * teléfono y el horario sin que nadie entre al sitio.
 *
 * Todo sale de los ajustes de la empresa, así que cambiar el teléfono en
 * administración cambia también lo que leen los buscadores. Nada se escribe dos
 * veces.
 */

type Ajustes = Record<string, string>;

/** Convierte «Lunes a viernes, 08:00 – 17:00» a lo que entiende schema.org. */
function horario(texto: string | undefined) {
  if (!texto) return undefined;
  const horas = texto.match(/(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})/);
  if (!horas) return undefined;
  return [
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
      opens: horas[1],
      closes: horas[2],
    },
  ];
}

/** El primer número de una lista como «(04) 244 0380 / (04) 234 3168». */
function primerTelefono(texto: string | undefined) {
  return texto?.split("/")[0]?.trim() || undefined;
}

/**
 * La empresa. Se declara como `LocalBusiness` y no como `Organization` a secas
 * porque es un negocio con dirección física y horario de atención, y eso es lo
 * que habilita el bloque de resultados locales.
 */
export function organizacionJsonLd(s: Ajustes) {
  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    "@id": `${SITE_URL}/#empresa`,
    name: s.company_name || "Distrisel",
    legalName: s.company_legal,
    description: s.tagline,
    url: SITE_URL,
    logo: `${SITE_URL}/icon.svg`,
    image: `${SITE_URL}/opengraph-image.jpg`,
    email: s.email,
    telephone: primerTelefono(s.phone_pbx),
    faxNumber: s.fax || undefined,
    address: {
      "@type": "PostalAddress",
      streetAddress: s.address,
      addressLocality: (s.city || "").split(",")[0]?.trim() || "Guayaquil",
      addressRegion: "Guayas",
      addressCountry: "EC",
    },
    geo:
      s.map_lat && s.map_lng
        ? {
            "@type": "GeoCoordinates",
            latitude: Number(s.map_lat),
            longitude: Number(s.map_lng),
          }
        : undefined,
    openingHoursSpecification: horario(s.hours),
    areaServed: { "@type": "Country", name: "Ecuador" },
    knowsLanguage: "es-EC",
  };
}

/**
 * Un producto del catálogo.
 *
 * Va sin `offers` a propósito. Google pide un precio dentro de `offers`, y los
 * del catálogo son referenciales: se cotizan por volumen y modalidad de
 * entrega. Publicar un precio que no se va a respetar engaña a quien busca y
 * expone el sitio a una penalización; es mejor una ficha sin precio que una con
 * un precio falso.
 */
export function productoJsonLd(p: Product, s: Ajustes) {
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    description: p.summary,
    category: p.category,
    url: `${SITE_URL}/productos/${p.slug}`,
    brand: { "@type": "Brand", name: s.company_name || "Distrisel" },
    seller: { "@id": `${SITE_URL}/#empresa` },
  };
}

/** Las migas de pan, para que el resultado muestre la ruta y no la dirección. */
export function migasJsonLd(tramos: { nombre: string; ruta: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: tramos.map((t, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: t.nombre,
      item: `${SITE_URL}${t.ruta}`,
    })),
  };
}

/**
 * Etiqueta lista para insertar: Next no tiene nada propio para esto.
 *
 * `JSON.stringify` no basta. Deja `</script>` tal cual, y el navegador cierra la
 * etiqueta ahí aunque esté dentro de una cadena: un nombre de producto o una
 * pregunta frecuente con ese texto saldría de la etiqueta y lo que viniera
 * detrás se ejecutaría. Se escapan `<`, `>` y `&` —y los separadores de línea
 * que JavaScript no admite en una cadena—; el JSON sigue significando lo mismo.
 */
export function etiquetaJsonLd(datos: unknown) {
  // `JSON.stringify` deja fuera las claves `undefined`, que es justo lo que se
  // quiere: un ajuste vacío no debe salir como campo nulo.
  const texto = JSON.stringify(datos)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return { __html: texto };
}
