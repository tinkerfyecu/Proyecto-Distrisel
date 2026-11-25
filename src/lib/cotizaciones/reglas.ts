/**
 * Las reglas de las cotizaciones y de los pedidos, sin base de datos: fechas,
 * importes, qué estado puede pasar a cuál y qué impide borrar una cotización.
 *
 * Están aparte para poder probarlas en el mismo proceso que los recorridos
 * (`prueba-cotizaciones-reglas.mjs`), y para que la página y la acción lean la
 * misma regla: si la regla vive en la página, la acción la olvida.
 *
 * Sin «server-only» y sin importar nada del proyecto, por lo mismo.
 */

/* ================================================================ fechas == */

/**
 * Ecuador continental está en UTC−5 todo el año: no hay horario de verano
 * desde 1993. Galápagos va una hora por detrás, pero Distrisel opera desde
 * Guayaquil y es su calendario el que cuenta para la validez.
 */
export const DESFASE_ECUADOR_HORAS = -5;
const DESFASE_MS = DESFASE_ECUADOR_HORAS * 60 * 60 * 1000;
const DIA_MS = 24 * 60 * 60 * 1000;

/** Días naturales que se puede recuperar una cotización vencida antes de borrarla. */
export const DIAS_RECUPERACION = 7;
/** Validez por defecto de una oferta: tres días naturales, sin contar el de emisión. */
export const DIAS_VALIDEZ_POR_DEFECTO = 3;

/** «YYYY-MM-DD HH:MM:SS» en UTC, que es como guarda las fechas SQLite. */
export function aSqlite(d: Date): string {
  return d.toISOString().slice(0, 19).replace("T", " ");
}

export function deSqlite(s: string): Date {
  return new Date(`${s.replace(" ", "T")}Z`);
}

/** La fecha del calendario de Guayaquil (YYYY-MM-DD) en ese instante. */
export function fechaEcuador(d: Date): string {
  return new Date(d.getTime() + DESFASE_MS).toISOString().slice(0, 10);
}

/** El último segundo del día `fecha` (YYYY-MM-DD) en Guayaquil, como instante. */
export function finDelDiaEcuador(fecha: string): Date {
  // 23:59:59 en Guayaquil son las 04:59:59 del día siguiente en UTC.
  return new Date(Date.parse(`${fecha}T23:59:59Z`) - DESFASE_MS);
}

export function sumarDiasAFecha(fecha: string, dias: number): string {
  return new Date(Date.parse(`${fecha}T12:00:00Z`) + dias * DIA_MS).toISOString().slice(0, 10);
}

/**
 * Hasta cuándo vale una oferta emitida en `emision`: `dias` días naturales sin
 * contar el de emisión, hasta el final del último en Guayaquil. Emitida el 18
 * con tres días, vale hasta el 21 a las 23:59:59.
 */
export function venceEl(emision: Date, dias = DIAS_VALIDEZ_POR_DEFECTO): string {
  const ultimo = sumarDiasAFecha(fechaEcuador(emision), Math.max(1, Math.floor(dias)));
  return aSqlite(finDelDiaEcuador(ultimo));
}

/**
 * Desde cuándo se puede borrar una cotización que venció en `vence`: siete días
 * naturales completos después. Si venció el 10 al final del día, se puede
 * recuperar del 11 al 17, y se puede borrar a partir del final del 17.
 *
 * Se cuenta desde el vencimiento oficial, nunca desde la última vez que alguien
 * la miró.
 */
export function borrarDesdeTrasVencer(vence: string): string {
  return aSqlite(new Date(deSqlite(vence).getTime() + DIAS_RECUPERACION * DIA_MS));
}

/**
 * El plazo de borrado de una cotización rechazada o cerrada: el que daría su
 * vencimiento, o siete días desde hoy si ese ya pasó (o no hay oferta). Un
 * rechazo antes de vencer no la borra antes de tiempo.
 */
export function borrarDesdeAlCerrar(vence: string | null, ahora: Date): string {
  const desdeHoy = aSqlite(new Date(ahora.getTime() + DIAS_RECUPERACION * DIA_MS));
  if (!vence) return desdeHoy;
  const segunVence = borrarDesdeTrasVencer(vence);
  return segunVence > desdeHoy ? segunVence : desdeHoy;
}

