import "server-only";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "./db";
import {
  COTIZACION_COOKIE,
  SEGUIMIENTO_COOKIE,
  verificarAccesoEnlace,
  type TipoEnlace,
} from "./session";

/**
 * Los enlaces privados: el de una cotización y el de seguimiento de un pedido.
 *
 * El token es aleatorio (32 bytes) y no dice nada del recurso: no lleva el
 * código ni el número de la cotización, así que cambiar una letra no lleva a
 * otra. En la base solo queda su huella SHA-256 —con 256 bits de azar no hace
 * falta un hash lento—, de modo que quien lea la base no puede abrir ningún
 * enlace.
 *
 * El código de verificación tiene seis cifras y eso sí se adivina sin límite:
 * se guarda firmado con una clave derivada de SESSION_SECRET (una copia de la
 * base no basta para probar el millón de códigos) y cada enlace se bloquea al
 * quinto fallo seguido.
 */

export interface Enlace {
  id: number;
  tipo: TipoEnlace;
  cotizacion_id: number | null;
  pedido_id: number | null;
  token_hash: string;
  pin_hash: string | null;
  creado: string;
  creado_por: number | null;
  vence_el: string | null;
  revocado_el: string | null;
  ultimo_uso: string | null;
  /** «manual»: código fijo dado por el personal. «automatico»: códigos por SMS o WhatsApp. */
  modo: "manual" | "automatico";
  /** El móvil al que van los códigos (E.164), en modo automático. */
  telefono: string | null;
  canal: "sms" | "whatsapp" | null;
  /** El correo al que se mandó el enlace, si se mandó. */
  correo: string | null;
  verificado_el: string | null;
}

export function nuevoToken(): string {
  return randomBytes(32).toString("base64url");
}

