import "server-only";
import { audit, db, getSetting, nextCode } from "../db";
import { SITE_URL } from "../site-url";
import type { PublicUser } from "../types";
import { getProduct } from "../datos/catalogo";
import { getUser } from "../datos/usuarios";
import {
  aceptacionDe,
  getCotizacion,
  versionDe,
  type CotizacionFila,
} from "../datos/cotizaciones";
import { encolarCorreo, notificar, notificarPersonal, quiereCorreo } from "../datos/avisos";
import { correoConfigurado, despacharCorreos } from "../avisos/correo";
import { crearEnlace, enlaceActivo, revocarEnlaces } from "../enlaces";
import { canalesConfigurados, enmascararTelefono, normalizarMovil } from "../avisos/mensajeria";
import { registrarEventoPedido } from "../pedidos/etapas";
import {
  aSqlite,
  borrarDesdeAlCerrar,
  borrarDesdeTrasVencer,
  calcularImportes,
  finDelDiaEcuador,
  permitido,
  plazoTrasProteccion,
  respuestaDebidaEl,
  venceEl,
  vigente,
  ESTADO_COTIZACION,
  type EstadoCotizacion,
} from "./reglas";

/**
 * Todo lo que cambia una cotización. Cada operación:
 *
 *  - vuelve a leer la cotización dentro de su transacción y comprueba que el
 *    estado sigue permitiendo lo que se pide —lo que vio la página puede haber
 *    cambiado—, y que la versión es la vigente;
 *  - no informa de éxito hasta que la transacción terminó;
 *  - deja sus avisos (campana y correo) en la base, dentro de la misma
 *    transacción, y lanza el envío de correos después, sin esperarlo.
 *
 * Las comprobaciones de quién llama las hacen las acciones (src/app/actions);
 * aquí llega ya decidido quién es el actor.
 */

export type Actor =
  | { tipo: "personal"; user: PublicUser }
  | { tipo: "cliente"; user: PublicUser }
  | { tipo: "visitante"; enlaceId: number; nombre: string };

export type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const fallo = (error: string): { ok: false; error: string } => ({ ok: false, error });

function idDe(actor: Actor): number | null {
  return actor.tipo === "visitante" ? null : actor.user.id;
}
function nombreDe(actor: Actor): string {
  return actor.tipo === "visitante" ? actor.nombre : actor.user.name;
}
function autorTipo(actor: Actor): "visitante" | "cliente" | "personal" {
  return actor.tipo;
}

/* ------------------------------------------------------------- ajustes -- */

/** Horas que tiene Distrisel para responder antes de que el caso sea crítico. */
export function horasRespuesta(): number {
  const n = Number(getSetting("cotizacion_horas_respuesta", "24"));
  return Number.isFinite(n) && n > 0 ? n : 24;
}

export function diasValidezPorDefecto(): number {
  const n = Number(getSetting("cotizacion_dias_validez", "3"));
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 3;
}

/* -------------------------------------------------------------- avisos -- */

function rutaCliente(c: { id: number }): string {
  return `/cuenta/cotizaciones/${c.id}`;
}
function rutaPersonal(c: { id: number }): string {
  return `/portal/cotizaciones/${c.id}`;
}

/**
 * Avisa al cliente de una cotización: en la campana si tiene cuenta, y por
 * correo —a su cuenta si la tiene y quiere correos, si no al contacto que dejó—.
 * Nunca con el precio: el correo dice dónde verlo.
 */
function avisarAlCliente(
  c: Pick<CotizacionFila, "id" | "code" | "user_id" | "contacto_nombre" | "contacto_correo">,
  evento: string,
  titulo: string,
  cuerpo: string,
  claveExtra = "",
): void {
  const cuenta = c.user_id ? getUser(c.user_id) : null;
  if (cuenta) notificar(cuenta.id, { evento, titulo, cuerpo, enlace: rutaCliente(c) });
  if (cuenta && !quiereCorreo(cuenta.id)) return;
  const destinatario = cuenta?.email ?? c.contacto_correo;
  const enlace = cuenta ? null : enlaceActivo("cotizacion", c.id);
  const acceso = cuenta
    ? `Puede verla al entrar en su cuenta: ${SITE_URL}${rutaCliente(c)}`
    : enlace?.modo === "automatico"
      ? `Ábrala con el enlace privado que le enviamos. Al abrirlo le mandaremos un código a su teléfono terminado en ${enmascararTelefono(enlace.telefono).slice(-2)}.`
      : "Ábrala con el enlace privado que le enviamos. Para verla necesita además el código que le dio su ejecutivo de Distrisel, por teléfono.";
  encolarCorreo({
    clave: `cot:${c.id}:${evento}${claveExtra}`,
    destinatario,
    asunto: `${titulo} — ${c.code}`,
    cuerpo: `Hola ${cuenta?.name ?? c.contacto_nombre}:\n\n${cuerpo}\n\nCotización ${c.code}.\n${acceso}\n\nDistrisel S.A.`,
    evento,
  });
}

function avisarAlPersonal(
  c: Pick<CotizacionFila, "id" | "code" | "asignada_a">,
  evento: string,
  titulo: string,
  cuerpo = "",
  todos = false,
  excepto: number | null = null,
): void {
  notificarPersonal(
    { evento, titulo: `${c.code}: ${titulo}`, cuerpo, enlace: rutaPersonal(c) },
    { responsable: c.asignada_a, todos, excepto },
  );
}

