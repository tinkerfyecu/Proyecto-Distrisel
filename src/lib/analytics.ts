import "server-only";
import { db } from "./db";

/**
 * Analítica de audiencia del sitio público.
 *
 * Es analítica propia: los datos no salen del servidor de Distrisel y no hay
 * ningún servicio de terceros de por medio. Tampoco hay cookies —la visita se
 * agrupa con un identificador de `sessionStorage` que muere con la pestaña— ni
 * se almacena la IP. Del referente se guarda solo el dominio.
 */

export const FUENTES = ["busqueda", "directo", "referencia", "redes", "campana"] as const;
export type Fuente = (typeof FUENTES)[number];

export const ETIQUETA_FUENTE: Record<Fuente, string> = {
  busqueda: "Buscadores",
  directo: "Directo",
  referencia: "Otros sitios",
  redes: "Redes sociales",
  campana: "Campañas",
};

export const DISPOSITIVOS = ["escritorio", "movil", "tableta"] as const;
export type Dispositivo = (typeof DISPOSITIVOS)[number];

export const ETIQUETA_DISPOSITIVO: Record<Dispositivo, string> = {
  escritorio: "Escritorio",
  movil: "Móvil",
  tableta: "Tableta",
};

/** Dominios que tratamos como buscadores o como redes sociales. */
const BUSCADORES = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|yandex|brave|baidu)\./i;
const REDES =
  /(^|\.)(facebook|instagram|linkedin|twitter|x|t|tiktok|youtube|whatsapp|pinterest|reddit)\.(com|co|me)$/i;

/** Clasifica una visita a partir del dominio de procedencia. */
export function clasificarFuente(
  referrerHost: string | null,
  campana: boolean,
  hostPropio: string | null,
): Fuente {
  if (campana) return "campana";
  if (!referrerHost) return "directo";
  if (hostPropio && referrerHost === hostPropio) return "directo";
  if (BUSCADORES.test(referrerHost)) return "busqueda";
  if (REDES.test(referrerHost)) return "redes";
  return "referencia";
}

/** Familia de dispositivo a partir del user-agent, sin guardarlo. */
export function clasificarDispositivo(userAgent: string | null): Dispositivo {
  const ua = userAgent || "";
  if (/\b(iPad|Tablet)\b/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    return "tableta";
  }
  if (/Mobi|iPhone|iPod|Android.*Mobile|Windows Phone/i.test(ua)) return "movil";
  return "escritorio";
}

/* ------------------------------------------------------------- escritura -- */

const insertarVista = db.prepare(/* sql */ `
  INSERT OR IGNORE INTO page_views
    (view_id, visit_id, path, source, referrer_host, device, user_id, created_at)
  VALUES (@view_id, @visit_id, @path, @source, @referrer_host, @device, @user_id,
          COALESCE(@created_at, datetime('now')))
`);

export function registrarVista(v: {
  viewId: string;
  visitId: string;
  path: string;
  source: Fuente;
  referrerHost: string | null;
  device: Dispositivo;
  userId: number | null;
  createdAt?: string;
}): void {
  insertarVista.run({
    view_id: v.viewId,
    visit_id: v.visitId,
    path: v.path.slice(0, 300),
    source: v.source,
    referrer_host: v.referrerHost ? v.referrerHost.slice(0, 120) : null,
    device: v.device,
    user_id: v.userId,
    created_at: v.createdAt ?? null,
  });
}

/**
 * El navegador avisa cuánto duró la lectura al abandonar la página. Se queda
 * con el valor mayor porque el aviso puede llegar más de una vez (al ocultar la
 * pestaña y otra vez al cerrarla) y el último no siempre es el más largo.
 */
const actualizarDuracion = db.prepare(/* sql */ `
  UPDATE page_views SET duration_ms = MAX(duration_ms, @ms) WHERE view_id = @view_id
`);

/** Tope de media hora: por encima es una pestaña olvidada, no lectura. */
export const DURACION_MAXIMA_MS = 30 * 60 * 1000;

export function registrarDuracion(viewId: string, ms: number): void {
  const acotado = Math.max(0, Math.min(Math.round(ms), DURACION_MAXIMA_MS));
  actualizarDuracion.run({ view_id: viewId, ms: acotado });
}

/* -------------------------------------------------------------- consultas -- */

/** `-N days` en el formato que entiende SQLite. */
const desde = (dias: number) => `-${Math.max(1, Math.round(dias))} days`;

export interface ResumenAnalitica {
  visitas: number;
  vistas: number;
  duracionMediaSeg: number;
  porcentajeUnaPagina: number;
  paginasPorVisita: number;
}

