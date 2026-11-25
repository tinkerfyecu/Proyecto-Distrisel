/**
 * El contrato entre la plataforma y cualquier sistema externo de clientes o de
 * facturación. La plataforma solo conoce esto; cada proveedor —Listo Soft u
 * otro— traduce a su propia API en su archivo. Cambiar de proveedor, o añadir
 * uno, no toca nada fuera de `src/lib/integraciones/`.
 */

/** Un cliente tal como lo necesita un sistema de facturación ecuatoriano. */
export interface ClienteExterno {
  /** RUC (13 dígitos) o cédula (10), solo dígitos. */
  identificacion: string;
  tipoIdentificacion: "RUC" | "CEDULA";
  razonSocial: string;
  correo: string | null;
  telefono: string | null;
  direccion: string | null;
  ciudad: string | null;
  /** La persona de contacto, si la razón social es una empresa. */
  contacto: string | null;
}

export interface LineaVenta {
  codigo: string;
  descripcion: string;
  cantidad: number;
  unidad: string;
  /** Sin impuestos: el IVA lo calcula el sistema de facturación con su configuración. */
  precioUnitario: number;
}

/** Una venta lista para facturar. */
export interface VentaExterna {
  /** El código de la solicitud en la plataforma: sirve de referencia única. */
  codigo: string;
  fecha: string;
  cliente: ClienteExterno;
  lineas: LineaVenta[];
  subtotal: number;
  moneda: "USD";
  observaciones: string;
}

export interface ResultadoEnvio {
  /** El identificador que le dio el sistema externo, para buscarlo allí. */
  idExterno: string | null;
}

export interface ResultadoFactura extends ResultadoEnvio {
  /** Número de la factura (p. ej. 001-001-000000123), si lo devuelve. */
  numero: string | null;
}

export interface ResultadoCliente extends ResultadoEnvio {
  /** Si se creó un cliente nuevo allí o se actualizó uno que ya estaba. */
  accion: "creado" | "actualizado";
}

export interface ProveedorClientes {
  nombre: string;
  /**
   * Crea el cliente o, si ya existe allí, lo actualiza: **nunca lo duplica**.
   * `idConocido` es el identificador que este mismo sistema devolvió la última
   * vez para esa identificación; sin él, el proveedor tiene que buscarlo por
   * RUC o cédula antes de crear.
   */
  enviarCliente(cliente: ClienteExterno, idConocido: string | null): Promise<ResultadoCliente>;
  /** Traer la lista de clientes del sistema externo, si lo permite. */
  traerClientes?(): Promise<ClienteExterno[]>;
}

export interface ProveedorFacturacion {
  nombre: string;
  emitirFactura(venta: VentaExterna): Promise<ResultadoFactura>;
  /**
   * La factura que ya se emitió para esta venta, o null. Se pregunta antes de
   * reintentar: un intento anterior puede haber llegado aunque su respuesta se
   * perdiera, y emitirla otra vez sería facturar dos veces.
   */
  buscarFactura(codigo: string): Promise<ResultadoFactura | null>;
}

/** Un fallo al hablar con el sistema externo: se guarda y se reintenta. */
export class ErrorIntegracion extends Error {}