function mensaje(
  cotizacionId: number,
  actor: Actor | "sistema",
  tipo: string,
  cuerpo: string,
  extra: { cambios?: string | null; version?: number | null } = {},
): number {
  const sistema = actor === "sistema";
  return Number(
    db
      .prepare(
        `INSERT INTO cotizacion_mensajes (cotizacion_id, autor_tipo, autor_id, autor_nombre, tipo, cuerpo, cambios, version)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        cotizacionId,
        sistema ? "sistema" : autorTipo(actor),
        sistema ? null : idDe(actor),
        sistema ? "Distrisel (automático)" : nombreDe(actor),
        tipo,
        cuerpo,
        extra.cambios ?? null,
        extra.version ?? null,
      ).lastInsertRowid,
  );
}

function resolverCambiosAbiertos(cotizacionId: number, actor: Actor | null, resolucion: string): number {
  return db
    .prepare(
      `UPDATE cotizacion_mensajes SET resuelto_el = datetime('now'), resuelto_por = ?, resolucion = ?
        WHERE cotizacion_id = ? AND tipo = 'cambios' AND resuelto_el IS NULL`,
    )
    .run(actor ? idDe(actor) : null, resolucion, cotizacionId).changes;
}

function auditar(actor: Actor | "sistema", c: { code: string }, accion: string, detalle = ""): void {
  audit({
    actorId: actor === "sistema" ? null : idDe(actor),
    actorName: actor === "sistema" ? "sistema" : nombreDe(actor),
    action: `cotizacion.${accion}`,
    entity: "cotizacion",
    entityId: c.code,
    detail: detalle,
  });
}

/**
 * Corre `paso` dentro de una transacción inmediata —toma el cerrojo de
 * escritura antes de leer, así nadie cambia la fila entre la comprobación y la
 * escritura, tampoco otro proceso que abra la misma base— y despacha los
 * correos solo si terminó bien.
 */
function enTransaccion<T>(paso: () => Resultado<T>): Resultado<T> {
  let resultado: Resultado<T> = fallo("No se pudo completar.");
  try {
    resultado = db.transaction(() => {
      const r = paso();
      // Lo que no salió bien no deja nada escrito a medias.
      if (!r.ok) throw new Deshacer(r.error);
      return r;
    }).immediate();
  } catch (e) {
    if (e instanceof Deshacer) return fallo(e.message);
    throw e;
  }
  despacharCorreos();
  return resultado;
}

class Deshacer extends Error {}

/** La cotización tal como está ahora, dentro de la transacción. */
function releer(id: number): CotizacionFila | null {
  return getCotizacion(id);
}

/* ===================================================== crear y trabajar == */

export interface DatosSolicitud {
  contactoNombre: string;
  contactoCorreo: string;
  contactoTelefono?: string | null;
  contactoEmpresa?: string | null;
  contactoRuc?: string | null;
  canalPreferido?: string | null;
  productId: number;
  cantidad: number;
  direccionEntrega: string;
  fechaDeseada?: string | null;
  contactoSitio?: string | null;
  instrucciones?: string;
  /** El cliente dueño, cuando el personal la registra para una cuenta que ya existe. */
  userId?: number | null;
}

export function crearCotizacion(
  datos: DatosSolicitud,
  origen: "publico" | "cuenta" | "personal",
  actor: Actor | null,
): Resultado<{ id: number; code: string }> {
  const producto = getProduct(datos.productId);
  if (!producto || !producto.active) return fallo("El producto no está disponible.");
  const r = enTransaccion(() => {
    const code = nextCode("COT", "cotizaciones");
    const cliente = actor?.tipo === "cliente" ? actor.user : null;
    const id = Number(
      db
        .prepare(
          `INSERT INTO cotizaciones
             (code, user_id, contacto_nombre, contacto_correo, contacto_telefono, contacto_empresa,
              contacto_ruc, canal_preferido, product_id, cantidad, unidad, direccion_entrega,
              fecha_deseada, contacto_sitio, instrucciones, origen, asignada_a, respuesta_debida_el)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          code,
          cliente?.id ?? datos.userId ?? null,
          datos.contactoNombre,
          datos.contactoCorreo,
          datos.contactoTelefono || null,
          datos.contactoEmpresa || null,
          datos.contactoRuc || null,
          datos.canalPreferido || null,
          producto.id,
          datos.cantidad,
          producto.unit,
          datos.direccionEntrega,
          datos.fechaDeseada || null,
          datos.contactoSitio || null,
          datos.instrucciones ?? "",
          origen,
          actor?.tipo === "personal" ? actor.user.id : null,
          // Una solicitud sin respuesta es una deuda de Distrisel desde el
          // primer momento: no se pierde ni se borra mientras nadie la atienda.
          respuestaDebidaEl(new Date(), horasRespuesta()),
        ).lastInsertRowid,
    );
    const c = releer(id)!;
    auditar(actor ?? { tipo: "visitante", enlaceId: 0, nombre: datos.contactoNombre }, c,
      "recibida", `${datos.cantidad} ${producto.unit} de ${producto.name} · ${origen}`);
    avisarAlCliente(
      c,
      "recibida",
      "Recibimos su solicitud de cotización",
      `Su solicitud de cotización ${code} fue recibida. Nuestro equipo comercial la revisará y le avisará cuando haya una oferta.`,
    );
    avisarAlPersonal(c, "nueva", "nueva solicitud de cotización",
      `${datos.contactoEmpresa || datos.contactoNombre} · ${datos.cantidad} ${producto.unit} de ${producto.name}`,
      false, actor?.tipo === "personal" ? actor.user.id : null);
    return { ok: true as const, id, code };
  });
  return r;
}

export function asignar(cotizacionId: number, actor: Actor, responsable: number | null): Resultado {
  return enTransaccion(() => {
    const c = releer(cotizacionId);
    if (!c) return fallo("La cotización no existe.");
    if (responsable) {
      const r = getUser(responsable);
      if (!r || (r.role !== "employee" && r.role !== "admin") || r.status !== "active") {
        return fallo("Solo se puede asignar a alguien del personal con la cuenta activa.");
      }
    }
    if (c.asignada_a === responsable) return { ok: true };
    db.prepare("UPDATE cotizaciones SET asignada_a = ?, actualizada = datetime('now') WHERE id = ?")
      .run(responsable, c.id);
    auditar(actor, c, "asignada", responsable ? `a #${responsable}` : "sin asignar");
    if (responsable && responsable !== idDe(actor)) {
      notificar(responsable, {
        evento: "asignada",
        titulo: `${c.code}: le asignaron esta cotización`,
        enlace: rutaPersonal(c),
      });
    }
    return { ok: true };
  });
}