/**
 * Cuando se levanta una protección (Distrisel respondió, se liberó una
 * retención) y el plazo de borrado ya había pasado mientras estaba protegida, no
 * se borra al instante: se da otra semana completa de recuperación desde ese
 * momento. Lo que nunca se hace es devolverle la validez al precio.
 */
export function plazoTrasProteccion(borrarDesde: string | null, ahora: Date): string | null {
  if (!borrarDesde) return null;
  const ahoraSql = aSqlite(ahora);
  if (borrarDesde > ahoraSql) return borrarDesde;
  return aSqlite(new Date(ahora.getTime() + DIAS_RECUPERACION * DIA_MS));
}

/** El plazo de respuesta de Distrisel a partir de ahora. */
export function respuestaDebidaEl(ahora: Date, horas: number): string {
  return aSqlite(new Date(ahora.getTime() + Math.max(1, horas) * 60 * 60 * 1000));
}

/* =============================================================== importes == */

export interface Importes {
  subtotal: number;
  cargoEntrega: number;
  impuestos: number;
  total: number;
}

/**
 * Los importes de una oferta a partir de lo que escribe el personal. Se calcula
 * con enteros —diezmilésimas de dólar por galón, milésimas de galón, centavos—
 * para que 1 234,5 galones a 2,4567 no acaben en 3032,7 y pico por un error de
 * coma flotante. Redondeo al centavo, la mitad hacia arriba.
 *
 * El impuesto se aplica al subtotal más el cargo de entrega. Es una
 * suposición que tiene que confirmar contabilidad (README, «Antes de publicar»).
 */
export function calcularImportes(datos: {
  cantidad: number;
  precioUnitario: number;
  cargoEntrega?: number;
  impuestoPorcentaje?: number;
}): Importes {
  const precio = BigInt(Math.round(datos.precioUnitario * 10000)); // 1e-4 USD
  const cantidad = BigInt(Math.round(datos.cantidad * 1000)); // 1e-3 unidades
  // precio × cantidad está en 1e-7 USD; a centavos se divide por 1e5.
  const subtotalCent = (precio * cantidad + 50000n) / 100000n;
  const cargoCent = BigInt(Math.round((datos.cargoEntrega ?? 0) * 100));
  const porcentaje = BigInt(Math.round((datos.impuestoPorcentaje ?? 0) * 100)); // 1e-2 %
  const base = subtotalCent + cargoCent;
  const impuestosCent = (base * porcentaje + 5000n) / 10000n;
  const total = base + impuestosCent;
  return {
    subtotal: Number(subtotalCent) / 100,
    cargoEntrega: Number(cargoCent) / 100,
    impuestos: Number(impuestosCent) / 100,
    total: Number(total) / 100,
  };
}

/* ============================================================== estados == */

export type EstadoCotizacion =
  | "recibida"
  | "en_revision"
  | "preparando"
  | "cotizada"
  | "cambios_solicitados"
  | "revisada"
  | "aceptada_registro"
  | "aceptada_aprobacion"
  | "aceptada"
  | "rechazada"
  | "vencida"
  | "reabierta"
  | "cerrada"
  | "convertida";

