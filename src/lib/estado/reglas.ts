/**
 * Las reglas del estado del sistema, sin base ni red: qué estado tiene un
 * servicio a la vista de sus últimas llamadas, cuándo un cambio merece un aviso
 * y cuánto esperar antes de reintentar.
 *
 * Puras y sin «server-only»: las usan la plataforma (`vigilancia.ts`), el vigía
 * que corre aparte (`scripts/vigia.mjs`) y los recorridos, en el mismo proceso.
 */

/**
 * Los cuatro estados. «desactivado» es a propósito: el servicio no está
 * configurado o se apagó, y no es una avería —no abre incidentes ni avisa—.
 */
export type Estado = "operativo" | "degradado" | "no_disponible" | "desactivado";

export const NOMBRE_ESTADO: Record<Estado, string> = {
  operativo: "Operativo",
  degradado: "Degradado",
  no_disponible: "No disponible",
  desactivado: "Desactivado",
};

/** De mejor a peor; «desactivado» no cuenta como peor que nada. */
export const GRAVEDAD: Record<Estado, number> = { desactivado: 0, operativo: 0, degradado: 1, no_disponible: 2 };

/** Fallos seguidos a partir de los que un servicio se da por caído. */
export const FALLOS_CAIDA = 3;

/** Minutos que puede esperar algo en una cola antes de que el servicio cuente como degradado. */
export const MINUTOS_COLA = 30;

/** Horas sin sincronizar a partir de las que lo guardado de un sistema externo se marca como desactualizado. */
export const HORAS_DESACTUALIZADO = 6;

export interface Llamadas {
  configurado: boolean;
  /** Instantes en milisegundos, o null si nunca. */
  ultimoExito: number | null;
  ultimoFallo: number | null;
  fallosSeguidos: number;
  /** Elementos de su cola que ya agotaron los intentos o están en error. */
  errores?: number;
  /** Minutos que lleva esperando lo más viejo de su cola. */
  esperaMasVieja?: number | null;
}

/** El estado de un servicio externo a partir de sus llamadas y de su cola. */
export function estadoPorLlamadas(l: Llamadas): Estado {
  if (!l.configurado) return "desactivado";
  const fallaUltimo = (l.ultimoFallo ?? 0) >= (l.ultimoExito ?? 0) && l.ultimoFallo !== null;
  if (l.fallosSeguidos >= FALLOS_CAIDA && fallaUltimo) return "no_disponible";
  if (l.fallosSeguidos > 0 || (l.errores ?? 0) > 0 || (l.esperaMasVieja ?? 0) > MINUTOS_COLA) return "degradado";
  return "operativo";
}

/**
 * ¿Lo guardado de un sistema externo está desactualizado? Solo si hay algo
 * esperando y la última sincronización buena es vieja: sin nada pendiente, que
 * no haya pasado nada no es estar desactualizado.
 */
export function desactualizado(ultimoExito: number | null, pendientes: number, ahora: number): boolean {
  if (pendientes === 0) return false;
  return ultimoExito === null || ahora - ultimoExito > HORAS_DESACTUALIZADO * 3600e3;
}

/* --------------------------------------------------------------- avisos --- */

export interface Preferencias {
  /** Minutos sin repetir un aviso de caída del mismo servicio. */
  esperaMinutos: number;
}

export interface Anterior {
  estado: Estado;
  /** Si el incidente abierto ya se avisó. */
  incidenteAvisado: boolean;
  /** Último aviso de caída de este servicio (ms), para no repetirlo. */
  ultimoAviso: number | null;
}

export type Aviso = "caida" | "degradado" | "recuperacion";

/**
 * Qué aviso merece un cambio de estado, o ninguno. Se avisa al empeorar —a
 * «no disponible» siempre, a «degradado» para quien lo pida— y al recuperarse
 * un incidente que se avisó. Un servicio que cae una y otra vez dentro de la
 * espera no vuelve a avisar: es el que más ruido haría.
 */
export function avisoPara(anterior: Anterior, nuevo: Estado, ahora: number, p: Preferencias): Aviso | null {
  const antes = GRAVEDAD[anterior.estado];
  const despues = GRAVEDAD[nuevo];
  if (despues === 0) return antes > 0 && anterior.incidenteAvisado ? "recuperacion" : null;
  if (despues <= antes) return null;
  const enEspera = anterior.ultimoAviso !== null && ahora - anterior.ultimoAviso < p.esperaMinutos * 60e3;
  if (enEspera && !(nuevo === "no_disponible" && anterior.estado === "degradado" && anterior.incidenteAvisado)) {
    return null;
  }
  return nuevo === "no_disponible" ? "caida" : "degradado";
}

/** ¿Recibe este destinatario este tipo de aviso? */
export function quiereAviso(
  d: { caidas: number | boolean; degradados: number | boolean; recuperaciones: number | boolean },
  aviso: Aviso | "prueba",
): boolean {
  if (aviso === "prueba") return true;
  if (aviso === "caida") return Boolean(d.caidas);
  if (aviso === "degradado") return Boolean(d.degradados);
  return Boolean(d.recuperaciones);
}

/** Avisos como máximo por destinatario y hora, pase lo que pase. */
export const TOPE_AVISOS_HORA = 12;

/* ---------------------------------------------------------- reintentos --- */

/**
 * Cuándo reintentar algo que falló (minutos desde ahora): 1, 2, 4, 8… hasta seis
 * horas. Reintentar enseguida y a la vez contra un sistema caído no lo arregla y
 * puede tumbarlo más.
 */
export function minutosHastaReintento(intentos: number): number {
  return Math.min(2 ** Math.max(0, intentos - 1), 360);
}

/** El texto de un aviso, igual para correo y WhatsApp. */
export function textoAviso(datos: { aviso: Aviso | "prueba"; servicio: string; detalle: string; sitio: string }): {
  asunto: string;
  cuerpo: string;
  estado: string;
} {
  const estado =
    datos.aviso === "caida" ? "no disponible"
      : datos.aviso === "degradado" ? "degradado"
        : datos.aviso === "recuperacion" ? "recuperado"
          : "prueba";
  const asunto =
    datos.aviso === "prueba"
      ? "Distrisel: aviso de prueba"
      : `Distrisel: ${datos.servicio} ${estado}`;
  const cuerpo =
    datos.aviso === "prueba"
      ? `Este es un aviso de prueba del estado del sistema de Distrisel. Si lo recibe, los avisos llegan.\n\n${datos.sitio}/admin/estado`
      : `${datos.servicio}: ${estado}.\n${datos.detalle}\n\nEstado del sistema: ${datos.sitio}/admin/estado`;
  return { asunto, cuerpo, estado };
}