/** En revisión / preparando: solo antes de la primera oferta. */
export function marcarTrabajo(cotizacionId: number, actor: Actor, estado: "en_revision" | "preparando"): Resultado {
  return enTransaccion(() => {
    const c = releer(cotizacionId);
    if (!c) return fallo("La cotización no existe.");
    if (!["recibida", "en_revision", "preparando"].includes(c.estado)) {
      return fallo("Ese paso es solo para solicitudes que aún no tienen oferta.");
    }
    if (c.estado === estado) return { ok: true };
    db.prepare("UPDATE cotizaciones SET estado = ?, actualizada = datetime('now') WHERE id = ?").run(estado, c.id);
    auditar(actor, c, estado);
    avisarAlCliente(c, estado, ESTADO_COTIZACION[estado].nombre,
      `Su solicitud ${c.code} está ${estado === "en_revision" ? "en revisión" : "en preparación"}.`);
    return { ok: true };
  });
}

/* ================================================================ ofertas == */

export interface DatosOferta {
  productId: number;
  cantidad: number;
  precioUnitario: number;
  cargoEntrega: number;
  impuestoPorcentaje: number;
  condicionesPago: string;
  condicionesEntrega: string;
  otrasCondiciones: string;
  diasValidez: number;
  motivo: string;
}

/**
 * Emite una oferta: una versión nueva e inmutable. La anterior queda como
 * historia, reemplazada. Los importes se calculan aquí a partir de lo que
 * escribió el personal; la plataforma no pone precios.
 */
/**
 * El enlace privado de una cotización de visitante, enviado sin que nadie de
 * Distrisel intervenga: el enlace por correo y, cuando la persona lo abra, el
 * código por SMS o WhatsApp a su móvil. Solo si tiene un móvil válido y hay un
 * proveedor de mensajes; si no, queda el enlace manual, con el código que da el
 * ejecutivo por teléfono. Dentro de una transacción ya abierta.
 */
export function enviarEnlaceAutomatico(
  c: Pick<CotizacionFila, "id" | "code" | "user_id" | "contacto_nombre" | "contacto_correo" | "contacto_telefono" | "canal_preferido">,
  origen: string,
  creadoPor: number | null,
): { ok: true; destino: string } | { ok: false; motivo: string } {
  if (c.user_id) return { ok: false, motivo: "La cotización está en la cuenta del cliente: no lleva enlace." };
  const telefono = normalizarMovil(c.contacto_telefono);
  if (!telefono) return { ok: false, motivo: "No hay un número de móvil válido para mandar los códigos." };
  const canales = canalesConfigurados();
  if (!canales.length) return { ok: false, motivo: "No hay ningún proveedor de SMS ni de WhatsApp configurado." };
  // El enlace viaja por correo y nadie más lo ve: sin proveedor de correo se
  // quedaría en la bandeja y el cliente no lo recibiría nunca.
  if (!correoConfigurado()) return { ok: false, motivo: "No hay proveedor de correo configurado: el enlace no llegaría." };
  const canal = c.canal_preferido === "whatsapp" && canales.includes("whatsapp")
    ? "whatsapp"
    : canales.includes("sms") ? "sms" : "whatsapp";
  const dias = Number(getSetting("enlace_cotizacion_dias", "30")) || 30;
  const { token } = crearEnlace({
    tipo: "cotizacion",
    recurso: c.id,
    creadoPor,
    conPin: false,
    venceEl: aSqlite(new Date(Date.now() + dias * 86400000)),
    automatico: { telefono, canal, correo: c.contacto_correo },
  });
  const url = `${origen.replace(/\/$/, "")}/cotizacion/${token}`;
  encolarCorreo({
    clave: `cot:${c.id}:enlace:${token.slice(0, 12)}`,
    destinatario: c.contacto_correo,
    asunto: `Su cotización de Distrisel — ${c.code}`,
    cuerpo:
      `Hola ${c.contacto_nombre}:\n\nSu cotización ${c.code} está lista. Puede revisarla en este enlace privado:\n${url}\n\n` +
      `Al abrirlo le enviaremos un código de seis cifras por ${canal === "whatsapp" ? "WhatsApp" : "SMS"} a su teléfono terminado en ${telefono.slice(-2)}. ` +
      "Desde ahí podrá aceptarla, pedir cambios o rechazarla, y crear su cuenta de cliente si quiere hacer el pedido.\n\n" +
      "Si no pidió esta cotización, ignore este mensaje.\n\nDistrisel S.A.",
    evento: "enlace",
    // Lleva el enlace: cifrado mientras espera, vacío después de enviarse.
    cifrar: true,
  });
  audit({
    action: "cotizacion.enlace_automatico",
    entity: "cotizacion",
    entityId: c.code,
    detail: `correo a ${c.contacto_correo}; códigos por ${canal} a ${enmascararTelefono(telefono)}`,
  });
  return { ok: true, destino: enmascararTelefono(telefono) };
}

