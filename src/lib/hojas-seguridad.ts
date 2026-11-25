/**
 * Las hojas de seguridad (MSDS) de los productos del catálogo.
 *
 * Son las que publica EP PETROECUADOR en «EP PETROECUADOR en línea», pestaña
 * «Hojas seguridad» del Cliente Directo, que es de donde Distrisel pidió que se
 * tomaran. Se sirven copiadas desde `public/hojas-seguridad/` y no enlazando al
 * portal por tres razones: el portal es una aplicación que solo pinta sus
 * enlaces con JavaScript, así que no hay una página por hoja a la que mandar a
 * nadie; el archivo cuelga de una carpeta interna de esa aplicación que puede
 * cambiar en cualquier despliegue suyo; y una hoja de seguridad tiene que poder
 * abrirse cuando se necesita, no cuando el sitio de otro responde. A cambio, si
 * EP PETROECUADOR publica una versión nueva, hay que volver a copiarla: por eso
 * cada hoja guarda de dónde salió y su fecha.
 *
 * Varias presentaciones comparten hoja: el Diesel 2 Industrial, el Camaronero,
 * el Pesquero… son el mismo producto vendido en segmentos distintos, y EP
 * PETROECUADOR publica una sola hoja para el Diesel 2.
 *
 * El Fuel Oil no tiene: EP PETROECUADOR no la publica en el portal. Su ficha lo
 * dice y ofrece pedírsela a Distrisel; cuando llegue, se copia aquí y se elige
 * en la ficha del producto, desde administración.
 *
 * Sin «server-only» y sin dependencias: lo leen la semilla, la base al
 * migrar y la demostración de un solo archivo.
 */

export interface HojaSeguridad {
  /** Lo que se guarda en `products.hoja_seguridad`. */
  clave: string;
  /** El producto tal como lo nombra la hoja. */
  titulo: string;
  /** Archivo dentro de `public/`. */
  archivo: string;
  /** Páginas, para decir lo que se va a abrir antes de abrirlo. */
  paginas: number;
  /** Fecha de la versión copiada (la de modificación del PDF original). */
  version: string;
  /** Dirección original en EP PETROECUADOR en línea. */
  origen: string;
}

const PORTAL =
  "https://eppetroecuadorenlinea.eppetroecuador.ec/eppec-extranet-ang/assets/documentos/HojasDeSeguridadMSDS/";

/** La página del portal donde están todas, para quien quiera comprobarlas. */
export const PORTAL_HOJAS_SEGURIDAD =
  "https://eppetroecuadorenlinea.eppetroecuador.ec/eppec-extranet-ang/clienteDirecto";

export const HOJAS_SEGURIDAD: HojaSeguridad[] = [
  {
    clave: "diesel-2",
    titulo: "Diesel 2",
    archivo: "/hojas-seguridad/diesel-2.pdf",
    paginas: 18,
    version: "2019-03-22",
    origen: `${PORTAL}HOJA%20DE%20SEGURIDAD%20DIESEL%202.pdf`,
  },
  {
    clave: "diesel-premium",
    titulo: "Diesel Premium",
    archivo: "/hojas-seguridad/diesel-premium.pdf",
    paginas: 18,
    version: "2019-03-22",
    origen: `${PORTAL}HOJA%20DE%20SEGURIDAD%20DIESEL%20PREMIUM.pdf`,
  },
  {
    // EP PETROECUADOR la titula «Gasolina Ecopaís»; por dentro el producto es
    // «Gasolina 87 octanos con etanol», que es la Gasolina Extra con Etanol.
    clave: "gasolina-extra-etanol",
    titulo: "Gasolina 87 octanos con etanol (Ecopaís)",
    archivo: "/hojas-seguridad/gasolina-extra-con-etanol.pdf",
    paginas: 16,
    version: "2019-02-12",
    origen: `${PORTAL}HOJA%20DE%20SEGURIDAD%20GASOLINA%20ECOPAIS.pdf`,
  },
];

export function hojaSeguridad(clave: string | null | undefined): HojaSeguridad | null {
  return HOJAS_SEGURIDAD.find((h) => h.clave === clave) ?? null;
}
