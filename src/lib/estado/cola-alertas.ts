/**
 * El estado guardado de cada servicio, sus incidentes y la cola de avisos.
 *
 * Recibe la conexión a la base en vez de importarla: lo usan la plataforma
 * (`vigilancia.ts`, con la de `db.ts`) y el vigía (`scripts/vigia.mjs`, con la
 * suya), y los dos tienen que llevar los incidentes y los avisos con las mismas
 * reglas. Sin «server-only» e importando con «.ts», para que Node lo cargue sin
 * compilar.
 *
 * Contra los duplicados y el ruido, cuatro cosas:
 *  · cada aviso tiene una clave única (incidente, tipo, canal, destinatario) y
 *    se mete con INSERT OR IGNORE: repetir la pasada no lo repite;
 *  · un servicio que cae otra vez dentro de la espera no vuelve a avisar
 *    (`avisoPara()`, en reglas.ts);
 *  · nadie recibe más de TOPE_AVISOS_HORA por hora;
 *  · un aviso se toma antes de enviarlo (UPDATE … WHERE estado pendiente): si la
 *    plataforma y el vigía lo ven a la vez, solo uno lo manda.
 *
 * Si un WhatsApp no sale, el mismo aviso va por correo a esa persona —con la
 * misma clave que tendría su correo, así que si ya lo tenía no se repite— y el
 * WhatsApp no se reintenta más: el aviso ya llegó. Uno incierto tampoco se
 * reintenta: podría llegar dos veces.
 */
import {
  avisoPara,
  GRAVEDAD,
  minutosHastaReintento,
  quiereAviso,
  textoAviso,
  TOPE_AVISOS_HORA,
  type Aviso,
  type Estado,
} from "./reglas.ts";
import { enviarPeticion, peticionCorreo, peticionWhatsappAlerta, type ConfigAlertas } from "./envio-alertas.ts";
import { enviarWhatsapp } from "../whatsapp/cliente.ts";

interface Sentencia {
  get(...p: unknown[]): unknown;
  all(...p: unknown[]): unknown[];
  run(...p: unknown[]): { changes: number; lastInsertRowid: number | bigint };
}
export interface BaseDatos {
  prepare(sql: string): Sentencia;
  transaction<T>(fn: () => T): () => T;
}

export interface FilaServicio {
  servicio: string;
  estado: Estado;
  desde: string;
  detalle: string | null;
  ultimo_exito: string | null;
  ultimo_fallo: string | null;
  fallos_seguidos: number;
  ultimo_error: string | null;
  incidente_id: number | null;
  ultimo_aviso: string | null;
  comprobado: string | null;
}

export interface Incidente {
  id: number;
  servicio: string;
  nombre: string;
  estado: Estado;
  inicio: string;
  fin: string | null;
  detalle: string | null;
  avisado: number;
  avisado_fin: number;
}

export interface Destinatario {
  id: number;
  nombre: string;
  correo: string | null;
  telefono: string | null;
  por_correo: number;
  por_whatsapp: number;
  caidas: number;
  degradados: number;
  recuperaciones: number;
  activo: number;
  whatsapp_consentido_el?: string | null;
}

/** Milisegundos de una fecha de SQLite («AAAA-MM-DD HH:MM:SS», UTC). */
export const msDe = (t: string | null | undefined): number | null =>
  t ? Date.parse(t.replace(" ", "T") + "Z") : null;

/** Un error para guardar: corto y en una línea. Lo escribe nuestro código, no el proveedor. */
const recortar = (t: string | null | undefined) => (t ? t.replace(/\s+/g, " ").slice(0, 300) : null);

/* ----------------------------------------------------------- llamadas --- */

/** Anota cómo fue una llamada a un servicio externo. Un solo UPSERT: barato en cada envío. */
export function anotarLlamada(db: BaseDatos, servicio: string, ok: boolean, error?: string | null): void {
  if (ok) {
    db.prepare(
      `INSERT INTO servicios_estado (servicio, ultimo_exito, fallos_seguidos) VALUES (?, datetime('now'), 0)
       ON CONFLICT(servicio) DO UPDATE SET ultimo_exito = datetime('now'), fallos_seguidos = 0`,
    ).run(servicio);
  } else {
    db.prepare(
      `INSERT INTO servicios_estado (servicio, ultimo_fallo, fallos_seguidos, ultimo_error) VALUES (?, datetime('now'), 1, ?)
       ON CONFLICT(servicio) DO UPDATE SET ultimo_fallo = datetime('now'), fallos_seguidos = fallos_seguidos + 1,
         ultimo_error = excluded.ultimo_error`,
    ).run(servicio, recortar(error) ?? "sin detalle");
  }
}