export function emitirVersion(
  cotizacionId: number,
  actor: Actor,
  datos: DatosOferta,
  opciones: { origen?: string } = {},
): Resultado<{ numero: number }> {
  if (actor.tipo !== "personal") return fallo("Solo Distrisel emite ofertas.");
  const producto = getProduct(datos.productId);
  if (!producto || !producto.active) return fallo("El producto no está disponible.");
  return enTransaccion(() => {
    const c = releer(cotizacionId);
    if (!c) return fallo("La cotización no existe.");
    if (!permitido("emitir", c)) {
      return fallo(
        ["vencida", "rechazada", "cerrada"].includes(c.estado)
          ? "Para emitir una oferta nueva primero hay que reabrirla, con el motivo."
          : "En este estado no se emiten ofertas.",
      );
    }
    const ahora = new Date();
    const importes = calcularImportes(datos);
    const numero = (c.version_actual ?? 0) + 1;
    const vence = venceEl(ahora, datos.diasValidez);
    db.prepare(
      "UPDATE cotizacion_versiones SET reemplazada_el = datetime('now') WHERE cotizacion_id = ? AND reemplazada_el IS NULL",
    ).run(c.id);
    db.prepare(
      `INSERT INTO cotizacion_versiones
         (cotizacion_id, numero, product_id, cantidad, unidad, precio_unitario, subtotal, cargo_entrega,
          impuesto_porcentaje, impuestos, total, condiciones_pago, condiciones_entrega, otras_condiciones,
          emitida_el, vence_el, emitida_por, motivo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      c.id, numero, producto.id, datos.cantidad, producto.unit, datos.precioUnitario,
      importes.subtotal, importes.cargoEntrega, datos.impuestoPorcentaje, importes.impuestos, importes.total,
      datos.condicionesPago, datos.condicionesEntrega, datos.otrasCondiciones,
      aSqlite(ahora), vence, actor.user.id, datos.motivo,
    );
    const resueltos = resolverCambiosAbiertos(c.id, actor, "nueva_version");
    const estado: EstadoCotizacion = numero === 1 ? "cotizada" : "revisada";
    db.prepare(
      `UPDATE cotizaciones SET estado = ?, version_actual = ?, respuesta_debida_el = NULL, escalada_el = NULL,
              borrar_desde = NULL, asignada_a = COALESCE(asignada_a, ?), actualizada = datetime('now')
        WHERE id = ?`,
    ).run(estado, numero, actor.user.id, c.id);
    mensaje(c.id, actor, numero === 1 ? "oferta" : "contraoferta",
      datos.motivo || (numero === 1 ? "Oferta emitida." : `Versión ${numero} emitida.`), { version: numero });
    auditar(actor, c, "version_emitida", `v${numero} · ${importes.total} USD · vence ${vence}`
      + (resueltos ? ` · responde ${resueltos} pedido(s) de cambio` : ""));
    // Un visitante sin enlace todavía recibe el suyo ahora, solo: el correo
    // con el enlace es ya el aviso de que la oferta está lista.
    const automatico = !c.user_id && !enlaceActivo("cotizacion", c.id)
      ? enviarEnlaceAutomatico(c, opciones.origen ?? SITE_URL, actor.user.id)
      : null;
    if (!automatico?.ok) {
      avisarAlCliente(
        c,
        numero === 1 ? "oferta" : "nueva_version",
        numero === 1 ? "Su cotización está lista" : "Hay una versión nueva de su cotización",
        numero === 1
          ? `La cotización ${c.code} está lista. Revise el precio y las condiciones, y acéptela, pida cambios o recházela.`
          : `Emitimos la versión ${numero} de la cotización ${c.code}.`,
        `:v${numero}`,
      );
    }
    return { ok: true as const, numero };
  });
}

/* ========================================================== negociación == */

export function pedirCambios(
  cotizacionId: number,
  actor: Actor,
  datos: { cuerpo: string; cambios: Record<string, string> },
): Resultado {
  return enTransaccion(() => {
    const c = releer(cotizacionId);
    if (!c) return fallo("La cotización no existe.");
    if (!permitido("pedir_cambios", c)) return fallo("En este estado ya no se pueden pedir cambios.");
    const id = mensaje(c.id, actor, "cambios", datos.cuerpo, {
      cambios: Object.keys(datos.cambios).length ? JSON.stringify(datos.cambios) : null,
      version: c.version_actual,
    });
    // El plazo no se alarga con cada mensaje: cuenta desde el primero que
    // sigue sin respuesta.
    db.prepare(
      `UPDATE cotizaciones SET estado = 'cambios_solicitados',
              respuesta_debida_el = COALESCE(respuesta_debida_el, ?), actualizada = datetime('now')
        WHERE id = ?`,
    ).run(respuestaDebidaEl(new Date(), horasRespuesta()), c.id);
    auditar(actor, c, "cambios_pedidos", datos.cuerpo.slice(0, 120));
    avisarAlPersonal(c, "cambios", "el cliente pidió cambios", datos.cuerpo.slice(0, 200));
    avisarAlCliente(
      c,
      "cambios_recibidos",
      "Recibimos sus cambios",
      "Sus cambios fueron recibidos y esperan una respuesta de Distrisel. No necesita enviar otra solicitud. Si es urgente, llámenos.",
      `:${id}`,
    );
    return { ok: true };
  });
}

/** Distrisel responde a un pedido de cambios sin emitir oferta: no los acepta, o pide aclarar. */
export function responderCambios(
  cotizacionId: number,
  actor: Actor,
  datos: { decision: "rechazar" | "aclaracion"; cuerpo: string },
): Resultado {
  if (actor.tipo !== "personal") return fallo("Solo responde Distrisel.");
  return enTransaccion(() => {
    const c = releer(cotizacionId);
    if (!c) return fallo("La cotización no existe.");
    if (!c.cambios_abiertos) return fallo("No hay ningún pedido de cambios sin responder.");
    resolverCambiosAbiertos(c.id, actor, datos.decision === "rechazar" ? "rechazados" : "aclaracion");
    mensaje(c.id, actor, datos.decision === "rechazar" ? "rechazo_cambios" : "aclaracion", datos.cuerpo, {
      version: c.version_actual,
    });
    // Vuelve a donde estaba la oferta. Si su precio venció mientras se
    // esperaba, queda vencida: responder no devuelve la validez.
    const version = versionDe(c.id, c.version_actual);
    const ahora = new Date();
    let estado: EstadoCotizacion;
    let borrar: string | null = c.borrar_desde;
    if (version && vigente(version, ahora)) {
      estado = version.numero > 1 ? "revisada" : "cotizada";
      borrar = null;
    } else if (version) {
      estado = "vencida";
      borrar = plazoTrasProteccion(c.borrar_desde ?? borrarDesdeTrasVencer(version.vence_el), ahora);
    } else {
      estado = "preparando";
    }
    db.prepare(
      `UPDATE cotizaciones SET estado = ?, respuesta_debida_el = NULL, escalada_el = NULL,
              borrar_desde = ?, actualizada = datetime('now') WHERE id = ?`,
    ).run(estado, borrar, c.id);
    auditar(actor, c, datos.decision === "rechazar" ? "cambios_rechazados" : "aclaracion_pedida");
    avisarAlCliente(
      c,
      "respuesta",
      "Distrisel respondió a su pedido de cambios",
      datos.decision === "rechazar"
        ? `Revisamos los cambios que pidió en ${c.code} y no podemos aceptarlos. Encontrará el motivo en la cotización.`
        : `Necesitamos que nos aclare algo sobre los cambios que pidió en ${c.code}.`,
      `:${Date.now()}`,
    );
    return { ok: true };
  });
}

/** Una nota interna o el registro de una llamada. No cuenta como respuesta. */
export function anotar(cotizacionId: number, actor: Actor, tipo: "nota" | "llamada", cuerpo: string): Resultado {
  if (actor.tipo !== "personal") return fallo("Solo el personal anota.");
  return enTransaccion(() => {
    const c = releer(cotizacionId);
    if (!c) return fallo("La cotización no existe.");
    mensaje(c.id, actor, tipo, cuerpo);
    auditar(actor, c, tipo === "llamada" ? "llamada" : "nota");
    return { ok: true };
  });
}

/* ============================================================ aceptación == */

/**
 * Aceptar la oferta vigente. No crea ningún pedido. La versión tiene que ser
 * la actual y estar vigente: aceptar una versión reemplazada o vencida no se
 * puede, y dos aceptaciones de la misma versión tampoco (índice único).
 */
export function aceptar(
  cotizacionId: number,
  actor: Actor,
  datos: { version: number; cerrarCambios: boolean; canal?: string; nota?: string },
): Resultado<{ estado: EstadoCotizacion }> {
  return enTransaccion(() => {
    const c = releer(cotizacionId);
    if (!c) return fallo("La cotización no existe.");
    if (c.version_actual !== datos.version) {
      return fallo("Esa versión ya no es la vigente. Revise la versión actual antes de aceptar.");
    }
    if (aceptacionDe(c.id, datos.version)) return fallo("Esta versión ya está aceptada.");
    if (!permitido("aceptar", c)) return fallo("En este estado la oferta no se puede aceptar.");
    const version = versionDe(c.id, c.version_actual);
    if (!vigente(version)) return fallo("La validez de esta oferta terminó: el precio ya no se puede aceptar.");
    if (c.cambios_abiertos && !datos.cerrarCambios) {
      return fallo("Tiene un pedido de cambios sin responder. Para aceptar esta versión, confirme que ese pedido se cierra.");
    }

    // Qué clase de aceptación es depende de quién es el dueño, no de quién pulsa.
    const dueño = c.user_id ? getUser(c.user_id) : null;
    const vinculo = !dueño && c.vinculo_pendiente ? getUser(c.vinculo_pendiente) : null;
    const tipo: "registro" | "aprobacion" | "aprobada" = dueño
      ? dueño.status === "active" ? "aprobada" : "aprobacion"
      : vinculo ? "aprobacion" : "registro";
    if (dueño?.status === "suspended") return fallo("La cuenta está suspendida.");

    db.prepare(
      `INSERT INTO aceptaciones (cotizacion_id, version, tipo, por, user_id, enlace_id, canal, nota)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      c.id, datos.version, tipo, autorTipo(actor), idDe(actor),
      actor.tipo === "visitante" ? actor.enlaceId : null,
      actor.tipo === "personal" ? (datos.canal || "telefono") : "plataforma",
      datos.nota ?? "",
    );
    if (c.cambios_abiertos) resolverCambiosAbiertos(c.id, actor, "cerrado_al_aceptar");

    const estado: EstadoCotizacion =
      tipo === "aprobada" ? "aceptada" : tipo === "aprobacion" ? "aceptada_aprobacion" : "aceptada_registro";
    // Aceptada en firme: ahora le toca a Distrisel crear el pedido, y eso
    // tiene plazo. Aceptada con condiciones, lo que falta es del cliente
    // (registrarse) o de la revisión de su cuenta.
    db.prepare(
      `UPDATE cotizaciones SET estado = ?, respuesta_debida_el = ?, escalada_el = NULL,
              actualizada = datetime('now')
        WHERE id = ? AND version_actual = ?`,
    ).run(estado, tipo === "aprobada" ? respuestaDebidaEl(new Date(), horasRespuesta()) : null, c.id, datos.version);
    mensaje(c.id, actor, "aceptacion",
      actor.tipo === "personal"
        ? `Aceptación registrada por Distrisel (${datos.canal || "teléfono"}).${datos.nota ? ` ${datos.nota}` : ""}`
        : `Versión ${datos.version} aceptada.`,
      { version: datos.version });
    auditar(actor, c, "aceptada", `v${datos.version} · ${tipo}`);
    avisarAlPersonal(c, "aceptada",
      tipo === "aprobada" ? "aceptada: falta crear el pedido" : "aceptada con condiciones",
      ESTADO_COTIZACION[estado].nombre, false, actor.tipo === "personal" ? actor.user.id : null);
    avisarAlCliente(
      c,
      "aceptada",
      "Registramos su aceptación",
      tipo === "aprobada"
        ? `Registramos la aceptación de la versión ${datos.version} de ${c.code}. Distrisel preparará el pedido y se lo confirmará: aceptar no lo crea todavía.`
        : tipo === "aprobacion"
          ? `Registramos su aceptación de ${c.code}. Antes de crear un pedido tenemos que aprobar su cuenta de cliente.`
          : `Registramos su aceptación de ${c.code}. Para que podamos preparar un pedido, cree su cuenta de cliente desde el enlace de la cotización.`,
      `:v${datos.version}`,
    );
    return { ok: true as const, estado };
  });
}