export const ESTADO_COTIZACION: Record<EstadoCotizacion, { nombre: string; explicacion: string }> = {
  recibida: { nombre: "Solicitud recibida", explicacion: "La solicitud llegó; nadie la ha revisado todavía." },
  en_revision: { nombre: "En revisión", explicacion: "Un ejecutivo de Distrisel está revisando la solicitud." },
  preparando: { nombre: "Preparando cotización", explicacion: "Se están preparando las condiciones comerciales." },
  cotizada: { nombre: "Cotizada", explicacion: "Hay una oferta vigente esperando su respuesta." },
  cambios_solicitados: {
    nombre: "Cambios solicitados",
    explicacion: "Se pidieron cambios y la respuesta es de Distrisel.",
  },
  revisada: { nombre: "Revisada", explicacion: "Distrisel emitió una versión nueva de la oferta." },
  aceptada_registro: {
    nombre: "Aceptada — requiere registro",
    explicacion: "La oferta se aceptó con condiciones: falta crear la cuenta de cliente.",
  },
  aceptada_aprobacion: {
    nombre: "Aceptada — cuenta en aprobación",
    explicacion: "La oferta se aceptó con condiciones: falta que Distrisel apruebe la cuenta.",
  },
  aceptada: {
    nombre: "Aceptada",
    explicacion: "La oferta vigente está aceptada. Distrisel crea el pedido aparte; aceptar no lo crea.",
  },
  rechazada: { nombre: "Rechazada", explicacion: "La oferta se rechazó." },
  vencida: { nombre: "Vencida", explicacion: "La validez del precio terminó. No se puede aceptar ese precio." },
  reabierta: {
    nombre: "Reabierta",
    explicacion: "Distrisel la recuperó y está revalidando el precio para emitir una oferta nueva.",
  },
  cerrada: { nombre: "Cerrada sin venta", explicacion: "La oportunidad terminó sin venta." },
  convertida: { nombre: "Convertida en pedido", explicacion: "Distrisel creó un pedido a partir de ella." },
};

/** Estados con una oferta que el cliente puede aceptar, si sigue vigente. */
export const ACEPTABLES: readonly EstadoCotizacion[] = ["cotizada", "revisada", "cambios_solicitados"];
/** Estados en los que el cliente puede pedir cambios. Vencida incluida: puede pedir una oferta nueva. */
export const NEGOCIABLES: readonly EstadoCotizacion[] = ["cotizada", "revisada", "cambios_solicitados", "vencida"];
/** Estados que el cliente puede rechazar o retirar. */
export const RECHAZABLES: readonly EstadoCotizacion[] = [
  "cotizada", "revisada", "cambios_solicitados", "aceptada_registro", "aceptada_aprobacion", "aceptada",
];
/** Estados en los que Distrisel puede emitir una versión nueva sin reabrir. */
export const EMITIBLES: readonly EstadoCotizacion[] = [
  "recibida", "en_revision", "preparando", "cotizada", "cambios_solicitados", "revisada",
  "reabierta", "aceptada_registro", "aceptada_aprobacion", "aceptada",
];
/** Estados de los que se puede recuperar —reabrir— dentro del plazo. */
export const RECUPERABLES: readonly EstadoCotizacion[] = ["vencida", "rechazada", "cerrada"];
/** Los que ya no esperan nada de nadie. */
export const TERMINADOS: readonly EstadoCotizacion[] = ["rechazada", "vencida", "cerrada", "convertida"];

/** Lo que una persona puede intentar hacer con la cotización. */
export type AccionCotizacion =
  | "aceptar"
  | "pedir_cambios"
  | "rechazar"
  | "emitir"
  | "reabrir"
  | "cerrar"
  | "crear_pedido";

/**
 * ¿Se puede hacer esto en este estado? Las acciones lo preguntan aquí antes de
 * tocar nada, y las páginas, para enseñar o no el botón.
 */
export function permitido(
  accion: AccionCotizacion,
  c: { estado: EstadoCotizacion; borrar_desde: string | null; protegida?: boolean },
  ahora: Date = new Date(),
): boolean {
  switch (accion) {
    case "aceptar":
      return ACEPTABLES.includes(c.estado);
    case "pedir_cambios":
      return NEGOCIABLES.includes(c.estado);
    case "rechazar":
      return RECHAZABLES.includes(c.estado);
    case "emitir":
      return EMITIBLES.includes(c.estado);
    case "reabrir":
      // Dentro de la semana de recuperación, o fuera de ella si algo la protege
      // (una retención): pasado el plazo y sin protección está para borrarse.
      return RECUPERABLES.includes(c.estado) &&
        (Boolean(c.protegida) || (c.borrar_desde != null && c.borrar_desde > aSqlite(ahora)));
    case "cerrar":
      return c.estado !== "convertida" && c.estado !== "cerrada";
    case "crear_pedido":
      return c.estado === "aceptada";
  }
}

