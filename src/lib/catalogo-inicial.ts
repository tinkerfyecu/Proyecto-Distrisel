/**
 * El catálogo de partida: los sectores, los productos de cada uno y su texto.
 *
 * Sale de la revisión de contenido que hizo Distrisel (noviembre de 2026):
 * vende por dos sectores, industrial y naviero, y en cada uno una lista
 * concreta de productos. Muchos son el mismo combustible en segmentos
 * distintos —el Diesel 2 Industrial, el Camaronero, el Pesquero…— porque así
 * los comercializa EP PETROECUADOR: cada segmento con su código de consumo.
 *
 * Lo leen tres sitios y por eso es un módulo puro, sin «server-only» ni
 * dependencias: la semilla (`scripts/seed.ts`), la revisión que pone al día
 * una base ya creada (`revisarCatalogo()` en `db.ts`) y la demostración de un
 * solo archivo. Después de sembrar, el catálogo es de administración: lo que se
 * edite allí manda, y nada de aquí lo pisa.
 *
 * Qué no se inventó. Las características de Diesel 2, Fuel Oil y Diesel 2
 * Nacional son las del sitio anterior, con los cambios que pidió Distrisel. Las
 * de los productos nuevos dicen solo lo que está en su hoja de seguridad de EP
 * PETROECUADOR o lo que es propio del segmento. Los volúmenes mínimos son los
 * tres que dio Distrisel (Diesel 2, 1.000 galones; Fuel Oil, 4.000; Diesel
 * naviero nacional, 2.000); el resto queda en 0, que la página enseña como «a
 * convenir», hasta que Distrisel los confirme.
 */

export type ClaveSector = "industrial" | "naviero";

export interface SectorCatalogo {
  clave: ClaveSector;
  nombre: string;
  descripcion: string;
}

export const SECTORES_CATALOGO: SectorCatalogo[] = [
  {
    clave: "industrial",
    nombre: "Sector industrial",
    descripcion:
      "Plantas, calderas, generación eléctrica, camaroneras y agroindustria, con despacho en autotanque a planta o a finca.",
  },
  {
    clave: "naviero",
    nombre: "Sector naviero",
    descripcion:
      "Embarcaciones de bandera nacional —flota pesquera y atunera, cabotaje, remolcadores y servicios portuarios—, abastecidas a costado de buque.",
  },
];

export function sectorCatalogo(clave: string | null | undefined): SectorCatalogo | null {
  return SECTORES_CATALOGO.find((s) => s.clave === clave) ?? null;
}

export interface ProductoInicial {
  slug: string;
  name: string;
  tagline: string;
  /** Familia del combustible. Va a los datos estructurados, no a la página. */
  category: string;
  summary: string;
  characteristics: string;
  uses: string;
  specs: { label: string; value: string }[];
  sectors: string[];
  unit: string;
  min_order: number;
  accent: "brand" | "accent";
  sort_order: number;
  sector: ClaveSector;
  /** Clave en `src/lib/hojas-seguridad.ts`, o null si no hay hoja publicada. */
  hoja_seguridad: string | null;
}

/* ----------------------------------------------------- textos compartidos -- */

const DIESEL_2_BASE =
  "Es el Diesel 2 de EP PETROECUADOR: un combustible líquido que se enciende por compresión, con una tensión superficial baja que facilita la pulverización en los inyectores y un contenido de azufre bajo que admite lubricantes con bajo número de TBN.";

const DIESEL_PREMIUM_BASE =
  "Es el Diesel Premium de EP PETROECUADOR, que su hoja de seguridad describe como diesel No. 2 de bajo contenido de azufre, de color amarillo claro, para motores de autoignición. Al llevar menos azufre, su combustión produce menos óxidos de azufre.";

const CUPO = { label: "Requiere cupo", value: "Sí — código EP PETROECUADOR" };
const GALON = { label: "Unidad de venta", value: "Galón" };
const LIQUIDO = { label: "Tipo", value: "Combustible líquido" };

const segmento = (nombre: string) =>
  `Se vende dentro del segmento ${nombre}: la venta exige el código de consumo que EP PETROECUADOR asigna al cliente para ese segmento.`;