/** Rechazar la oferta, o retirar una aceptación antes de que haya pedido. */
export function rechazar(cotizacionId: number, actor: Actor, motivo: string): Resultado {
  return enTransaccion(() => {
    const c = releer(cotizacionId);
    if (!c) return fallo("La cotización no existe.");
    if (!permitido("rechazar", c)) return fallo("En este estado ya no se puede rechazar.");
    resolverCambiosAbiertos(c.id, actor, "cerrado_al_rechazar");
    db.prepare(
      `UPDATE cotizaciones SET estado = 'rechazada', respuesta_debida_el = NULL, escalada_el = NULL,
              borrar_desde = ?, motivo_cierre = ?, actualizada = datetime('now') WHERE id = ?`,
    ).run(borrarDesdeAlCerrar(c.vence_el, new Date()), motivo || null, c.id);
    mensaje(c.id, actor, "rechazo", motivo || "Oferta rechazada.", { version: c.version_actual });
    auditar(actor, c, "rechazada", motivo);
    avisarAlPersonal(c, "rechazada", "el cliente rechazó la oferta", motivo);
    return { ok: true };
  });
}

/* ============================================ cierre, reapertura, retención == */

/** Distrisel cierra: rechaza la solicitud o la da por terminada sin venta. Con motivo. */
export function cerrar(
  cotizacionId: number,
  actor: Actor,
  datos: { como: "rechazada" | "cerrada"; motivo: string },
): Resultado {
  if (actor.tipo !== "personal") return fallo("Solo Distrisel cierra una cotización.");
  return enTransaccion(() => {
    const c = releer(cotizacionId);
    if (!c) return fallo("La cotización no existe.");
    if (!permitido("cerrar", c)) return fallo("Esta cotización ya está cerrada.");
    resolverCambiosAbiertos(c.id, actor, "cerrada");
    db.prepare(
      `UPDATE cotizaciones SET estado = ?, respuesta_debida_el = NULL, escalada_el = NULL,
              borrar_desde = ?, motivo_cierre = ?, actualizada = datetime('now') WHERE id = ?`,
    ).run(datos.como, borrarDesdeAlCerrar(c.vence_el, new Date()), datos.motivo, c.id);
    mensaje(c.id, actor, "cierre", datos.motivo);
    auditar(actor, c, datos.como === "rechazada" ? "rechazada_por_distrisel" : "cerrada", datos.motivo);
    avisarAlCliente(
      c,
      datos.como,
      datos.como === "rechazada" ? "Su solicitud no pudo atenderse" : "Su cotización se cerró",
      `La cotización ${c.code} se cerró sin venta. Si sigue interesado, haga una solicitud nueva o llámenos.`,
    );
    return { ok: true };
  });
}