/** ¿Está vigente la oferta de esta versión en este instante? */
export function vigente(version: { vence_el: string } | null | undefined, ahora: Date = new Date()): boolean {
  return Boolean(version) && version!.vence_el > aSqlite(ahora);
}

/* ============================================================ protección == */

export interface DatosProteccion {
  estado: EstadoCotizacion;
  respuesta_debida_el: string | null;
  retenciones_activas: number;
  /** Estado de la cuenta dueña o de la que pidió vincularla, si la hay. */
  cuenta_en_revision: boolean;
  pedido_id: number | null;
}

/**
 * Por qué no se puede borrar una cotización. Vacío: nada la protege.
 *
 * Proteger el pedido no es proteger el precio: una cotización puede estar
 * vencida —su precio ya no vale— y a la vez a salvo del borrado porque
 * Distrisel le debe una respuesta.
 */
export function motivosDeProteccion(c: DatosProteccion): string[] {
  const motivos: string[] = [];
  if (c.pedido_id || c.estado === "convertida") motivos.push("Tiene un pedido: se conserva con él.");
  if (c.respuesta_debida_el) motivos.push("Distrisel debe una respuesta.");
  if (c.retenciones_activas > 0) motivos.push("Tiene una retención extraordinaria activa.");
  if (c.cuenta_en_revision) motivos.push("La cuenta del cliente está en revisión.");
  if (c.estado === "reabierta") motivos.push("Está en recuperación.");
  return motivos;
}

/**
 * ¿Se puede borrar ya? Lo decide el plazo y que nada la proteja. Lo que nunca
 * recibió una oferta no tiene plazo: no se descarta mientras se le deba una
 * respuesta, y solo entra en el plazo si alguien de Distrisel la cierra.
 */
export function borrable(
  c: DatosProteccion & { borrar_desde: string | null },
  ahora: Date = new Date(),
): boolean {
  if (!c.borrar_desde || c.borrar_desde > aSqlite(ahora)) return false;
  return motivosDeProteccion(c).length === 0;
}

/* ================================================================ pedidos == */

export type EtapaPedido =
  | "pendiente_confirmacion"
  | "cambios_pendientes"
  | "confirmado"
  | "en_preparacion"
  | "vehiculo_asignado"
  | "en_camino"
  | "entregado"
  | "fallido"
  | "reprogramado"
  | "cancelado"
  | "rechazado";

export const ETAPA_PEDIDO: Record<EtapaPedido, { nombre: string; explicacion: string }> = {
  pendiente_confirmacion: {
    nombre: "Pendiente de confirmación",
    explicacion: "Distrisel revisa la viabilidad antes de confirmar el pedido.",
  },
  cambios_pendientes: {
    nombre: "Cambios por aprobar",
    explicacion: "Hay un precio o unas condiciones que el cliente tiene que aprobar.",
  },
  confirmado: { nombre: "Confirmado", explicacion: "El pedido está confirmado." },
  en_preparacion: { nombre: "En preparación", explicacion: "Se está preparando el despacho." },
  vehiculo_asignado: { nombre: "Vehículo asignado", explicacion: "Hay un vehículo asignado al despacho." },
  en_camino: { nombre: "En camino", explicacion: "El despacho salió hacia el punto de entrega." },
  entregado: { nombre: "Entregado", explicacion: "El combustible se entregó." },
  fallido: { nombre: "Entrega fallida", explicacion: "La entrega no se pudo completar." },
  reprogramado: { nombre: "Reprogramado", explicacion: "La entrega se reprogramó y se vuelve a preparar." },
  cancelado: { nombre: "Cancelado", explicacion: "El pedido se canceló." },
  rechazado: { nombre: "Rechazado", explicacion: "Distrisel no pudo aceptar el pedido." },
};

/** El camino normal de un despacho, en orden. */
export const CAMINO: readonly EtapaPedido[] = [
  "confirmado", "en_preparacion", "vehiculo_asignado", "en_camino", "entregado",
];

