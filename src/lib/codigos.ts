import "server-only";
import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { audit, db, getSetting } from "./db";
import { encolarMensaje, mensajeCaducado } from "./datos/avisos";
import { enviarMensajeAhora } from "./avisos/correo";
import { canalesConfigurados, enmascararTelefono, textoCodigo, type CanalCodigo } from "./avisos/mensajeria";
import { cuotaPorRed } from "./intentos";
import type { Enlace } from "./enlaces";

/**
 * Los códigos de un solo uso de los enlaces privados.
 *
 * El enlace llega por correo; el código, por SMS o WhatsApp al teléfono que
 * tiene el enlace, cuando la persona lo pide desde la página. Así:
 *
 *  - quien recibe el correo por error no tiene el teléfono, y no ve nada;
 *  - ningún código se manda sin que alguien lo pida —los programas que abren
 *    los enlaces de los correos para revisarlos no disparan mensajes—, y no
 *    llega un código que venció antes de que se leyera el correo;
 *  - nadie de Distrisel tiene que intervenir.
 *
 * Un código vence a los pocos minutos (ajuste `codigo_minutos`, 10 por
 * defecto), vale una sola vez y aguanta cinco intentos. Pedir otro anula el
 * anterior. Se puede pedir uno por minuto y cinco por hora y enlace, y veinte
 * por hora desde una misma red: cada mensaje cuesta dinero y molesta a alguien.
 * En la base queda la firma del código, nunca el código; el mensaje con el
 * código espera cifrado en la bandeja y se vacía al enviarse.
 */

const INTENTOS_POR_CODIGO = 5;
const ESPERA_ENTRE_ENVIOS_S = 60;
const ENVIOS_POR_HORA = 5;
const ENVIOS_POR_RED_Y_HORA = 20;

export function minutosCodigo(): number {
  const n = Number(getSetting("codigo_minutos", "10"));
  return Number.isInteger(n) && n >= 3 && n <= 30 ? n : 10;
}

function clave(): Buffer {
  const base =
    process.env.SESSION_SECRET ?? "distrisel-clave-de-desarrollo-no-usar-en-produccion";
  return createHash("sha256").update(`distrisel.codigo.v1:${base}`).digest();
}

/** Firma atada al reto: el mismo código en otro reto firma distinto. */
function firma(retoId: number, codigo: string): string {
  return createHmac("sha256", clave()).update(`${retoId}:${codigo}`).digest("hex");
}

/** Si el enlace manda sus códigos solo, y por qué canales puede. */
export function canalesDelEnlace(enlace: Pick<Enlace, "modo" | "telefono" | "canal">): CanalCodigo[] {
  if (enlace.modo !== "automatico" || !enlace.telefono) return [];
  const configurados = canalesConfigurados();
  // El preferido primero; el otro, si también está, como alternativa.
  const preferido = enlace.canal as CanalCodigo | null;
  return [...configurados].sort((a, b) => (a === preferido ? -1 : b === preferido ? 1 : 0));
}

interface Reto {
  id: number;
  enlace_id: number;
  codigo_hash: string | null;
  canal: CanalCodigo;
  creado: string;
  vence_el: string;
  intentos: number;
  usado_el: string | null;
  anulado_el: string | null;
}

export type ResultadoEnvio =
  | { ok: true; destino: string; canal: CanalCodigo; minutos: number }
  | { ok: false; error: string };

/**
 * Genera un código y lo manda. Espera a que el proveedor conteste: si no sale,
 * se dice ahora y el código se anula, en vez de dejarlo reintentándose hasta
 * que venza.
 */
