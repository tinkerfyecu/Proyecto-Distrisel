import "server-only";
import { descifrarSecreto } from "../totp";
import { direccionSegura } from "../integraciones/direccion-segura";
import {
  correoEnviado,
  correoFallido,
  correosPorEnviar,
  mensajeCaducado,
  mensajeSaliente,
  soltarCorreosColgados,
  tomarCorreo,
  type CorreoSaliente,
} from "../datos/avisos";
import {
  configuracionMensajeria,
  peticionMeta,
  peticionTwilio,
  type Peticion,
} from "./mensajeria";

/**
 * Envío de la bandeja de avisos: correos, SMS y WhatsApp.
 *
 * Cada canal sale solo si su proveedor está configurado; si no, sus mensajes
 * esperan en la bandeja (Administración → Integraciones los cuenta) y la
 * plataforma funciona igual. Correo:
 *
 *   CORREO_API_URL     https://api.resend.com/emails, u otro con la misma forma
 *   CORREO_API_CLAVE   la clave del proveedor (va como «Bearer»)
 *   CORREO_REMITENTE   «Distrisel <avisos@su-dominio>»
 *
 * SMS y WhatsApp: ver `mensajeria.ts`. Todo proveedor tiene que ir por https:
 * por http viajarían en claro sus claves, los enlaces privados y los códigos.
 */

export function correoConfigurado(): boolean {
  return Boolean(
    process.env.CORREO_API_URL && process.env.CORREO_API_CLAVE && process.env.CORREO_REMITENTE,
  );
}

/** Los canales que hoy pueden enviar. */
export function canalesActivos(): ("correo" | "sms" | "whatsapp")[] {
  const m = configuracionMensajeria();
  return [
    ...(correoConfigurado() ? (["correo"] as const) : []),
    ...(m.sms ? (["sms"] as const) : []),
    ...(m.whatsapp ? (["whatsapp"] as const) : []),
  ];
}

async function hacer(p: Peticion, nombre: string): Promise<void> {
  if (!direccionSegura(p.url)) throw new Error(`La dirección de ${nombre} tiene que ser https`);
  const respuesta = await fetch(p.url, {
    method: p.method,
    headers: p.headers,
    body: p.body,
    signal: AbortSignal.timeout(15000),
  });
  if (!respuesta.ok) throw new Error(`${nombre} respondió ${respuesta.status}`);
}

/** El código de un mensaje de verificación, para las plantillas que lo piden aparte. */
function codigoDe(texto: string): string {
  return texto.match(/\b\d{6}\b/)?.[0] ?? "";
}

async function enviarUno(c: CorreoSaliente, cuerpo: string): Promise<void> {
  if (c.canal === "correo") {
    await hacer(
      {
        url: process.env.CORREO_API_URL!,
        method: "POST",
        headers: {
          authorization: `Bearer ${process.env.CORREO_API_CLAVE}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.CORREO_REMITENTE,
          to: [c.destinatario],
          subject: c.asunto,
          text: cuerpo,
        }),
      },
      "el proveedor de correo",
    );
    return;
  }
  const m = configuracionMensajeria();
  if (c.canal === "sms") {
    if (!m.sms) throw new Error("SMS sin configurar");
    await hacer(
      peticionTwilio(m.sms.twilio, { canal: "sms", destino: c.destinatario, texto: cuerpo, codigo: codigoDe(cuerpo) }),
      "Twilio",
    );
    return;
  }
  if (!m.whatsapp) throw new Error("WhatsApp sin configurar");
  if (m.whatsapp.proveedor === "meta") {
    await hacer(peticionMeta(m.whatsapp.meta, { destino: c.destinatario, codigo: codigoDe(cuerpo) }), "Meta");
  } else {
    await hacer(
      peticionTwilio(m.whatsapp.twilio, { canal: "whatsapp", destino: c.destinatario, texto: cuerpo, codigo: codigoDe(cuerpo) }),
      "Twilio",
    );
  }
}

/**
 * Intenta un mensaje de la bandeja. Lo toma solo si nadie lo tomó —dos pasadas a
 * la vez no lo mandan dos veces— y, si caducó, lo da por perdido sin mandarlo.
 */
async function intentar(c: CorreoSaliente): Promise<boolean> {
  if (c.caduca_el && c.caduca_el <= new Date().toISOString().slice(0, 19).replace("T", " ")) {
    mensajeCaducado(c.id);
    return false;
  }
  if (!tomarCorreo(c.id)) return false;
  const cuerpo = c.cifrado ? descifrarSecreto(c.cuerpo) : c.cuerpo;
  if (cuerpo == null) {
    // Cambió SESSION_SECRET: el contenido ya no se puede leer. Se deja el
    // error a la vista en lugar de mandar un mensaje vacío.
    correoFallido(c.id, "no se pudo descifrar (¿cambió SESSION_SECRET?)");
    return false;
  }
  try {
    await enviarUno(c, cuerpo);
    correoEnviado(c.id);
    return true;
  } catch (e) {
    correoFallido(c.id, e instanceof Error ? e.message : String(e));
    return false;
  }
}

let enCurso: Promise<number> | null = null;

/** Envía lo que toque por los canales activos. Una pasada a la vez; devuelve cuántos salieron. */
export function enviarCorreosPendientes(): Promise<number> {
  const canales = canalesActivos();
  if (!canales.length) return Promise.resolve(0);
  if (enCurso) return enCurso;
  enCurso = (async () => {
    soltarCorreosColgados();
    let enviados = 0;
    for (const c of correosPorEnviar(canales)) if (await intentar(c)) enviados++;
    return enviados;
  })().finally(() => {
    enCurso = null;
  });
  return enCurso;
}

/**
 * Envía ya un mensaje concreto y dice si salió. Para los códigos: la persona
 * está esperando delante de la pantalla, y si el proveedor falla hay que
 * decírselo ahora, no reintentarlo cuando el código ya haya vencido.
 */
export async function enviarMensajeAhora(id: number): Promise<boolean> {
  const c = mensajeSaliente(id);
  if (!c || !canalesActivos().includes(c.canal)) return false;
  return intentar(c);
}

/** Tras anotar mensajes: se lanzan sin esperar. La acción ya terminó pase lo que pase. */
export function despacharCorreos(): void {
  void enviarCorreosPendientes().catch(() => {});
}