export function filaServicio(db: BaseDatos, servicio: string): FilaServicio | null {
  return (db.prepare("SELECT * FROM servicios_estado WHERE servicio = ?").get(servicio) as FilaServicio | undefined) ?? null;
}

/* ------------------------------------------------- estado e incidentes --- */

export interface Observacion {
  servicio: string;
  nombre: string;
  estado: Estado;
  detalle: string;
  /** Si puede abrir incidentes y avisar. Lo meramente informativo, no. */
  avisable: boolean;
}

export interface OpcionesEstado {
  esperaMinutos: number;
  ahora?: number;
}

/**
 * Guarda el estado de un servicio, abre o cierra su incidente y, si el cambio lo
 * merece, encola los avisos. Devuelve el aviso que tocó, o null.
 */
export function aplicarEstado(db: BaseDatos, o: Observacion, opciones: OpcionesEstado, config: ConfigAlertas): Aviso | null {
  const ahora = opciones.ahora ?? Date.now();
  return db.transaction(() => {
    const fila = filaServicio(db, o.servicio);
    const incidente = fila?.incidente_id
      ? ((db.prepare("SELECT * FROM incidentes WHERE id = ?").get(fila.incidente_id) as Incidente | undefined) ?? null)
      : null;
    const anterior: Estado = fila?.estado ?? "desactivado";
    const aviso = o.avisable
      ? avisoPara(
          { estado: anterior, incidenteAvisado: Boolean(incidente?.avisado), ultimoAviso: msDe(fila?.ultimo_aviso) },
          o.estado,
          ahora,
          { esperaMinutos: opciones.esperaMinutos },
        )
      : null;

    db.prepare(
      `INSERT INTO servicios_estado (servicio, estado, desde, detalle, comprobado) VALUES (?, ?, datetime('now'), ?, datetime('now'))
       ON CONFLICT(servicio) DO UPDATE SET
         desde = CASE WHEN servicios_estado.estado = excluded.estado THEN servicios_estado.desde ELSE datetime('now') END,
         estado = excluded.estado, detalle = excluded.detalle, comprobado = datetime('now')`,
    ).run(o.servicio, o.estado, recortar(o.detalle));

    // Los incidentes: se abren al empeorar, suben de grado y se cierran al volver.
    let incidenteId = incidente?.id ?? null;
    if (o.avisable && GRAVEDAD[o.estado] > 0) {
      if (!incidente) {
        incidenteId = Number(
          db.prepare("INSERT INTO incidentes (servicio, nombre, estado, detalle) VALUES (?, ?, ?, ?)")
            .run(o.servicio, o.nombre, o.estado, recortar(o.detalle)).lastInsertRowid,
        );
        db.prepare("UPDATE servicios_estado SET incidente_id = ? WHERE servicio = ?").run(incidenteId, o.servicio);
      } else if (GRAVEDAD[o.estado] > GRAVEDAD[incidente.estado]) {
        db.prepare("UPDATE incidentes SET estado = ?, detalle = ? WHERE id = ?").run(o.estado, recortar(o.detalle), incidente.id);
      }
    } else if (incidente) {
      db.prepare("UPDATE incidentes SET fin = datetime('now') WHERE id = ?").run(incidente.id);
      db.prepare("UPDATE servicios_estado SET incidente_id = NULL WHERE servicio = ?").run(o.servicio);
    }

    if (aviso && incidenteId) {
      // Un aviso de que falla el correo no va por correo, ni el de WhatsApp por WhatsApp.
      const excluir = aviso === "recuperacion" ? null : o.servicio === "correo" ? "correo" : o.servicio === "whatsapp" ? "whatsapp" : null;
      encolarAvisos(db, { aviso, incidenteId, nombre: o.nombre, detalle: o.detalle, excluir }, config);
      // Avisado aunque no haya destinatarios: quien llama lo pone además en la
      // campana de los administradores, y así la recuperación también se avisa.
      if (aviso === "recuperacion") {
        db.prepare("UPDATE incidentes SET avisado_fin = 1 WHERE id = ?").run(incidenteId);
      } else {
        db.prepare("UPDATE incidentes SET avisado = 1 WHERE id = ?").run(incidenteId);
        db.prepare("UPDATE servicios_estado SET ultimo_aviso = datetime('now') WHERE servicio = ?").run(o.servicio);
      }
    }
    return aviso;
  })();
}

