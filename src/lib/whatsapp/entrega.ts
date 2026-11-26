import "server-only";
import { db } from "../db";
import { anotar } from "../estado/anotar";
import { minutosHastaReintento } from "../estado/reglas";
import { notificar, notificarPersonal } from "../datos/avisos";
import { telefonoDelCaso, ventanaWhatsappAbierta } from "../datos/mesa";
import { configuracionWhatsappCasos, peticionWhatsappTexto, VENTANA_WHATSAPP_HORAS } from "../avisos/mensajeria";
import { configuracionWhatsapp, pideAlta, pideBaja } from "./config";
import { enviarWhatsapp, type ResultadoEnvio } from "./cliente";
import { estadoTrasAviso, mensajeDeReferencia, referenciaDe, type AvisoEstado, type EstadoEntrega } from "./estados";

/**
 * Los WhatsApp que el equipo manda desde la mesa de ayuda, como una cola que no
 * se pierde: cada respuesta se anota en `ticket_messages` antes de enviarse
 * (`entrega` = pendiente), se toma antes de mandarla —dos pasadas no la mandan
 * dos veces— y queda con su estado: el que dijo Meta al aceptarla y los que van
 * llegando por el webhook (entregado, leído, no entregado).
 *
 * Reintentos: solo lo que Meta rechazó diciendo «más tarde» (límite de envíos,
 * avería), con esperas de 1, 2, 4 y 8 minutos y cinco intentos como mucho, y
 * solo mientras siga abierta la ventana de 24 horas. Lo incierto no se reintenta
 * nunca solo: lo resuelve el aviso de estado de Meta, que trae nuestra
 * referencia aunque no llegáramos a saber su identificador, o una persona.
 *
 * Una nota interna no sale jamás: todo lo que se envía exige `internal = 0`.
 */

export const MAX_INTENTOS_WHATSAPP = 5;

interface FilaEnvio {
  id: number;
  ticket_id: number;
  author_id: number | null;
  body: string;
  entrega: EstadoEntrega | null;
  entrega_intentos: number;
  guest_phone: string | null;
  user_id: number | null;
  code: string;
  assigned_to: number | null;
}

/* ------------------------------------------------------------- contactos -- */

export interface ContactoWhatsapp {
  id: number;
  telefono: string;
  nombre_perfil: string | null;
  user_id: number | null;
  baja_el: string | null;
  ultimo_entrante: string | null;
}

/**
 * Cada número es un contacto, uno solo (`telefono` es único): escriba lo que
 * escriba y cuantas veces sea, no se duplica. Un contacto no es una cuenta: la
 * une a una cuenta una persona del equipo (`vincularContacto`), nunca el número.
 * Si el mensaje pide la baja, se anota; si pide el alta, se quita.
 */
export function registrarContacto(telefono: string, nombre: string | null, texto: string): ContactoWhatsapp {
  db.prepare(
    `INSERT INTO whatsapp_contactos (telefono, nombre_perfil, ultimo_entrante) VALUES (?, ?, datetime('now'))
     ON CONFLICT(telefono) DO UPDATE SET nombre_perfil = COALESCE(excluded.nombre_perfil, nombre_perfil),
       ultimo_entrante = datetime('now'), actualizado = datetime('now')`,
  ).run(telefono, nombre);
  if (pideBaja(texto)) {
    db.prepare("UPDATE whatsapp_contactos SET baja_el = datetime('now') WHERE telefono = ? AND baja_el IS NULL").run(telefono);
  } else if (pideAlta(texto)) {
    db.prepare("UPDATE whatsapp_contactos SET baja_el = NULL WHERE telefono = ?").run(telefono);
  }
  return db.prepare("SELECT * FROM whatsapp_contactos WHERE telefono = ?").get(telefono) as ContactoWhatsapp;
}

/** Si ese número pidió que no le escriban por WhatsApp. */
export function bajaDe(telefono: string): string | null {
  const f = db.prepare("SELECT baja_el FROM whatsapp_contactos WHERE telefono = ?").get(telefono) as { baja_el: string | null } | undefined;
  return f?.baja_el ?? null;
}

/* ----------------------------------------------------------------- envío -- */

const filaEnvio = (id: number) =>
  db
    .prepare(
      `SELECT m.id, m.ticket_id, m.author_id, m.body, m.entrega, m.entrega_intentos,
              t.guest_phone, t.user_id, t.code, t.assigned_to
         FROM ticket_messages m JOIN tickets t ON t.id = m.ticket_id
        WHERE m.id = ? AND m.via = 'whatsapp' AND m.internal = 0 AND m.author_role IN ('employee','admin')`,
    )
    .get(id) as FilaEnvio | undefined;