/** Lo que se puede pasar a otra etapa sin que sea una corrección. */
const SALIDAS: Record<EtapaPedido, readonly EtapaPedido[]> = {
  pendiente_confirmacion: ["confirmado", "en_preparacion", "vehiculo_asignado", "en_camino", "entregado", "cambios_pendientes", "rechazado", "cancelado"],
  // De aquí se sale cuando el cliente aprueba el precio (o el personal registra
  // que lo aprobó), no moviendo el selector: hacerlo a mano es una corrección.
  cambios_pendientes: ["rechazado", "cancelado"],
  confirmado: ["en_preparacion", "vehiculo_asignado", "en_camino", "entregado", "cancelado"],
  en_preparacion: ["vehiculo_asignado", "en_camino", "entregado", "cancelado"],
  vehiculo_asignado: ["en_camino", "entregado", "cancelado"],
  en_camino: ["entregado", "fallido"],
  fallido: ["reprogramado", "cancelado"],
  reprogramado: ["en_preparacion", "vehiculo_asignado", "en_camino", "entregado", "cancelado"],
  entregado: [],
  cancelado: [],
  rechazado: [],
};

/**
 * Cómo es un cambio de etapa: normal, una corrección (hacia atrás o fuera del
 * camino, que exige un motivo y queda marcada) o imposible.
 */
export function tipoDeCambio(desde: EtapaPedido, hacia: EtapaPedido): "normal" | "correccion" | "igual" {
  if (desde === hacia) return "igual";
  return SALIDAS[desde].includes(hacia) ? "normal" : "correccion";
}

/** Etapas a las que solo se llega con el precio aprobado por el cliente. */
export function exigePrecioAprobado(etapa: EtapaPedido): boolean {
  return !["pendiente_confirmacion", "cambios_pendientes", "cancelado", "rechazado"].includes(etapa);
}

/** Etapas en las que el precio todavía se puede cambiar. */
export function precioEditable(etapa: EtapaPedido): boolean {
  return etapa === "pendiente_confirmacion" || etapa === "cambios_pendientes";
}

/** Hasta dónde el cliente puede pedir que se cancele: antes de que salga. */
export function cancelacionSolicitable(etapa: EtapaPedido): boolean {
  return ["confirmado", "en_preparacion", "vehiculo_asignado", "reprogramado"].includes(etapa);
}

/** Antes de confirmar, el cliente cancela por sí mismo: todavía no hay pedido en firme. */
export function cancelableDirecto(etapa: EtapaPedido): boolean {
  return etapa === "pendiente_confirmacion" || etapa === "cambios_pendientes";
}

/**
 * El estado de siempre (`orders.status`) que corresponde a una etapa. Lo leen la
 * analítica, los paneles y la facturación, que no saben de etapas: «despachado»
 * sigue siendo lo que factura.
 */
export function estadoDeEtapa(
  etapa: EtapaPedido,
  tienePrecio: boolean,
): "pendiente" | "cotizado" | "confirmado" | "despachado" | "entregado" | "cancelado" {
  switch (etapa) {
    case "pendiente_confirmacion":
    case "cambios_pendientes":
      return tienePrecio ? "cotizado" : "pendiente";
    case "confirmado":
    case "en_preparacion":
    case "vehiculo_asignado":
    case "reprogramado":
      return "confirmado";
    case "en_camino":
    case "fallido":
      return "despachado";
    case "entregado":
      return "entregado";
    default:
      return "cancelado";
  }
}

/** La etapa de una fila antigua que no la tiene. */
export function etapaDeEstado(status: string): EtapaPedido {
  switch (status) {
    case "confirmado":
      return "confirmado";
    case "despachado":
      return "en_camino";
    case "entregado":
      return "entregado";
    case "cancelado":
      return "cancelado";
    default:
      return "pendiente_confirmacion";
  }
}

/** Los pasos del seguimiento, con cuáles ya pasaron. Solo con lo registrado. */
export function progresoDe(etapa: EtapaPedido): { etapa: EtapaPedido; hecho: boolean; actual: boolean }[] {
  const pos = etapa === "reprogramado" ? CAMINO.indexOf("en_preparacion")
    : etapa === "fallido" ? CAMINO.indexOf("en_camino")
    : CAMINO.indexOf(etapa);
  return CAMINO.map((e, i) => ({ etapa: e, hecho: pos >= 0 && i <= pos, actual: i === pos }));
}