/**
 * Recuperar una cotización vencida, rechazada o cerrada dentro de su semana de
 * recuperación. No revive el precio: deja la cotización a la espera de una
 * versión nueva, con el precio revalidado, que es lo único que se podrá aceptar.
 */
export function reabrir(cotizacionId: number, actor: Actor, motivo: string): Resultado {
  if (actor.tipo !== "personal") return fallo("Solo Distrisel reabre una cotización.");
  return enTransaccion(() => {
    const c = releer(cotizacionId);
    if (!c) return fallo("Esta cotización ya no existe: se borró al terminar su plazo. Hace falta una solicitud nueva.");
    if (!permitido("reabrir", { ...c, protegida: c.retenciones_activas > 0 })) {
      return fallo(
        ["vencida", "rechazada", "cerrada"].includes(c.estado)
          ? "Su semana de recuperación terminó. Hace falta una solicitud nueva."
          : "Solo se reabren cotizaciones vencidas, rechazadas o cerradas.",
      );
    }
    db.prepare(
      `UPDATE cotizaciones SET estado = 'reabierta', borrar_desde = NULL, motivo_cierre = NULL,
              respuesta_debida_el = ?, escalada_el = NULL, asignada_a = COALESCE(asignada_a, ?),
              actualizada = datetime('now') WHERE id = ?`,
    ).run(respuestaDebidaEl(new Date(), horasRespuesta()), actor.user.id, c.id);
    mensaje(c.id, actor, "reapertura", motivo);
    auditar(actor, c, "reabierta", motivo);
    avisarAlCliente(c, "reabierta", "Estamos revisando su cotización otra vez",
      `Reabrimos la cotización ${c.code}. Vamos a revalidar el precio y le enviaremos una versión nueva.`,
      `:${Date.now()}`);
    return { ok: true };
  });
}