function guardar(id: number, entrega: EstadoEntrega, detalle: string | null, extra: { externo?: string | null; intentos?: number; enMinutos?: number } = {}) {
  db.prepare(
    `UPDATE ticket_messages SET entrega = ?, entrega_detalle = ?, entrega_el = datetime('now'),
       externo_id = COALESCE(?, externo_id),
       entrega_intentos = COALESCE(?, entrega_intentos),
       entrega_siguiente = CASE WHEN ? IS NULL THEN NULL ELSE datetime('now', '+' || ? || ' minutes') END
     WHERE id = ?`,
  ).run(entrega, detalle, extra.externo ?? null, extra.intentos ?? null, extra.enMinutos ?? null, extra.enMinutos ?? null, id);
}

/** Avisa a quien lo escribió (o al responsable) de que un WhatsApp no salió. */
function avisarFallo(f: FilaEnvio, detalle: string) {
  const destino = f.author_id ?? f.assigned_to;
  const aviso = {
    evento: "whatsapp_no_entregado",
    titulo: `Un WhatsApp de ${f.code} no se entregó`,
    cuerpo: detalle.slice(0, 140),
    enlace: `/portal/tickets/${f.ticket_id}`,
  };
  if (destino) notificar(destino, aviso);
  else notificarPersonal(aviso);
}

/**
 * Intenta enviar un mensaje de la cola. Lo toma primero: si otro envío ya lo
 * tomó, o ya no está pendiente, no hace nada y devuelve null.
 */
export async function intentarEnvio(id: number): Promise<ResultadoEnvio | null> {
  const tomado = db
    .prepare(
      `UPDATE ticket_messages SET entrega = 'enviando', entrega_el = datetime('now')
        WHERE id = ? AND entrega = 'pendiente' AND internal = 0 AND via = 'whatsapp'`,
    )
    .run(id).changes;
  if (!tomado) return null;
  const f = filaEnvio(id);
  if (!f) return null;

  const cfg = configuracionWhatsapp();
  const casos = configuracionWhatsappCasos();
  const destino = telefonoDelCaso(f);
  let r: ResultadoEnvio;
  if (!casos || !destino) {
    r = { tipo: "bloqueado", detalle: !casos ? (cfg.falta ?? "WhatsApp sin configurar") : "el caso no tiene un móvil" };
  } else if (!ventanaWhatsappAbierta(f.ticket_id)) {
    r = { tipo: "rechazado", reintentable: false, codigo: null, detalle: `pasaron más de ${VENTANA_WHATSAPP_HORAS} horas desde el último mensaje del cliente` };
  } else {
    const baja = bajaDe(destino);
    r = await enviarWhatsapp(
      cfg,
      peticionWhatsappTexto(casos, { destino, texto: f.body, referencia: referenciaDe(id) }),
      { destino, bloqueo: baja ? "el cliente pidió no recibir WhatsApp" : null, proveedor: casos.proveedor },
    );
  }

  const intentos = f.entrega_intentos + 1;
  if (r.tipo === "aceptado") {
    guardar(id, "enviado", null, { externo: r.id, intentos });
    anotar("whatsapp", true);
  } else if (r.tipo === "rechazado" && r.reintentable && intentos < MAX_INTENTOS_WHATSAPP) {
    guardar(id, "pendiente", r.detalle, { intentos, enMinutos: minutosHastaReintento(intentos) });
    anotar("whatsapp", false, r.detalle);
  } else if (r.tipo === "rechazado") {
    guardar(id, "fallido", r.detalle, { intentos });
    // Fuera de ventana o un número que no existe no es una avería de WhatsApp.
    if (r.reintentable || r.codigo === 190 || /respondió 40[13]/.test(r.detalle)) anotar("whatsapp", false, r.detalle);
  } else if (r.tipo === "incierto") {
    guardar(id, "incierto", r.detalle, { intentos });
    anotar("whatsapp", false, r.detalle);
  } else {
    guardar(id, "bloqueado", r.detalle, { intentos });
  }
  return r;
}

/**
 * La pasada de la cola (la lanza la vigilancia, una vez por minuto): lo que se
 * quedó «enviando» porque el proceso murió a mitad pasa a incierto —pudo salir—,
 * y lo pendiente que ya toca se intenta.
 */
export async function procesarWhatsappPendientes(): Promise<number> {
  const colgados = db
    .prepare(
      `SELECT id FROM ticket_messages WHERE entrega = 'enviando' AND entrega_el < datetime('now', '-5 minutes')`,
    )
    .all() as { id: number }[];
  for (const c of colgados) {
    guardar(c.id, "incierto", "el envío se interrumpió a mitad: puede haberse enviado");
  }
  const toca = db
    .prepare(
      `SELECT id FROM ticket_messages
        WHERE entrega = 'pendiente' AND internal = 0 AND via = 'whatsapp'
          AND (entrega_siguiente IS NULL OR entrega_siguiente <= datetime('now'))
        ORDER BY id LIMIT 20`,
    )
    .all() as { id: number }[];
  let enviados = 0;
  for (const m of toca) {
    const r = await intentarEnvio(m.id);
    if (!r) continue;
    if (r.tipo === "aceptado") {
      enviados++;
      continue;
    }
    // Lo que se rinde en una pasada no tiene a nadie delante: se avisa en la campana.
    const f = filaEnvio(m.id);
    if (f && f.entrega !== "pendiente") avisarFallo(f, r.detalle);
  }
  return enviados;
}