export function incidentesRecientes(db: BaseDatos, limite = 50): Incidente[] {
  return db.prepare("SELECT * FROM incidentes ORDER BY id DESC LIMIT ?").all(limite) as Incidente[];
}

/* ------------------------------------------------------------- avisos --- */

export function destinatarios(db: BaseDatos, soloActivos = false): Destinatario[] {
  return db
    .prepare(`SELECT * FROM alertas_destinatarios ${soloActivos ? "WHERE activo = 1" : ""} ORDER BY nombre`)
    .all() as Destinatario[];
}

/**
 * Encola un aviso para cada destinatario que lo quiere, por cada canal que tiene
 * y está configurado. Devuelve cuántos entraron (los repetidos no entran).
 */
export function encolarAvisos(
  db: BaseDatos,
  a: { aviso: Aviso | "prueba"; incidenteId: number | null; nombre: string; detalle: string; excluir: "correo" | "whatsapp" | null; prueba?: string },
  config: ConfigAlertas,
): number {
  let n = 0;
  const meter = db.prepare(
    `INSERT OR IGNORE INTO alertas_envios (clave, destinatario_id, incidente_id, canal, aviso, servicio, detalle)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const supoDelIncidente = db.prepare(
    "SELECT 1 FROM alertas_envios WHERE incidente_id = ? AND destinatario_id = ? AND aviso IN ('caida','degradado') LIMIT 1",
  );
  for (const d of destinatarios(db, true)) {
    if (!quiereAviso(d, a.aviso)) continue;
    // La recuperación, solo a quien supo de la caída: a quien no pidió los
    // degradados, un «ya se recuperó» de algo que nunca supo es ruido.
    if (a.aviso === "recuperacion" && !supoDelIncidente.get(a.incidenteId, d.id)) continue;
    const enLaHora = (
      db.prepare("SELECT COUNT(*) AS n FROM alertas_envios WHERE destinatario_id = ? AND creado > datetime('now', '-1 hour')")
        .get(d.id) as { n: number }
    ).n;
    if (enLaHora >= TOPE_AVISOS_HORA) continue;
    const canales: ("correo" | "whatsapp")[] = [];
    if (d.por_correo && d.correo && config.correo && a.excluir !== "correo") canales.push("correo");
    if (d.por_whatsapp && d.telefono && d.whatsapp_consentido_el && config.whatsapp && a.excluir !== "whatsapp") canales.push("whatsapp");
    for (const canal of canales) {
      const clave = a.aviso === "prueba"
        ? `prueba:${a.prueba}:${canal}:${d.id}`
        : `${a.aviso}:${a.incidenteId}:${canal}:${d.id}`;
      n += meter.run(clave, d.id, a.incidenteId, canal, a.aviso, a.nombre, recortar(a.detalle)).changes;
    }
  }
  return n;
}

const MAX_INTENTOS_AVISO = 5;

/**
 * El correo que sustituye a un WhatsApp que no salió. Devuelve si esa persona
 * tiene (o ya tenía) el aviso por correo.
 */
function respaldoPorCorreo(
  db: BaseDatos,
  config: ConfigAlertas,
  e: { clave: string; destinatario_id: number; incidente_id: number | null; aviso: string; servicio: string; detalle: string | null; correo: string | null },
): boolean {
  if (!config.correo || !e.correo) return false;
  const clave = e.clave.replace(/:whatsapp:/, ":correo:");
  db.prepare(
    `INSERT OR IGNORE INTO alertas_envios (clave, destinatario_id, incidente_id, canal, aviso, servicio, detalle)
     VALUES (?, ?, ?, 'correo', ?, ?, ?)`,
  ).run(clave, e.destinatario_id, e.incidente_id, e.aviso, e.servicio, e.detalle);
  return Boolean(db.prepare("SELECT 1 FROM alertas_envios WHERE clave = ?").get(clave));
}

/** Envía lo que toque de la cola de avisos. Devuelve cuántos salieron. */
export async function enviarAvisosPendientes(db: BaseDatos, config: ConfigAlertas, sitio: string, vuelta = 0): Promise<number> {
  // Lo que quedó «enviando» de un proceso que murió a medias vuelve a la cola.
  db.prepare(
    "UPDATE alertas_envios SET estado = 'error' WHERE estado = 'enviando' AND actualizado < datetime('now', '-10 minutes')",
  ).run();
  const pendientes = db
    .prepare(
      `SELECT e.*, d.correo, d.telefono FROM alertas_envios e JOIN alertas_destinatarios d ON d.id = e.destinatario_id
        WHERE e.estado IN ('pendiente','error') AND e.intentos < ? AND e.siguiente <= datetime('now') AND d.activo = 1
        ORDER BY e.id LIMIT 30`,
    )
    .all(MAX_INTENTOS_AVISO) as {
    id: number; clave: string; destinatario_id: number; incidente_id: number | null;
    canal: "correo" | "whatsapp"; aviso: Aviso | "prueba"; servicio: string; detalle: string | null;
    intentos: number; correo: string | null; telefono: string | null;
  }[];
  let enviados = 0;
  let respaldos = 0;
  for (const e of pendientes) {
    const tomado = db
      .prepare(
        "UPDATE alertas_envios SET estado = 'enviando', actualizado = datetime('now') WHERE id = ? AND estado IN ('pendiente','error')",
      )
      .run(e.id).changes;
    if (!tomado) continue;
    const texto = textoAviso({ aviso: e.aviso, servicio: e.servicio, detalle: e.detalle ?? "", sitio });
    if (e.canal === "whatsapp") {
      const r = config.whatsapp && e.telefono
        ? await enviarWhatsapp(
            config.wa,
            peticionWhatsappAlerta(config.whatsapp, { destino: e.telefono, servicio: e.servicio, estado: texto.estado, detalle: e.detalle ?? "" }),
            { destino: e.telefono, proveedor: config.whatsapp.proveedor },
          )
        : ({ tipo: "bloqueado", detalle: "WhatsApp sin configurar" } as const);
      if (r.tipo === "aceptado") {
        db.prepare("UPDATE alertas_envios SET estado = 'enviado', enviado = datetime('now'), error = NULL, actualizado = datetime('now') WHERE id = ?").run(e.id);
        anotarLlamada(db, "whatsapp", true);
        enviados++;
        continue;
      }
      if (r.tipo !== "bloqueado") anotarLlamada(db, "whatsapp", false, r.detalle);
      const porCorreo = respaldoPorCorreo(db, config, e);
      if (porCorreo) respaldos++;
      // Se reintenta solo si Meta dijo «más tarde» y no hay otro camino.
      const reintentar = !porCorreo && r.tipo === "rechazado" && r.reintentable;
      const intentos = reintentar ? e.intentos + 1 : MAX_INTENTOS_AVISO;
      db.prepare(
        `UPDATE alertas_envios SET estado = 'error', intentos = ?, error = ?, actualizado = datetime('now'),
           siguiente = datetime('now', ?) WHERE id = ?`,
      ).run(intentos, recortar(`${r.detalle}${porCorreo ? "; enviado por correo" : ""}`), `+${minutosHastaReintento(intentos)} minutes`, e.id);
      continue;
    }
    try {
      if (!config.correo || !e.correo) throw new Error("correo sin configurar");
      await enviarPeticion(peticionCorreo(config.correo, { para: e.correo, asunto: texto.asunto, texto: texto.cuerpo }), "el proveedor de correo");
      db.prepare("UPDATE alertas_envios SET estado = 'enviado', enviado = datetime('now'), error = NULL, actualizado = datetime('now') WHERE id = ?").run(e.id);
      // Un aviso también es una llamada de verdad al proveedor: cuenta para su estado.
      anotarLlamada(db, e.canal, true);
      enviados++;
    } catch (err) {
      anotarLlamada(db, e.canal, false, (err as Error).message);
      const intentos = e.intentos + 1;
      db.prepare(
        `UPDATE alertas_envios SET estado = 'error', intentos = ?, error = ?, actualizado = datetime('now'),
           siguiente = datetime('now', ?) WHERE id = ?`,
      ).run(intentos, recortar((err as Error).message), `+${minutosHastaReintento(intentos)} minutes`, e.id);
    }
  }
  // Los correos de respaldo salen en esta misma pasada, no dentro de un minuto.
  if (respaldos && vuelta === 0) enviados += await enviarAvisosPendientes(db, config, sitio, 1);
  return enviados;
}

/** Lo viejo fuera: el historial no crece sin fin en un disco de 60 GB. */
export function podarHistorial(db: BaseDatos): void {
  db.prepare("DELETE FROM alertas_envios WHERE creado < datetime('now', '-90 days')").run();
  db.prepare("DELETE FROM incidentes WHERE fin IS NOT NULL AND inicio < datetime('now', '-180 days')").run();
}