const segmentoNaviero = (nombre: string) =>
  `Se vende dentro del segmento ${nombre}: la venta exige el código de consumo que EP PETROECUADOR asigna al armador y los permisos habilitantes vigentes de la nave (matrícula de armador, permiso de pesca o de tráfico, según el caso).`;

/* -------------------------------------------------------------- productos -- */

export const PRODUCTOS_INICIALES: ProductoInicial[] = [
  /* ------------------------------------------------------ sector industrial */
  {
    slug: "diesel-2-industrial",
    name: "Diesel 2 Industrial",
    tagline: "Producto de mayor demanda del sector industrial y naviero",
    category: "Diesel",
    summary:
      "Combustible de uso general para motores de autoencendido por compresión, calderos y turbinas de generación. Es también el diluyente habitual en la preparación de combustibles marinos IFO.",
    characteristics:
      "Es la fracción más pesada que se obtiene del petróleo por destilación atmosférica; destila entre la temperatura en que termina la destilación del Diesel 1 y aquella hasta la cual se puede calentar el petróleo sin que se produzca rompimiento de moléculas (craqueo).\n\nLos hidrocarburos presentes en este combustible son de carácter saturado —parafínicos y nafténicos—, así como aromáticos y de carácter mixto. Tiene resistencia baja al autoencendido, es decir, se enciende por compresión, y su tensión superficial baja permite la fácil pulverización en los inyectores. Su bajo contenido de azufre admite la utilización de lubricantes con bajo número de TBN.",
    uses:
      "Se utiliza en motores de autoencendido por compresión empleados en la industria, en turbinas de generación eléctrica y en motores estacionarios de diverso tipo. También se usa en calderos para la generación de vapor y como diluyente en la preparación de los combustibles marinos IFO.",
    specs: [
      LIQUIDO,
      { label: "Encendido", value: "Por compresión" },
      { label: "Contenido de azufre", value: "Bajo" },
      { label: "Presentación", value: "Autotanque" },
      GALON,
    ],
    sectors: ["Industrial", "Generación eléctrica", "Agrícola"],
    unit: "galón",
    min_order: 1000,
    accent: "brand",
    sort_order: 1,
    sector: "industrial",
    hoja_seguridad: "diesel-2",
  },
  {
    slug: "diesel-2-camaronero",
    name: "Diesel 2 Camaronero",
    tagline: "Diesel 2 para el sector camaronero",
    category: "Diesel",
    summary:
      "Diesel 2 para camaroneras: bombeo de agua, aireación y generación eléctrica en las piscinas, despachado en finca bajo el código de consumo del segmento camaronero.",
    characteristics: `${DIESEL_2_BASE}\n\n${segmento("camaronero")}`,
    uses:
      "Motores de bombeo, aireadores y grupos electrógenos de las piscinas camaroneras, y la maquinaria de la finca.",
    specs: [
      LIQUIDO,
      { label: "Segmento", value: "Camaronero" },
      CUPO,
      { label: "Entrega", value: "Autotanque en finca" },
      GALON,
    ],
    sectors: ["Camaronero", "Acuacultura"],
    unit: "galón",
    min_order: 0,
    accent: "brand",
    sort_order: 2,
    sector: "industrial",
    hoja_seguridad: "diesel-2",
  },
  {
    slug: "diesel-premium-industrial",
    name: "Diesel Premium Industrial",
    tagline: "Diesel de bajo contenido de azufre para la industria",
    category: "Diesel",
    summary:
      "Diesel de bajo contenido de azufre para motores de autoencendido, grupos electrógenos y maquinaria industrial que lo requieren por especificación del fabricante.",
    characteristics: `${DIESEL_PREMIUM_BASE}\n\n${segmento("industrial")}`,
    uses:
      "Motores de autoencendido por compresión de equipos industriales, grupos electrógenos y maquinaria que exige un diesel de bajo contenido de azufre.",
    specs: [
      LIQUIDO,
      { label: "Contenido de azufre", value: "Bajo" },
      { label: "Segmento", value: "Industrial" },
      CUPO,
      { label: "Presentación", value: "Autotanque" },
      GALON,
    ],
    sectors: ["Industrial", "Generación eléctrica"],
    unit: "galón",
    min_order: 0,
    accent: "brand",
    sort_order: 3,
    sector: "industrial",
    hoja_seguridad: "diesel-premium",
  },
  {
    slug: "gasolina-extra-con-etanol",
    name: "Gasolina Extra con Etanol Industrial y Camaronero",
    tagline: "Gasolina de 87 octanos con etanol, para los segmentos industrial y camaronero",
    category: "Gasolina",
    summary:
      "Gasolina de 87 octanos mezclada con etanol —la que EP PETROECUADOR publica como Gasolina Ecopaís— para motores de combustión interna por ignición de la industria y de las camaroneras.",
    characteristics:
      "Su hoja de seguridad la describe como gasolina de 87 octanos con etanol, sin plomo, para motores de combustión interna por ignición. Es una mezcla con biocombustible: parte de la gasolina se sustituye por etanol.\n\nEs un líquido inflamable de categoría 1, la más alta: su almacenamiento y su manejo piden más precauciones que los del diesel.\n\n" +
      segmento("industrial o camaronero, según el cliente"),
    uses:
      "Motores a gasolina de bombas, generadores portátiles, montacargas y maquinaria liviana en plantas industriales y camaroneras.",
    specs: [
      LIQUIDO,
      { label: "Octanaje", value: "87 octanos" },
      { label: "Mezcla", value: "Con etanol" },
      { label: "Segmento", value: "Industrial y camaronero" },
      CUPO,
      GALON,
    ],
    sectors: ["Industrial", "Camaronero"],
    unit: "galón",
    min_order: 0,
    accent: "brand",
    sort_order: 4,
    sector: "industrial",
    hoja_seguridad: "gasolina-extra-etanol",
  },
  {
    slug: "fuel-oil",
    name: "Fuel Oil",
    tagline: "Combustible para industria pesada y generación",
    category: "Fuel Oil",
    summary:
      "Combustible netamente industrial de alta viscosidad, orientado a industria pesada y a la generación de vapor. En el sector naviero internacional se emplea diluido con diesel para obtener IFO.",
    characteristics:
      "Las fracciones remanentes de la destilación atmosférica y de otros procesos —destilación al vacío, craqueo térmico y catalítico— representan aproximadamente el 40 % de la cantidad de petróleo que ingresa a una refinería. A estas fracciones se las conoce con el nombre genérico de «residuo».\n\nLa composición química de estas fracciones la conforman moléculas grandes con ciclos de doble enlace, pobres en hidrógeno, que se oxidan fácilmente y con tendencia a formar resinas y asfaltenos. De ahí que este producto contenga en gran cantidad complejos oxigenados y compuestos de azufre y nitrógeno. Las resinas y compuestos asfálticos le confieren el color negro y la viscosidad alta.",
    uses:
      "El Fuel Oil que se comercializa en el mercado interno tiene una viscosidad que fluctúa entre los 4000 y los 5000 segundos Redwood. Es un combustible netamente industrial, orientado especialmente a la industria pesada: fábricas de cemento, laminado de hierro, ingenios azucareros y otras. También se utiliza para la producción de vapor de agua en turbinas de generación de electricidad. El sector naviero internacional lo utiliza para consumo de máquinas principales, diluido con Diesel 1 o Diesel 2, combustible conocido como IFO.",
    specs: [
      { label: "Tipo", value: "Combustible líquido pesado y residual" },
      { label: "Viscosidad", value: "4000 – 5000 s Redwood" },
      { label: "Color", value: "Negro" },
      { label: "Precalentamiento", value: "Requerido para bombeo" },
      GALON,
    ],
    sectors: ["Cementeras", "Laminado de hierro", "Ingenios azucareros", "Generación eléctrica"],
    unit: "galón",
    min_order: 4000,
    accent: "accent",
    sort_order: 5,
    sector: "industrial",
    hoja_seguridad: null,
  },
  {
    slug: "diesel-premium-camaronero",
    name: "Diesel Premium Camaronero",
    tagline: "Diesel de bajo contenido de azufre para el sector camaronero",
    category: "Diesel",
    summary:
      "Diesel Premium para camaroneras cuyos motores o generadores requieren un diesel de bajo contenido de azufre, despachado en finca bajo el código de consumo del segmento camaronero.",
    characteristics: `${DIESEL_PREMIUM_BASE}\n\n${segmento("camaronero")}`,
    uses:
      "Motores de bombeo, aireadores y grupos electrógenos de piscinas camaroneras que trabajan con un diesel de bajo contenido de azufre.",
    specs: [
      LIQUIDO,
      { label: "Contenido de azufre", value: "Bajo" },
      { label: "Segmento", value: "Camaronero" },
      CUPO,
      { label: "Entrega", value: "Autotanque en finca" },
      GALON,
    ],
    sectors: ["Camaronero", "Acuacultura"],
    unit: "galón",
    min_order: 0,
    accent: "brand",
    sort_order: 6,
    sector: "industrial",
    hoja_seguridad: "diesel-premium",
  },

  /* -------------------------------------------------------- sector naviero */
  {
    // El que el sitio anterior llamaba MDO2 Nacional. Distrisel pidió quitar
    // «MDO2», «Marine Diesel Oil» y «destilado marino», y conservar el resto.
    slug: "diesel-2-nacional",
    name: "Diesel 2 Nacional",
    tagline: "Diesel naviero nacional para consumo de naves de bandera nacional",
    category: "Diesel",
    summary:
      "Combustible líquido destinado al abastecimiento de embarcaciones de bandera nacional: pesca, cabotaje y servicios portuarios, con la documentación y los permisos habilitantes que exige el control marítimo.",
    characteristics:
      "Combustible líquido de características intermedias entre el diesel automotriz y los combustibles residuales. Ofrece una combustión estable en motores marinos de media y baja velocidad, con manejo más sencillo que un residual porque no requiere precalentamiento intensivo para su bombeo.\n\nSu comercialización está sujeta a la asignación de cupo y al código de consumo otorgado por EP PETROECUADOR, y a la presentación de los permisos habilitantes vigentes de la nave (matrícula de armador, permiso de pesca o de tráfico, según el segmento).",
    uses:
      "Abastecimiento de máquinas principales y auxiliares en embarcaciones pesqueras, remolcadores, gabarras y naves de cabotaje. Es el producto habitual para armadores que operan bajo cupo asignado dentro del segmento marítimo nacional.",
    specs: [
      LIQUIDO,
      { label: "Segmento", value: "Naves de bandera nacional" },
      CUPO,
      { label: "Entrega", value: "Abastecimiento a costado de buque" },
      GALON,
    ],
    sectors: ["Pesquero", "Cabotaje", "Remolcadores y gabarras", "Servicios portuarios"],
    unit: "galón",
    min_order: 2000,
    accent: "brand",
    sort_order: 7,
    sector: "naviero",
    hoja_seguridad: "diesel-2",
  },
  {
    slug: "diesel-premium-naviero",
    name: "Diesel Premium Marino o Nacional",
    tagline: "Diesel de bajo contenido de azufre para naves de bandera nacional",
    category: "Diesel",
    summary:
      "Diesel Premium para embarcaciones de bandera nacional cuyos motores requieren un diesel de bajo contenido de azufre, abastecido a costado de buque.",
    characteristics: `${DIESEL_PREMIUM_BASE}\n\n${segmentoNaviero("naviero")}`,
    uses:
      "Máquinas principales y auxiliares de embarcaciones de bandera nacional que trabajan con un diesel de bajo contenido de azufre.",
    specs: [
      LIQUIDO,
      { label: "Contenido de azufre", value: "Bajo" },
      { label: "Segmento", value: "Naves de bandera nacional" },
      CUPO,
      { label: "Entrega", value: "Abastecimiento a costado de buque" },
      GALON,
    ],
    sectors: ["Cabotaje", "Pesquero", "Servicios portuarios"],
    unit: "galón",
    min_order: 0,
    accent: "brand",
    sort_order: 8,
    sector: "naviero",
    hoja_seguridad: "diesel-premium",
  },
  {
    slug: "diesel-2-pesquero",
    name: "Diesel 2 Pesquero",
    tagline: "Diesel 2 para la flota pesquera",
    category: "Diesel",
    summary:
      "Diesel 2 para embarcaciones pesqueras de bandera nacional, abastecido a costado de buque bajo el código de consumo del segmento pesquero.",
    characteristics: `${DIESEL_2_BASE}\n\n${segmentoNaviero("pesquero")}`,
    uses:
      "Máquinas principales y auxiliares de los barcos pesqueros: propulsión, generación a bordo y equipos de frío.",
    specs: [
      LIQUIDO,
      { label: "Segmento", value: "Pesquero" },
      CUPO,
      { label: "Entrega", value: "Abastecimiento a costado de buque" },
      GALON,
    ],
    sectors: ["Pesquero"],
    unit: "galón",
    min_order: 0,
    accent: "brand",
    sort_order: 9,
    sector: "naviero",
    hoja_seguridad: "diesel-2",
  },
  {
    slug: "diesel-2-atunero",
    name: "Diesel 2 Atunero",
    tagline: "Diesel 2 para la flota atunera",
    category: "Diesel",
    summary:
      "Diesel 2 para barcos atuneros de bandera nacional, abastecido a costado de buque bajo el código de consumo del segmento atunero.",
    characteristics: `${DIESEL_2_BASE}\n\n${segmentoNaviero("atunero")}`,
    uses:
      "Máquinas principales y auxiliares de los barcos atuneros: propulsión, generación a bordo y equipos de frío.",
    specs: [
      LIQUIDO,
      { label: "Segmento", value: "Atunero" },
      CUPO,
      { label: "Entrega", value: "Abastecimiento a costado de buque" },
      GALON,
    ],
    sectors: ["Pesquero", "Atunero"],
    unit: "galón",
    min_order: 0,
    accent: "brand",
    sort_order: 10,
    sector: "naviero",
    hoja_seguridad: "diesel-2",
  },
];

