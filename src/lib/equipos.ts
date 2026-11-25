import type { SectorKey } from "@/components/illustrations";

export interface Equipo {
  /** Clave del equipo: nombra su icono y su fotografía. */
  icon: SectorKey;
  label: string;
  nota: string;
  /** Producto del catálogo que lo alimenta. */
  slug: string;
  /**
   * Escena propia para la tarjeta, cuando la del producto no retrata al sector.
   * El agrícola es el caso: lo alimenta el Diesel 2, cuya escena es un
   * autotanque, y una tarjeta de campo con un camión no dice «campo».
   */
  escena?: "campo";
}

/**
 * Los equipos que abastecemos, cada uno con el producto que le corresponde.
 *
 * El cliente no piensa en grados de combustible, piensa en lo que tiene
 * encendido: una caldera, un motor principal, un grupo electrógeno. Esta lista
 * traduce lo uno en lo otro, con el mismo vocabulario que reconoce el asistente
 * («tengo una caldera») para que la página y el chat no digan cosas distintas.
 *
 * El nombre del equipo se escribe aquí —no está en la base—, pero el producto,
 * su nombre y su volumen mínimo se leen del catálogo: si se retira un producto
 * desde administración, sus equipos desaparecen de la portada en vez de quedar
 * enlazando a una ficha que ya no existe.
 *
 * La imagen de cada tarjeta sale de una fotografía si la hay y, si no, de la
 * ilustración del producto que alimenta a ese equipo —de modo que los cuatro
 * que arden con Fuel Oil comparten escena y se leen como una familia—.
 *
 * Las fotografías se preparan con `node scripts/fotos-equipos.mjs`, que además
 * escribe el manifiesto que se consulta aquí. Se puede empezar por una sola: el
 * equipo que la tenga la usa y los demás siguen con su dibujo.
 */
export const EQUIPOS: Equipo[] = [
  {
    label: "Calderas de vapor",
    nota: "Generación de vapor en planta, con precalentamiento para el bombeo.",
    icon: "caldera",
    slug: "fuel-oil",
  },
  {
    label: "Sector industrial",
    nota: "Hornos de proceso continuo, recalentamiento y calderas de planta, donde parar cuesta más que el combustible.",
    icon: "industrial",
    slug: "fuel-oil",
  },
  {
    label: "Sector agrícola",
    nota: "Maquinaria de campo, riego y secado, con entrega en finca o frente de trabajo.",
    icon: "agricola",
    slug: "diesel-2",
    escena: "campo",
  },
  {
    label: "Sector naviero",
    nota: "Naves de bandera nacional bajo cupo, abastecidas a costado de buque.",
    icon: "naviero",
    slug: "mdo2-nacional",
  },
  {
    label: "Flota pesquera",
    nota: "Máquinas principales y auxiliares, con los permisos del segmento vigentes.",
    icon: "pesquero",
    slug: "mdo2-nacional",
  },
  {
    label: "Generadores de diésel",
    nota: "Generación eléctrica propia y respaldo que no puede fallar.",
    icon: "electrica",
    slug: "diesel-2",
  },
  {
    label: "Flota de transporte pesado",
    nota: "Motores de autoencendido por compresión y maquinaria estacionaria.",
    icon: "transporte",
    slug: "diesel-2",
  },
];