export function huellaToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Seis cifras uniformes, con ceros a la izquierda si tocan. */
export function nuevoPin(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

function clavePin(): Buffer {
  const base =
    process.env.SESSION_SECRET ?? "distrisel-clave-de-desarrollo-no-usar-en-produccion";
  return createHash("sha256").update(`distrisel.pin.v1:${base}`).digest();
}

/** La firma del código va atada al enlace: el mismo código en otro enlace firma distinto. */
function firmaPin(enlaceId: number, pin: string): string {
  return createHmac("sha256", clavePin()).update(`${enlaceId}:${pin}`).digest("hex");
}

/**
 * Crea un enlace nuevo para el recurso y revoca los que tuviera: regenerar es
 * invalidar el anterior. Devuelve el token y el código en claro, que solo se
 * enseñan esta vez.
 */
export function crearEnlace(datos: {
  tipo: TipoEnlace;
  recurso: number;
  creadoPor: number | null;
  conPin: boolean;
  venceEl: string | null;
  /** Para que los códigos lleguen solos: el móvil, el canal preferido y el correo del enlace. */
  automatico?: { telefono: string; canal: "sms" | "whatsapp"; correo: string | null };
}): { id: number; token: string; pin: string | null } {
  const token = nuevoToken();
  // Un enlace automático no tiene código fijo: cada código se genera al pedirlo.
  const pin = datos.conPin && !datos.automatico ? nuevoPin() : null;
  return db.transaction(() => {
    revocarEnlaces(datos.tipo, datos.recurso, datos.creadoPor);
    const id = Number(
      db
        .prepare(
          `INSERT INTO enlaces_privados (tipo, cotizacion_id, pedido_id, token_hash, creado_por, vence_el)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          datos.tipo,
          datos.tipo === "cotizacion" ? datos.recurso : null,
          datos.tipo === "seguimiento" ? datos.recurso : null,
          huellaToken(token),
          datos.creadoPor,
          datos.venceEl,
        ).lastInsertRowid,
    );
    if (pin) {
      db.prepare("UPDATE enlaces_privados SET pin_hash = ? WHERE id = ?").run(firmaPin(id, pin), id);
    }
    if (datos.automatico) {
      db.prepare(
        "UPDATE enlaces_privados SET modo = 'automatico', telefono = ?, canal = ?, correo = ? WHERE id = ?",
      ).run(datos.automatico.telefono, datos.automatico.canal, datos.automatico.correo, id);
    }
    return { id, token, pin };
  })();
}

export function revocarEnlaces(tipo: TipoEnlace, recurso: number, por: number | null): number {
  const columna = tipo === "cotizacion" ? "cotizacion_id" : "pedido_id";
  return db
    .prepare(
      `UPDATE enlaces_privados SET revocado_el = datetime('now'), revocado_por = ?
        WHERE tipo = ? AND ${columna} = ? AND revocado_el IS NULL`,
    )
    .run(por, tipo, recurso).changes;
}

/** El enlace vivo de un recurso, si lo hay. */
export function enlaceActivo(tipo: TipoEnlace, recurso: number): Enlace | null {
  const columna = tipo === "cotizacion" ? "cotizacion_id" : "pedido_id";
  return (
    (db
      .prepare(
        `SELECT * FROM enlaces_privados
          WHERE tipo = ? AND ${columna} = ? AND revocado_el IS NULL
            AND (vence_el IS NULL OR vence_el > datetime('now'))
          ORDER BY id DESC LIMIT 1`,
      )
      .get(tipo, recurso) as Enlace | undefined) ?? null
  );
}

/** El último enlace de un recurso, vivo o no, para decir en qué estado está. */
export function ultimoEnlace(tipo: TipoEnlace, recurso: number): Enlace | null {
  const columna = tipo === "cotizacion" ? "cotizacion_id" : "pedido_id";
  return (
    (db
      .prepare(`SELECT * FROM enlaces_privados WHERE tipo = ? AND ${columna} = ? ORDER BY id DESC LIMIT 1`)
      .get(tipo, recurso) as Enlace | undefined) ?? null
  );
}

/**
 * El enlace que corresponde a este token, si sigue sirviendo: del tipo pedido
 * —un token de seguimiento no abre una cotización—, sin revocar y sin vencer.
 * Si el recurso se borró, el enlace se borró con él.
 */
export function enlacePorToken(tipo: TipoEnlace, token: string): Enlace | null {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  return (
    (db
      .prepare(
        `SELECT * FROM enlaces_privados
          WHERE token_hash = ? AND tipo = ? AND revocado_el IS NULL
            AND (vence_el IS NULL OR vence_el > datetime('now'))`,
      )
      .get(huellaToken(token), tipo) as Enlace | undefined) ?? null
  );
}

export function enlacePorId(tipo: TipoEnlace, id: number): Enlace | null {
  return (
    (db
      .prepare(
        `SELECT * FROM enlaces_privados
          WHERE id = ? AND tipo = ? AND revocado_el IS NULL
            AND (vence_el IS NULL OR vence_el > datetime('now'))`,
      )
      .get(id, tipo) as Enlace | undefined) ?? null
  );
}

/**
 * Un enlace de cotización que venció pero que se puede renovar: no se revocó
 * (revocar es una decisión, vencer no), su cotización sigue sin cuenta, y es el
 * último de esa cotización —un token viejo no puede pedir enlaces nuevos una y
 * otra vez, ni anular el que ya se renovó—.
 */
export function enlaceRenovable(token: string): Enlace | null {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const e = db
    .prepare(
      `SELECT e.* FROM enlaces_privados e
         JOIN cotizaciones c ON c.id = e.cotizacion_id
        WHERE e.token_hash = ? AND e.tipo = 'cotizacion' AND e.revocado_el IS NULL
          AND e.vence_el IS NOT NULL AND e.vence_el <= datetime('now')
          AND c.user_id IS NULL
          AND e.id = (SELECT MAX(id) FROM enlaces_privados WHERE cotizacion_id = e.cotizacion_id)`,
    )
    .get(huellaToken(token)) as Enlace | undefined;
  return e ?? null;
}

export function pinCorrecto(enlace: Enlace, pin: string): boolean {
  if (!enlace.pin_hash) return false;
  const limpio = pin.replace(/\D/g, "");
  if (limpio.length !== 6) return false;
  const esperado = Buffer.from(enlace.pin_hash, "hex");
  const recibido = Buffer.from(firmaPin(enlace.id, limpio), "hex");
  return esperado.length === recibido.length && timingSafeEqual(esperado, recibido);
}

export function anotarUso(enlaceId: number): void {
  db.prepare("UPDATE enlaces_privados SET ultimo_uso = datetime('now') WHERE id = ?").run(enlaceId);
}

/** El recurso al que apunta el enlace. */
export function recursoDe(enlace: Enlace): number {
  return (enlace.tipo === "cotizacion" ? enlace.cotizacion_id : enlace.pedido_id)!;
}

/**
 * El acceso verificado de esta petición, si lo hay y sigue valiendo: la cookie
 * está firmada, es de este tipo, y su enlace sigue vivo en la base y apunta al
 * mismo recurso. Con `token`, además tiene que ser el enlace de ese token: una
 * sesión abierta con un enlace no sirve en la dirección de otro.
 */
export async function accesoVerificado(
  tipo: TipoEnlace,
  token?: string,
): Promise<Enlace | null> {
  const store = await cookies();
  const acceso = await verificarAccesoEnlace(
    tipo,
    store.get(tipo === "cotizacion" ? COTIZACION_COOKIE : SEGUIMIENTO_COOKIE)?.value,
  );
  if (!acceso) return null;
  const enlace = enlacePorId(tipo, acceso.enl);
  if (!enlace || recursoDe(enlace) !== acceso.rec) return null;
  if (token !== undefined && enlace.token_hash !== huellaToken(token)) return null;
  return enlace;
}