/**
 * Las tres líneas de la tarjeta de la portada, con el nombre que les dio
 * Distrisel —que es el de la familia, no el del segmento: «Diesel 2», no
 * «Diesel 2 Industrial»—. El volumen se lee del producto, de modo que si
 * administración lo cambia la tarjeta lo sigue.
 */
export const DESTACADOS_PORTADA: { etiqueta: string; slug: string }[] = [
  { etiqueta: "Diesel 2", slug: "diesel-2-industrial" },
  { etiqueta: "Fuel Oil", slug: "fuel-oil" },
  { etiqueta: "Diesel Naviero Nacional", slug: "diesel-2-nacional" },
];

/**
 * Direcciones de antes de la revisión. La ficha las redirige a la nueva en vez
 * de dar 404: la demostración y el sitio de prueba ya se compartieron con ellas.
 */
export const DIRECCIONES_ANTERIORES: Record<string, string> = {
  "diesel-2": "diesel-2-industrial",
  "mdo2-nacional": "diesel-2-nacional",
};

/**
 * Los tres productos del catálogo anterior, tal como los sembraba la versión
 * de antes: si una base los conserva sin tocar, la revisión los pone al día; si
 * administración ya les cambió el nombre, los deja como están.
 */
export const PRODUCTOS_ANTERIORES: { slug: string; name: string; nuevo: string }[] = [
  { slug: "diesel-2", name: "Diesel 2", nuevo: "diesel-2-industrial" },
  { slug: "fuel-oil", name: "Fuel Oil No. 4", nuevo: "fuel-oil" },
  { slug: "mdo2-nacional", name: "MDO2 Nacional", nuevo: "diesel-2-nacional" },
];

/** «desde 1.000 galones», o «a convenir» si Distrisel aún no dio el mínimo. */
export function volumenMinimoTexto(minimo: number, unidad: string, formato: (n: number, u: string) => string): string {
  return minimo > 0 ? `desde ${formato(minimo, unidad)}` : "volumen a convenir";
}
