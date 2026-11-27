import { EQUIPOS } from "./equipos";
import { SECTORES_CATALOGO } from "./catalogo-inicial";

/**
 * Las imágenes del sitio que administración puede cambiar, ordenadas en carpetas.
 *
 * Cada sitio donde el público ve un dibujo es un «hueco»: tiene su ilustración de
 * siempre y admite una fotografía que la sustituye. Quitar la fotografía devuelve
 * el dibujo, así que nunca queda un hueco vacío. Antes solo los equipos de la
 * portada admitían fotografía; los sectores, los productos y la franja del
 * autotanque eran dibujos fijos en el código.
 *
 * Las carpetas son las zonas del sitio, no algo que se crea a mano: lo que más
 * cuesta al cambiar una imagen es saber cuál es cuál, y la zona donde se ve lo
 * dice sin tener que buscarlo. Cada fotografía lleva además un nombre propio
 * («Autotanque en Durán, 2026») que solo se ve en administración y una
 * descripción que leen los lectores de pantalla.
 *
 * Sin base ni «server-only»: lo usan la página de administración, la acción que
 * valida la clave y las páginas públicas.
 */

/** La medida a la que el navegador recorta cada fotografía antes de subirla. */
export const MEDIDAS = {
  "16:9": { ancho: 1200, alto: 675 },
  "8:3": { ancho: 1200, alto: 450 },
  "4:1": { ancho: 1920, alto: 480 },
} as const;

export type FormatoImagen = keyof typeof MEDIDAS;

export interface CarpetaImagenes {
  clave: "portada" | "sectores" | "equipos" | "productos";
  nombre: string;
  descripcion: string;
}

export const CARPETAS: CarpetaImagenes[] = [
  {
    clave: "portada",
    nombre: "Portada",
    descripcion: "La franja ancha que cierra la primera pantalla de la portada, donde llega el autotanque.",
  },
  {
    clave: "sectores",
    nombre: "Sectores del catálogo",
    descripcion: "Las dos tarjetas grandes de la portada que llevan a cada sector: industrial y naviero.",
  },
  {
    clave: "equipos",
    nombre: "Equipos que abastecemos",
    descripcion: "Las tarjetas de «Los equipos que abastecemos», en la portada.",
  },
  {
    clave: "productos",
    nombre: "Productos",
    descripcion: "Una imagen por producto: se ve en su tarjeta del catálogo y en la cabecera de su ficha.",
  },
];

/** Qué dibujo se ve mientras no haya fotografía. */
export type IlustracionHueco =
  | { tipo: "llegada" }
  | { tipo: "producto"; slug: string; sector: string | null; escena?: "campo" };

export interface HuecoImagen {
  /** La de la base y la dirección de la imagen. */
  clave: string;
  carpeta: CarpetaImagenes["clave"];
  /** Qué es: el equipo, el sector o el producto. */
  nombre: string;
  /** Dónde se ve, dicho para quien no conoce el código. */
  donde: string;
  /** Una página donde verla. */
  enlace: string;
  formato: FormatoImagen;
  ilustracion: IlustracionHueco;
  /** Algo que conviene saber antes de cambiarla. */
  nota?: string;
}

export const CLAVE_LLEGADA = "portada-llegada";
export const claveSector = (sector: string) => `sector-${sector}`;
/**
 * Por el identificador y no por la dirección del producto: la dirección se puede
 * cambiar en administración, y la fotografía se quedaría huérfana.
 */
export const claveProducto = (id: number) => `producto-${id}`;

/** La forma de las claves: también es lo que acepta la dirección de la imagen. */
export const FORMA_CLAVE = /^[a-z0-9-]{1,40}$/;

interface ProductoParaHueco {
  id: number;
  slug: string;
  name: string;
  sector: string | null;
}

/**
 * Todos los huecos, en el orden de las carpetas. Los equipos usan su clave de
 * siempre (`caldera`, `naviero`…): las fotografías ya subidas siguen en su sitio.
 */
export function huecosDeImagen(productos: ProductoParaHueco[]): HuecoImagen[] {
  const huecos: HuecoImagen[] = [
    {
      clave: CLAVE_LLEGADA,
      carpeta: "portada",
      nombre: "Llegada del autotanque",
      donde: "Portada, al final de la primera pantalla, a todo lo ancho",
      enlace: "/",
      formato: "4:1",
      ilustracion: { tipo: "llegada" },
      nota: "Con fotografía, la franja deja de ser la animación del autotanque que llega al desplazarse.",
    },
  ];

  for (const s of SECTORES_CATALOGO) {
    huecos.push({
      clave: claveSector(s.clave),
      carpeta: "sectores",
      nombre: s.nombre,
      donde: "Portada, tarjeta del catálogo de ese sector",
      enlace: `/#catalogo`,
      formato: "8:3",
      ilustracion: { tipo: "producto", slug: s.clave === "industrial" ? "fuel-oil" : "", sector: s.clave },
    });
  }

  for (const eq of EQUIPOS) {
    const producto = productos.find((p) => p.slug === eq.slug);
    huecos.push({
      clave: eq.icon,
      carpeta: "equipos",
      nombre: eq.label,
      donde: "Portada, «Los equipos que abastecemos»",
      enlace: "/#equipos",
      formato: "16:9",
      ilustracion: { tipo: "producto", slug: eq.slug, sector: producto?.sector ?? null, escena: eq.escena },
      nota: producto ? undefined : "Su producto no está en el catálogo: la tarjeta no se ve en la portada.",
    });
  }

  for (const p of productos) {
    huecos.push({
      clave: claveProducto(p.id),
      carpeta: "productos",
      nombre: p.name,
      donde: "Catálogo, tarjeta del producto, y cabecera de su ficha",
      enlace: `/productos/${p.slug}`,
      formato: "8:3",
      ilustracion: { tipo: "producto", slug: p.slug, sector: p.sector },
    });
  }

  return huecos;
}

/**
 * La dirección de una fotografía. Lleva la fecha del último cambio: al cambiarla
 * cambia la dirección y el navegador no sigue enseñando la anterior.
 */
export function direccionImagen(clave: string, cambiada: string): string {
  return `/imagenes/${clave}?v=${encodeURIComponent(cambiada)}`;
}
