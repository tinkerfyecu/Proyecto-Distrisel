/**
 * El cliente de la API de WhatsApp: manda una petición ya armada y dice, sin
 * ambigüedad, qué pasó con ella.
 *
 * Lo que importa no es solo «salió» o «no salió»: hay un tercer caso, y es el
 * peligroso. Si la petición llegó a Meta pero la respuesta no volvió (se agotó
 * la espera, se cortó la conexión a mitad), el mensaje puede haberle llegado al
 * cliente. Reintentarlo a ciegas lo duplicaría. Ese caso es «incierto» y nadie
 * lo reenvía solo: lo resuelve el aviso de estado de Meta, que trae de vuelta
 * nuestra referencia (`biz_opaque_callback_data`), o una persona que decide.
 *
 *   aceptado    Meta lo aceptó; trae su identificador (wamid)
 *   rechazado   Meta contestó con un error: no se envió. Unos se pueden
 *               reintentar más tarde (límite de envíos, avería de Meta) y otros
 *               no (fuera de la ventana de 24 h, número inválido, token caducado)
 *   incierto    no se sabe: no se reintenta solo
 *   bloqueado   no se intentó: WhatsApp apagado, modo de prueba, https…
 *
 * Nunca escribe en el registro ni devuelve el token: los detalles son nuestro
 * texto, el código de error de Meta y su título.
 *
 * Puro: sin base ni «server-only». Lo usan la plataforma, el vigía y los recorridos.
 */
import type { Peticion } from "../avisos/mensajeria.ts";
import { direccionSegura } from "../integraciones/direccion-segura.ts";
import { destinoPermitido, type ConfigWhatsapp } from "./config.ts";

export type ResultadoEnvio =
  | { tipo: "aceptado"; id: string | null }
  | { tipo: "rechazado"; reintentable: boolean; codigo: number | null; detalle: string }
  | { tipo: "incierto"; detalle: string }
  | { tipo: "bloqueado"; detalle: string };

/**
 * Errores de Meta que dicen «ahora no, más tarde sí»: límites de envío y averías
 * pasajeras. Los demás (131047 fuera de ventana, 131026 no entregable, 132xxx de
 * plantillas, 190 token…) no se arreglan reintentando.
 */
const REINTENTABLES_META = new Set([1, 2, 4, 17, 341, 80007, 130429, 131000, 131016, 131056, 133004]);

/** Fallos de red que pasan antes de que la petición salga: seguro que no llegó. */
const ANTES_DE_SALIR = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ENETUNREACH", "EHOSTUNREACH", "UND_ERR_CONNECT_TIMEOUT"]);

const recortar = (t: unknown, n = 160) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);

export interface OpcionesEnvio {
  /** El número de destino en E.164, para el modo de prueba. */
  destino: string;
  /** Un motivo para no enviar (p. ej. la persona pidió la baja). */
  bloqueo?: string | null;
  proveedor?: "meta" | "twilio";
}

export async function enviarWhatsapp(cfg: ConfigWhatsapp, p: Peticion, o: OpcionesEnvio): Promise<ResultadoEnvio> {
  const permitido = destinoPermitido(cfg, o.destino);
  if (!permitido.ok) return { tipo: "bloqueado", detalle: permitido.motivo };
  if (o.bloqueo) return { tipo: "bloqueado", detalle: o.bloqueo };
  if (!direccionSegura(p.url)) return { tipo: "bloqueado", detalle: "la dirección del proveedor tiene que ser https" };
  const nombre = (o.proveedor ?? cfg.proveedor) === "twilio" ? "Twilio" : "Meta";

  let r: Response;
  try {
    r = await fetch(p.url, { method: p.method, headers: p.headers, body: p.body, signal: AbortSignal.timeout(cfg.timeoutMs) });
  } catch (e) {
    const err = e as Error & { cause?: { code?: string } };
    const codigo = err.cause?.code ?? "";
    if (ANTES_DE_SALIR.has(codigo)) {
      return { tipo: "rechazado", reintentable: true, codigo: null, detalle: `no se pudo conectar con ${nombre} (${codigo})` };
    }
    const motivo = err.name === "TimeoutError" || err.name === "AbortError"
      ? `${nombre} no contestó en ${Math.round(cfg.timeoutMs / 1000)} s`
      : `se cortó la conexión con ${nombre}${codigo ? ` (${codigo})` : ""}`;
    return { tipo: "incierto", detalle: `${motivo}: puede haberse enviado` };
  }

  const cuerpo = (await r.json().catch(() => null)) as
    | { messages?: { id?: string }[]; sid?: string; error?: { code?: number; message?: string; error_data?: { details?: string } }; code?: number; message?: string }
    | null;
  if (r.ok) {
    const id = nombre === "Meta" ? cuerpo?.messages?.[0]?.id : cuerpo?.sid;
    return { tipo: "aceptado", id: typeof id === "string" && id ? id : null };
  }
  const codigo = nombre === "Meta" ? (cuerpo?.error?.code ?? null) : (cuerpo?.code ?? null);
  const reintentable =
    r.status === 429 || r.status >= 500 || (nombre === "Meta" && codigo !== null && REINTENTABLES_META.has(codigo));
  const titulo = recortar(nombre === "Meta" ? cuerpo?.error?.message : cuerpo?.message);
  return {
    tipo: "rechazado",
    reintentable,
    codigo,
    detalle: `${nombre} respondió ${r.status}${codigo !== null ? ` (código ${codigo})` : ""}${titulo ? `: ${titulo}` : ""}`,
  };
}

/** Una consulta de lectura a la Graph API (el estado del número, las plantillas). */
export async function consultarMeta(
  cfg: ConfigWhatsapp,
  ruta: string,
): Promise<{ ok: true; datos: unknown } | { ok: false; detalle: string }> {
  if (!cfg.meta) return { ok: false, detalle: cfg.falta ?? "Meta sin configurar" };
  const url = `${cfg.meta.url}/${cfg.meta.version}/${ruta}`;
  if (!direccionSegura(url)) return { ok: false, detalle: "la dirección de Meta tiene que ser https" };
  try {
    const r = await fetch(url, { headers: { authorization: `Bearer ${cfg.meta.token}` }, signal: AbortSignal.timeout(cfg.timeoutMs) });
    const datos = (await r.json().catch(() => null)) as { error?: { code?: number; message?: string } } | null;
    if (!r.ok) {
      return { ok: false, detalle: `Meta respondió ${r.status}${datos?.error?.code ? ` (código ${datos.error.code})` : ""}${datos?.error?.message ? `: ${recortar(datos.error.message)}` : ""}` };
    }
    return { ok: true, datos };
  } catch (e) {
    return { ok: false, detalle: (e as Error).name === "TimeoutError" ? "Meta no contestó a tiempo" : "no se pudo conectar con Meta" };
  }
}
