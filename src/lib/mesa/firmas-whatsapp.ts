import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Cómo se sabe que un WhatsApp entrante lo manda de verdad el proveedor.
 *
 * La ruta es pública —la llama Meta o Twilio, no una persona con sesión— y lo
 * que llega abre tickets y avisa al equipo. Sin firma, cualquiera podría llenar
 * la mesa de casos falsos a nombre de cualquier número.
 *
 *   Meta     «X-Hub-Signature-256: sha256=<hex>», HMAC-SHA256 de los bytes del
 *            cuerpo tal cual llegaron —no del texto que salga de decodificarlos,
 *            que puede no ser idéntico— con el secreto de la aplicación
 *            (META_APP_SECRET; antes META_WHATSAPP_APP_SECRET).
 *   Twilio   «X-Twilio-Signature: <base64>», HMAC-SHA1 de la dirección pública
 *            de la ruta seguida de cada campo y su valor, ordenados por nombre,
 *            con el token de la cuenta (TWILIO_AUTH_TOKEN).
 *
 * Sin «server-only»: la prueba firma con las mismas funciones.
 */

function iguales(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  // Tiempo constante: si no, la firma se podría adivinar letra a letra.
  return x.length === y.length && timingSafeEqual(x, y);
}

export function firmaMeta(cuerpo: string | Buffer, secreto: string): string {
  return `sha256=${createHmac("sha256", secreto).update(cuerpo).digest("hex")}`;
}

export function firmaMetaValida(cuerpo: string | Buffer, cabecera: string | null, secreto: string): boolean {
  return Boolean(cabecera) && iguales(firmaMeta(cuerpo, secreto), cabecera!.trim().toLowerCase());
}

export function firmaTwilio(url: string, campos: URLSearchParams, token: string): string {
  const ordenados = [...campos.keys()].sort();
  let base = url;
  for (const clave of new Set(ordenados)) for (const valor of campos.getAll(clave)) base += clave + valor;
  return createHmac("sha1", token).update(base).digest("base64");
}

export function firmaTwilioValida(url: string, campos: URLSearchParams, cabecera: string | null, token: string): boolean {
  return Boolean(cabecera) && iguales(firmaTwilio(url, campos, token), cabecera!.trim());
}