function resumenEntre(inicio: string, fin: string): ResumenAnalitica {
  const fila = db
    .prepare(/* sql */ `
      WITH visitas AS (
        SELECT visit_id,
               COUNT(*)          AS paginas,
               SUM(duration_ms)  AS ms
        FROM page_views
        WHERE created_at >= datetime('now', @inicio)
          AND created_at <  datetime('now', @fin)
        GROUP BY visit_id
      )
      SELECT COUNT(*)                                   AS visitas,
             COALESCE(SUM(paginas), 0)                  AS vistas,
             COALESCE(AVG(ms), 0)                       AS ms_medio,
             COALESCE(SUM(paginas = 1), 0)              AS una_pagina
      FROM visitas
    `)
    .get({ inicio, fin }) as {
    visitas: number; vistas: number; ms_medio: number; una_pagina: number;
  };

  return {
    visitas: fila.visitas,
    vistas: fila.vistas,
    duracionMediaSeg: Math.round(fila.ms_medio / 1000),
    porcentajeUnaPagina: fila.visitas ? Math.round((fila.una_pagina / fila.visitas) * 100) : 0,
    paginasPorVisita: fila.visitas
      ? Math.round((fila.vistas / fila.visitas) * 10) / 10
      : 0,
  };
}

/** Resumen del periodo y el mismo periodo inmediatamente anterior, para comparar. */
export function resumenAnalitica(dias: number): {
  actual: ResumenAnalitica;
  anterior: ResumenAnalitica;
} {
  return {
    actual: resumenEntre(desde(dias), "+0 seconds"),
    anterior: resumenEntre(desde(dias * 2), desde(dias)),
  };
}

export interface PuntoSerie {
  dia: string;
  visitas: number;
  vistas: number;
}

/** Serie diaria completa: los días sin tráfico también aparecen, con cero. */
export function serieDiaria(dias: number): PuntoSerie[] {
  const filas = db
    .prepare(/* sql */ `
      SELECT date(created_at)              AS dia,
             COUNT(DISTINCT visit_id)      AS visitas,
             COUNT(*)                      AS vistas
      FROM page_views
      WHERE created_at >= datetime('now', @inicio)
      GROUP BY dia
    `)
    .all({ inicio: desde(dias) }) as PuntoSerie[];

  const porDia = new Map(filas.map((f) => [f.dia, f]));
  const salida: PuntoSerie[] = [];
  for (let i = dias - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
    salida.push(porDia.get(d) ?? { dia: d, visitas: 0, vistas: 0 });
  }
  return salida;
}

export interface FilaFuente {
  fuente: Fuente;
  visitas: number;
}

export function visitasPorFuente(dias: number): FilaFuente[] {
  const filas = db
    .prepare(/* sql */ `
      SELECT source AS fuente, COUNT(DISTINCT visit_id) AS visitas
      FROM page_views
      WHERE created_at >= datetime('now', @inicio)
      GROUP BY source
      ORDER BY visitas DESC
    `)
    .all({ inicio: desde(dias) }) as FilaFuente[];
  return filas;
}

export interface FilaReferente {
  host: string;
  visitas: number;
}

export function referentes(dias: number, limite = 8): FilaReferente[] {
  return db
    .prepare(/* sql */ `
      SELECT referrer_host AS host, COUNT(DISTINCT visit_id) AS visitas
      FROM page_views
      WHERE created_at >= datetime('now', @inicio) AND referrer_host IS NOT NULL
      GROUP BY referrer_host
      ORDER BY visitas DESC
      LIMIT @limite
    `)
    .all({ inicio: desde(dias), limite }) as FilaReferente[];
}

export interface FilaPagina {
  path: string;
  vistas: number;
  visitas: number;
  segundosMedios: number;
}

export function paginasMasVistas(dias: number, limite = 10): FilaPagina[] {
  const filas = db
    .prepare(/* sql */ `
      SELECT path,
             COUNT(*)                  AS vistas,
             COUNT(DISTINCT visit_id)  AS visitas,
             AVG(NULLIF(duration_ms, 0)) AS ms_medio
      FROM page_views
      WHERE created_at >= datetime('now', @inicio)
      GROUP BY path
      ORDER BY vistas DESC
      LIMIT @limite
    `)
    .all({ inicio: desde(dias), limite }) as (Omit<FilaPagina, "segundosMedios"> & {
    ms_medio: number | null;
  })[];

  return filas.map((f) => ({
    path: f.path,
    vistas: f.vistas,
    visitas: f.visitas,
    segundosMedios: Math.round((f.ms_medio ?? 0) / 1000),
  }));
}

export interface FilaDispositivo {
  dispositivo: Dispositivo;
  visitas: number;
}

export function visitasPorDispositivo(dias: number): FilaDispositivo[] {
  return db
    .prepare(/* sql */ `
      SELECT device AS dispositivo, COUNT(DISTINCT visit_id) AS visitas
      FROM page_views
      WHERE created_at >= datetime('now', @inicio)
      GROUP BY device
      ORDER BY visitas DESC
    `)
    .all({ inicio: desde(dias) }) as FilaDispositivo[];
}

/** ¿Hay algo que mostrar? Sirve para distinguir «sin datos» de «sin tráfico». */
export function hayDatosAnalitica(): boolean {
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM page_views").get() as { n: number };
  return n > 0;
}