export async function enviarCodigo(
  enlace: Enlace,
  canal: CanalCodigo,
  ip: string | null,
): Promise<ResultadoEnvio> {
  const canales = canalesDelEnlace(enlace);
  if (!canales.length) {
    return { ok: false, error: "Este enlace no recibe códigos automáticos. Llame a Distrisel para que le den el suyo." };
  }
  if (!canales.includes(canal)) return { ok: false, error: "Ese canal no está disponible." };

  // Lo que cuesta mandar se limita antes de generar nada.
  const ultimo = db
    .prepare(
      `SELECT CAST((julianday('now') - julianday(MAX(creado))) * 86400 AS INTEGER) AS segundos,
              SUM(creado > datetime('now', '-1 hour')) AS en_la_hora
         FROM retos_verificacion WHERE enlace_id = ? AND codigo_hash IS NOT NULL`,
    )
    .get(enlace.id) as { segundos: number | null; en_la_hora: number | null };
  if (ultimo.segundos != null && ultimo.segundos < ESPERA_ENTRE_ENVIOS_S) {
    return { ok: false, error: `Acabamos de enviarle un código. Espere ${ESPERA_ENTRE_ENVIOS_S - ultimo.segundos} segundos para pedir otro.` };
  }
  if ((ultimo.en_la_hora ?? 0) >= ENVIOS_POR_HORA) {
    return { ok: false, error: "Ya pidió varios códigos en la última hora. Vuelva a intentarlo más tarde, o llámenos." };
  }
  const cuota = cuotaPorRed("envio-codigo", ip, ENVIOS_POR_RED_Y_HORA);
  if (cuota) return { ok: false, error: cuota };

  const minutos = minutosCodigo();
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const { retoId, mensajeId } = db.transaction(() => {
    // Pedir otro anula el que hubiera: solo vale el último.
    db.prepare(
      "UPDATE retos_verificacion SET anulado_el = datetime('now') WHERE enlace_id = ? AND usado_el IS NULL AND anulado_el IS NULL",
    ).run(enlace.id);
    const retoId = Number(
      db
        .prepare(
          `INSERT INTO retos_verificacion (enlace_id, canal, vence_el)
           VALUES (?, ?, datetime('now', '+' || ? || ' minutes'))`,
        )
        .run(enlace.id, canal, minutos).lastInsertRowid,
    );
    db.prepare("UPDATE retos_verificacion SET codigo_hash = ? WHERE id = ?").run(firma(retoId, codigo), retoId);
    const vence = (db.prepare("SELECT vence_el FROM retos_verificacion WHERE id = ?").get(retoId) as { vence_el: string }).vence_el;
    const mensajeId = encolarMensaje({
      canal,
      clave: `codigo:${retoId}`,
      destinatario: enlace.telefono!,
      asunto: "Código de verificación",
      cuerpo: textoCodigo(codigo, enlace.tipo, minutos),
      evento: `codigo_${enlace.tipo}`,
      cifrar: true,
      caducaEl: vence,
    });
    return { retoId, mensajeId: mensajeId! };
  })();

  const salio = await enviarMensajeAhora(mensajeId);
  if (!salio) {
    db.prepare("UPDATE retos_verificacion SET anulado_el = datetime('now'), codigo_hash = NULL WHERE id = ?").run(retoId);
    mensajeCaducado(mensajeId);
    return { ok: false, error: "No pudimos enviarle el código ahora. Inténtelo de nuevo en un momento, o llame a Distrisel." };
  }
  audit({
    action: `${enlace.tipo}.codigo_enviado`,
    entity: enlace.tipo === "cotizacion" ? "cotizacion" : "order",
    entityId: enlace.cotizacion_id ?? enlace.pedido_id,
    detail: `${canal} a ${enmascararTelefono(enlace.telefono)}`,
  });
  return { ok: true, destino: enmascararTelefono(enlace.telefono), canal, minutos };
}

export type ResultadoCodigo = "ok" | "incorrecto" | "caducado" | "sin_codigo" | "agotado";

/**
 * Comprueba un código contra el último reto vivo del enlace. Síncrona de punta a
 * punta, como el límite de intentos que la rodea: entre leer el reto y anotar el
 * fallo no se cuela otra petición.
 */
export function comprobarCodigo(enlace: Pick<Enlace, "id">, codigo: string): ResultadoCodigo {
  const reto = db
    .prepare(
      `SELECT * FROM retos_verificacion
        WHERE enlace_id = ? AND usado_el IS NULL AND anulado_el IS NULL AND codigo_hash IS NOT NULL
        ORDER BY id DESC LIMIT 1`,
    )
    .get(enlace.id) as Reto | undefined;
  if (!reto) return "sin_codigo";
  const vencido = (db.prepare("SELECT ? <= datetime('now') AS v").get(reto.vence_el) as { v: number }).v;
  if (vencido) return "caducado";

  const limpio = codigo.replace(/\D/g, "");
  const esperado = Buffer.from(reto.codigo_hash!, "hex");
  const recibido = Buffer.from(firma(reto.id, limpio), "hex");
  if (limpio.length === 6 && timingSafeEqual(esperado, recibido)) {
    // Una sola vez: usado, ya no vale para otra sesión.
    db.prepare("UPDATE retos_verificacion SET usado_el = datetime('now') WHERE id = ?").run(reto.id);
    db.prepare("UPDATE enlaces_privados SET verificado_el = datetime('now') WHERE id = ?").run(enlace.id);
    return "ok";
  }
  const intentos = reto.intentos + 1;
  db.prepare(
    `UPDATE retos_verificacion SET intentos = ?,
            anulado_el = CASE WHEN ? >= ? THEN datetime('now') ELSE anulado_el END
      WHERE id = ?`,
  ).run(intentos, intentos, INTENTOS_POR_CODIGO, reto.id);
  return intentos >= INTENTOS_POR_CODIGO ? "agotado" : "incorrecto";
}

export const MENSAJE_CODIGO: Record<Exclude<ResultadoCodigo, "ok">, string> = {
  incorrecto: "El código no es correcto.",
  caducado: "El código venció. Pida uno nuevo.",
  sin_codigo: "Primero pida el código: se lo enviamos a su teléfono.",
  agotado: "Demasiados intentos con ese código. Pida uno nuevo.",
};

/** El último código pedido, para decir en la página a dónde se envió y cuándo vence. */
export function ultimoReto(enlaceId: number): { canal: CanalCodigo; vence_el: string; vivo: boolean } | null {
  const r = db
    .prepare(
      `SELECT canal, vence_el, (usado_el IS NULL AND anulado_el IS NULL AND vence_el > datetime('now')) AS vivo
         FROM retos_verificacion WHERE enlace_id = ? AND codigo_hash IS NOT NULL ORDER BY id DESC LIMIT 1`,
    )
    .get(enlaceId) as { canal: CanalCodigo; vence_el: string; vivo: number } | undefined;
  return r ? { canal: r.canal, vence_el: r.vence_el, vivo: Boolean(r.vivo) } : null;
}