/**
 * Volver a enviar uno no entregado o sin confirmar. Solo lo decide una persona:
 * si el incierto sí había llegado, el cliente lo recibirá dos veces, y eso tiene
 * que ser una decisión, no un reintento automático.
 */
export function reencolar(id: number): boolean {
  return (
    db
      .prepare(
        `UPDATE ticket_messages SET entrega = 'pendiente', entrega_intentos = 0, entrega_siguiente = NULL,
           entrega_detalle = 'reenviado a mano', entrega_el = datetime('now')
          WHERE id = ? AND entrega IN ('fallido','incierto','bloqueado') AND internal = 0 AND via = 'whatsapp'`,
      )
      .run(id).changes > 0
  );
}

/* --------------------------------------------------------- los avisos -- */

/**
 * Un aviso de estado de Meta. Encuentra el mensaje por su identificador o, si
 * la respuesta del envío se perdió y no lo conocemos, por nuestra referencia; y
 * solo avanza (ver `estadoTrasAviso`). Devuelve si cambió algo.
 */
export function registrarEstado(a: AvisoEstado): boolean {
  let fila = db
    .prepare("SELECT id, entrega, externo_id FROM ticket_messages WHERE externo_id = ? AND via = 'whatsapp' AND internal = 0")
    .get(a.id) as { id: number; entrega: EstadoEntrega | null; externo_id: string | null } | undefined;
  const ref = mensajeDeReferencia(a.referencia);
  if (!fila && ref) {
    fila = db
      .prepare(
        `SELECT id, entrega, externo_id FROM ticket_messages
          WHERE id = ? AND via = 'whatsapp' AND internal = 0 AND author_role IN ('employee','admin') AND externo_id IS NULL`,
      )
      .get(ref) as typeof fila;
  }
  if (!fila) return false;
  const nuevo = estadoTrasAviso(fila.entrega, a.estado);
  const conocerId = !fila.externo_id;
  if (!nuevo && !conocerId) return false;
  // Al avanzar, el detalle es el del aviso: el motivo si falló, nada si llegó.
  const detalle = nuevo === "fallido" ? (a.error ?? "Meta no pudo entregarlo") : null;
  try {
    db.prepare(
      `UPDATE ticket_messages SET externo_id = COALESCE(externo_id, ?),
         entrega = COALESCE(?, entrega), entrega_el = datetime('now'),
         entrega_detalle = CASE WHEN ? IS NULL THEN entrega_detalle ELSE ? END
       WHERE id = ?`,
    ).run(a.id, nuevo, nuevo, detalle, fila.id);
  } catch (e) {
    if (String(e).includes("UNIQUE")) return false; // ese identificador ya es de otro mensaje
    throw e;
  }
  if (nuevo === "fallido") {
    const f = filaEnvio(fila.id);
    if (f) avisarFallo(f, a.error ?? "Meta no pudo entregarlo");
  }
  return true;
}

/* ------------------------------------------------------------ vincular -- */

/**
 * Une un contacto de WhatsApp a la cuenta de un cliente, y sus casos de WhatsApp
 * sin dueño. Solo si el móvil de la cuenta es ese número: WhatsApp garantiza el
 * número de quien escribe, y así nadie se lleva las conversaciones de otro.
 */
export function vincularContacto(contactoId: number, userId: number, normalizar: (t: string | null) => string | null): { ok: true } | { error: string } {
  const c = db.prepare("SELECT * FROM whatsapp_contactos WHERE id = ?").get(contactoId) as ContactoWhatsapp | undefined;
  const u = db.prepare("SELECT id, phone, role, status FROM users WHERE id = ?").get(userId) as
    | { id: number; phone: string | null; role: string; status: string }
    | undefined;
  if (!c || !u) return { error: "No existe." };
  if (u.role !== "customer" || u.status !== "active") return { error: "Solo se vincula a la cuenta activa de un cliente." };
  if (normalizar(u.phone) !== c.telefono) return { error: "El móvil de esa cuenta no es este número." };
  db.transaction(() => {
    db.prepare("UPDATE whatsapp_contactos SET user_id = ?, actualizado = datetime('now') WHERE id = ?").run(userId, contactoId);
    db.prepare(
      "UPDATE tickets SET user_id = ? WHERE user_id IS NULL AND canal = 'whatsapp' AND guest_phone = ?",
    ).run(userId, c.telefono);
  })();
  return { ok: true };
}
