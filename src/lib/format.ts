import type { OrderStatus, TicketPriority, TicketStatus } from "./types";

/**
 * Formateo con configuración regional fija (es-EC / America/Guayaquil) para
 * que el servidor y el navegador produzcan exactamente la misma cadena y no
 * haya discrepancias de hidratación.
 */

const TZ = "America/Guayaquil";

/**
 * Fijar idioma y zona no basta: Node y Chromium traen tablas de idioma
 * distintas, y Node escribe «p.\u00a0m.» con un espacio duro donde Chromium
 * pone uno normal. Se ve igual, pero React compara el texto letra a letra y
 * cada página con una hora pintada en un componente de cliente fallaba al
 * hidratarse. Todo lo que sale de Intl pasa por aquí.
 */
function espaciosNormales(texto: string): string {
  return texto.replace(/[\u00a0\u202f]/g, " ");
}

/** SQLite guarda `YYYY-MM-DD HH:MM:SS` en UTC. */
function toDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const iso = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDate(value: string | null | undefined): string {
  const d = toDate(value);
  if (!d) return "—";
  return espaciosNormales(new Intl.DateTimeFormat("es-EC", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: TZ,
  }).format(d));
}

export function formatDateTime(value: string | null | undefined): string {
  const d = toDate(value);
  if (!d) return "—";
  return espaciosNormales(new Intl.DateTimeFormat("es-EC", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TZ,
  }).format(d));
}

/** «hace 3 h», «hace 2 días» — para listas de actividad. */
export function relativeTime(value: string | null | undefined): string {
  const d = toDate(value);
  if (!d) return "—";
  const seconds = Math.round((Date.now() - d.getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat("es-EC", { numeric: "auto" });
  const steps: [number, Intl.RelativeTimeFormatUnit][] = [
    [60, "second"],
    [3600, "minute"],
    [86400, "hour"],
    [604800, "day"],
    [2629800, "week"],
    [31557600, "month"],
  ];
  let prev = 1;
  for (const [limit, unit] of steps) {
    if (Math.abs(seconds) < limit) {
      return espaciosNormales(rtf.format(-Math.round(seconds / prev), unit));
    }
    prev = limit;
  }
  return espaciosNormales(rtf.format(-Math.round(seconds / 31557600), "year"));
}

/** Duración de lectura en palabras: «45 s», «2 min 10 s». */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "—";
  const total = Math.round(seconds);
  if (total < 60) return `${total} s`;
  const m = Math.floor(total / 60);
  const s = total % 60;
  return s ? `${m} min ${s} s` : `${m} min`;
}

export function formatNumber(value: number | null | undefined): string {
  if (value == null) return "—";
  return espaciosNormales(new Intl.NumberFormat("es-EC").format(value));
}

export function formatMoney(value: number | null | undefined): string {
  if (value == null) return "Por cotizar";
  return espaciosNormales(new Intl.NumberFormat("es-EC", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(value));
}

/* ------------------------------------------------- colores de las insignias */

/** Clases Tailwind para la insignia de estado de un ticket. */
export function ticketStatusClasses(status: TicketStatus): string {
  const map: Record<TicketStatus, string> = {
    abierto:
      "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/30",
    en_progreso:
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30",
    esperando_cliente:
      "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/10 dark:text-purple-300 dark:border-purple-500/30",
    resuelto:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30",
    cerrado:
      "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-500/10 dark:text-slate-300 dark:border-slate-500/30",
  };
  return map[status] ?? map.abierto;
}

export function priorityClasses(priority: TicketPriority): string {
  const map: Record<TicketPriority, string> = {
    baja: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-500/10 dark:text-slate-300 dark:border-slate-500/30",
    media:
      "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/30",
    alta: "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/10 dark:text-orange-300 dark:border-orange-500/30",
    urgente:
      "bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30",
  };
  return map[priority] ?? map.media;
}

export function orderStatusClasses(status: OrderStatus): string {
  const map: Record<OrderStatus, string> = {
    pendiente:
      "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-500/10 dark:text-slate-300 dark:border-slate-500/30",
    cotizado:
      "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/30",
    confirmado:
      "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/30",
    despachado:
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30",
    entregado:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30",
    cancelado:
      "bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30",
  };
  return map[status] ?? map.pendiente;
}

/**
 * Plural de la unidad de venta. «galón» pierde la tilde al pluralizar
 * («galones»), así que no basta con añadir la terminación.
 */
export function unitPlural(unit: string): string {
  if (unit.endsWith("ón")) return `${unit.slice(0, -2)}ones`;
  if (/[aeiouáéíóú]$/i.test(unit)) return `${unit}s`;
  return `${unit}es`;
}

/** «1 galón» / «8.000 galones». */
export function formatQuantity(value: number, unit: string): string {
  return `${formatNumber(value)} ${value === 1 ? unit : unitPlural(unit)}`;
}

/** Iniciales para los avatares circulares. */
export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

/**
 * Convierte un teléfono como se escribe en Ecuador —«(04) 244 0380 / (04) 234
 * 3168», «099 795 9852»— en el enlace que marca el teléfono del visitante.
 *
 * Tres cosas que hay que resolver y por eso no vale con quitar los espacios:
 * cuando hay dos números separados por barra se marca el primero, que es el
 * principal; el cero inicial es de marcación nacional y se cae al anteponer el
 * código de país; y si el número ya viene en formato internacional se respeta.
 *
 * Va aquí y no escrito a mano en cada plantilla porque el teléfono se edita
 * desde `/admin/ajustes`: escrito a mano, cambiar el número en el panel
 * cambiaba lo que se lee pero seguía marcando el anterior.
 */
export function telHref(numero: string | null | undefined, pais = "593"): string {
  const primero = (numero ?? "").split("/")[0];
  const internacional = primero.trim().startsWith("+");
  const digitos = primero.replace(/\D/g, "");
  if (!digitos) return "";
  if (internacional) return `tel:+${digitos}`;
  return `tel:+${pais}${digitos.replace(/^0+/, "")}`;
}

/** Un precio por unidad: hasta cuatro decimales, que es como se cotiza el galón. */
export function formatPrecioUnitario(value: number | null | undefined): string {
  if (value == null) return "Por cotizar";
  return espaciosNormales(new Intl.NumberFormat("es-EC", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(value));
}