export function retener(
  cotizacionId: number,
  actor: Actor,
  datos: { motivo: string; responsableId: number; revisarEl: string },
): Resultado {
  if (actor.tipo !== "personal") return fallo("Solo Distrisel retiene una cotización.");
  return enTransaccion(() => {
    const c = releer(cotizacionId);
    if (!c) return fallo("La cotización no existe.");
    if (c.estado === "convertida") return fallo("Tiene pedido: se conserva con él, no hace falta retenerla.");
    const responsable = getUser(datos.responsableId);
    if (!responsable || (responsable.role !== "employee" && responsable.role !== "admin")) {
      return fallo("El responsable tiene que ser alguien del personal.");
    }
    db.prepare(
      `INSERT INTO retenciones (cotizacion_id, motivo, responsable_id, creada_por, revisar_el)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(c.id, datos.motivo, responsable.id, actor.user.id, aSqlite(finDelDiaEcuador(datos.revisarEl)));
    mensaje(c.id, actor, "retencion", `Retención: ${datos.motivo} (revisar el ${datos.revisarEl}).`);
    auditar(actor, c, "retenida", `${datos.motivo} · responsable ${responsable.name} · revisar ${datos.revisarEl}`);
    return { ok: true };
  });
}

export function liberarRetencion(retencionId: number, actor: Actor, resolucion: string): Resultado {
  if (actor.tipo !== "personal") return fallo("Solo Distrisel libera una retención.");
  return enTransaccion(() => {
    const r = db
      .prepare("SELECT * FROM retenciones WHERE id = ? AND estado = 'activa'")
      .get(retencionId) as { id: number; cotizacion_id: number } | undefined;
    if (!r) return fallo("Esa retención no está activa.");
    db.prepare(
      `UPDATE retenciones SET estado = 'liberada', resolucion = ?, liberada_el = datetime('now'),
              liberada_por = ? WHERE id = ?`,
    ).run(resolucion, actor.user.id, r.id);
    const c = releer(r.cotizacion_id)!;
    // Si ya no queda ninguna y el plazo pasó mientras estaba retenida, otra
    // semana desde hoy: no se borra en el mismo minuto en que se libera.
    if (c.retenciones_activas === 0) {
      db.prepare("UPDATE cotizaciones SET borrar_desde = ? WHERE id = ?")
        .run(plazoTrasProteccion(c.borrar_desde, new Date()), c.id);
    }
    mensaje(c.id, actor, "retencion", `Retención liberada: ${resolucion}`);
    auditar(actor, c, "retencion_liberada", resolucion);
    return { ok: true };
  });
}

/**
 * Confirmar que el precio aceptado se mantiene aunque su validez terminó (la
 * aprobación de la cuenta llegó tarde). Es una decisión explícita, con nombre y
 * fecha límite; nada la hace sola.
 */
export function revalidar(cotizacionId: number, actor: Actor, datos: { hasta: string; nota: string }): Resultado {
  if (actor.tipo !== "personal") return fallo("Solo Distrisel revalida un precio.");
  return enTransaccion(() => {
    const c = releer(cotizacionId);
    if (!c) return fallo("La cotización no existe.");
    if (c.estado !== "aceptada" && c.estado !== "aceptada_aprobacion") {
      return fallo("Solo se revalida una oferta aceptada.");
    }
    const acep = aceptacionDe(c.id, c.version_actual);
    if (!acep) return fallo("La versión vigente no está aceptada.");
    const hasta = aSqlite(finDelDiaEcuador(datos.hasta));
    const ahora = aSqlite(new Date());
    if (hasta <= ahora) return fallo("La fecha tiene que ser futura.");
    if (hasta > aSqlite(new Date(Date.now() + 31 * 86400000))) return fallo("Como mucho, un mes.");
    db.prepare("UPDATE aceptaciones SET revalidada_hasta = ?, revalidada_por = ? WHERE id = ?")
      .run(hasta, actor.user.id, acep.id);
    mensaje(c.id, actor, "revalidacion", `Precio de la versión ${acep.version} revalidado hasta el ${datos.hasta}. ${datos.nota}`.trim());
    auditar(actor, c, "revalidada", `v${acep.version} hasta ${datos.hasta}`);
    return { ok: true };
  });
}

/** ¿Vale hoy el precio aceptado? Vigente, o revalidado por alguien de Distrisel. */
export function precioAceptadoVigente(c: CotizacionFila, ahora = new Date()): boolean {
  const version = versionDe(c.id, c.version_actual);
  if (vigente(version, ahora)) return true;
  const acep = aceptacionDe(c.id, c.version_actual);
  return Boolean(acep?.revalidada_hasta && acep.revalidada_hasta > aSqlite(ahora));
}

/* =========================================================== al pedido == */

/**
 * Crear el pedido de una cotización aceptada. Lo hace el personal, con la
 * cuenta del cliente aprobada y el precio vigente o revalidado. El pedido nace
 * pendiente de confirmación y queda unido a la cotización —un índice único
 * impide un segundo pedido de la misma—.
 */
export function crearPedido(cotizacionId: number, actor: Actor): Resultado<{ pedidoId: number; code: string }> {
  if (actor.tipo !== "personal") return fallo("El pedido lo crea Distrisel.");
  return enTransaccion(() => {
    const c = releer(cotizacionId);
    if (!c) return fallo("La cotización no existe.");
    if (c.pedido_id) return fallo(`Ya tiene el pedido ${c.pedido_code}.`);
    if (!permitido("crear_pedido", c)) return fallo("Solo se crea el pedido de una cotización aceptada.");
    const dueño = c.user_id ? getUser(c.user_id) : null;
    if (!dueño || dueño.role !== "customer" || dueño.status !== "active") {
      return fallo("La cuenta del cliente tiene que estar aprobada antes de crear el pedido.");
    }
    const version = versionDe(c.id, c.version_actual);
    const acep = aceptacionDe(c.id, c.version_actual);
    if (!version || !acep) return fallo("La versión vigente no está aceptada.");
    if (!precioAceptadoVigente(c)) {
      return fallo("El precio aceptado venció. Revalídelo o emita una oferta nueva antes de crear el pedido.");
    }
    const code = nextCode("SC", "orders");
    const notas = [c.instrucciones, `Cotización ${c.code}, versión ${version.numero}.`, version.condiciones_entrega]
      .filter(Boolean).join("\n");
    let pedidoId: number;
    try {
      pedidoId = Number(
        db
          .prepare(
            `INSERT INTO orders
               (code, user_id, product_id, quantity, unit, delivery_address, delivery_date, notes, status,
                quoted_total, unit_price, cargo_entrega, channel, created_by, assigned_to, etapa,
                cotizacion_id, precio_aprobado_el, precio_aprobado_por)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'cotizado', ?, ?, ?, 'web', ?, ?, 'pendiente_confirmacion', ?, ?, ?)`,
          )
          .run(
            code, dueño.id, version.product_id, version.cantidad, version.unidad, c.direccion_entrega,
            c.fecha_deseada, notas, version.subtotal, version.precio_unitario, version.cargo_entrega,
            actor.user.id, c.asignada_a ?? actor.user.id, c.id, acep.creada,
            `aceptación de ${c.code} v${version.numero}`,
          ).lastInsertRowid,
      );
    } catch (e) {
      if (String(e).includes("UNIQUE")) return fallo("Esta cotización ya tiene un pedido.");
      throw e;
    }
    registrarEventoPedido(pedidoId, {
      anterior: null,
      nueva: "pendiente_confirmacion",
      actorId: actor.user.id,
      actorNombre: actor.user.name,
      motivo: `Creado desde ${c.code}`,
    });
    db.prepare(
      `UPDATE cotizaciones SET estado = 'convertida', pedido_id = ?, respuesta_debida_el = NULL,
              escalada_el = NULL, borrar_desde = NULL, actualizada = datetime('now') WHERE id = ?`,
    ).run(pedidoId, c.id);
    mensaje(c.id, actor, "pedido", `Pedido ${code} creado. Queda pendiente de confirmación.`);
    auditar(actor, c, "convertida", code);
    notificar(dueño.id, {
      evento: "pedido_creado",
      titulo: `Pedido ${code} creado`,
      cuerpo: `A partir de la cotización ${c.code}. Distrisel se lo confirmará.`,
      enlace: `/cuenta/pedidos/${pedidoId}`,
    });
    if (quiereCorreo(dueño.id)) {
      encolarCorreo({
        clave: `pedido:${pedidoId}:creado`,
        destinatario: dueño.email,
        asunto: `Pedido ${code} creado`,
        cuerpo: `Hola ${dueño.name}:\n\nCreamos el pedido ${code} a partir de su cotización ${c.code}. Está pendiente de confirmación.\nPuede seguirlo en su cuenta: ${SITE_URL}/cuenta/pedidos/${pedidoId}\n\nDistrisel S.A.`,
        evento: "pedido_creado",
      });
    }
    return { ok: true as const, pedidoId, code };
  });
}

/* =================================================== cuentas y vínculos == */

/**
 * Quedarse con una cotización de visitante. Se llama solo desde una sesión
 * verificada del enlace (código correcto): eso demuestra que quien pide es
 * quien hizo la solicitud. Que la empresa es de verdad la suya lo demuestra la
 * aprobación de la cuenta; hasta entonces el vínculo queda pendiente.
 *
 * Un correo o un RUC que coinciden no bastan, y aquí no se miran.
 */
export function pedirVinculo(cotizacionId: number, cuenta: PublicUser, enlaceId: number): Resultado<{ inmediato: boolean }> {
  return enTransaccion(() => {
    const c = releer(cotizacionId);
    if (!c) return fallo("La cotización no existe.");
    if (cuenta.role !== "customer") return fallo("Solo una cuenta de cliente puede quedarse con una cotización.");
    if (c.user_id) return c.user_id === cuenta.id ? { ok: true as const, inmediato: true } : fallo("Esta cotización ya pertenece a una cuenta.");
    if (c.vinculo_pendiente && c.vinculo_pendiente !== cuenta.id) {
      return fallo("Esta cotización ya está en proceso de vincularse a otra cuenta.");
    }
    const actor: Actor = { tipo: "visitante", enlaceId, nombre: cuenta.name };
    if (cuenta.status === "active") {
      completarVinculo(c, cuenta, actor);
      return { ok: true as const, inmediato: true };
    }
    db.prepare(
      `UPDATE cotizaciones SET vinculo_pendiente = ?,
              estado = CASE estado WHEN 'aceptada_registro' THEN 'aceptada_aprobacion' ELSE estado END,
              actualizada = datetime('now') WHERE id = ?`,
    ).run(cuenta.id, c.id);
    mensaje(c.id, actor, "vinculo", `${cuenta.name} (${cuenta.email}) pidió quedarse con la cotización desde el enlace verificado. Se completa al aprobar la cuenta.`);
    auditar(actor, c, "vinculo_pedido", cuenta.email);
    avisarAlPersonal(c, "vinculo", "un visitante creó su cuenta desde la cotización",
      `${cuenta.name} · aprobar la cuenta completa el vínculo`);
    return { ok: true as const, inmediato: false };
  });
}

/** Dentro de una transacción ya abierta. */
function completarVinculo(c: CotizacionFila, cuenta: PublicUser, actor: Actor | "sistema"): void {
  db.prepare(
    `UPDATE cotizaciones SET user_id = ?, vinculo_pendiente = NULL,
            estado = CASE WHEN estado IN ('aceptada_registro','aceptada_aprobacion') THEN 'aceptada' ELSE estado END,
            respuesta_debida_el = CASE WHEN estado IN ('aceptada_registro','aceptada_aprobacion')
                                       THEN ? ELSE respuesta_debida_el END,
            actualizada = datetime('now') WHERE id = ?`,
  ).run(cuenta.id, respuestaDebidaEl(new Date(), horasRespuesta()), c.id);
  // A partir de aquí se sigue desde la cuenta: el enlace de visitante deja de valer.
  revocarEnlaces("cotizacion", c.id, null);
  mensaje(c.id, actor, "vinculo", `Vinculada a la cuenta de ${cuenta.name}. El enlace privado dejó de valer.`);
  auditar(actor, c, "vinculada", cuenta.email);
  notificar(cuenta.id, {
    evento: "vinculada",
    titulo: `La cotización ${c.code} está en su cuenta`,
    enlace: rutaCliente(c),
  });
  if (["aceptada_registro", "aceptada_aprobacion"].includes(c.estado)) {
    avisarAlPersonal(c, "aceptada", "aceptada y con la cuenta aprobada: falta crear el pedido");
  }
}

/**
 * Al aprobar una cuenta: se completan los vínculos que esperaban por ella, y
 * sus aceptaciones condicionales pasan a firmes. El precio no se toca: si
 * venció mientras tanto, habrá que revalidarlo antes del pedido.
 */
export function alAprobarCuenta(userId: number, aprobadaPor: PublicUser): void {
  const cuenta = getUser(userId);
  if (!cuenta || cuenta.status !== "active" || cuenta.role !== "customer") return;
  const actor: Actor = { tipo: "personal", user: aprobadaPor };
  db.transaction(() => {
    const pendientes = db
      .prepare("SELECT id FROM cotizaciones WHERE vinculo_pendiente = ?")
      .all(userId) as { id: number }[];
    for (const { id } of pendientes) completarVinculo(releer(id)!, cuenta, actor);
    const condicionales = db
      .prepare("SELECT id FROM cotizaciones WHERE user_id = ? AND estado = 'aceptada_aprobacion'")
      .all(userId) as { id: number }[];
    for (const { id } of condicionales) {
      const c = releer(id)!;
      db.prepare(
        `UPDATE cotizaciones SET estado = 'aceptada', respuesta_debida_el = ?, actualizada = datetime('now')
          WHERE id = ?`,
      ).run(respuestaDebidaEl(new Date(), horasRespuesta()), id);
      mensaje(id, actor, "aprobacion", "La cuenta del cliente fue aprobada: la aceptación es firme.");
      auditar(actor, c, "aceptacion_firme");
      avisarAlPersonal(c, "aceptada", "cuenta aprobada: falta crear el pedido");
    }
  })();
  despacharCorreos();
}
