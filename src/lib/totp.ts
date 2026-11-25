import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Códigos de un solo uso por tiempo (TOTP, RFC 6238), que es lo que leen
 * Google Authenticator, Authy, 1Password y Microsoft Authenticator.
 *
 * No hay servicio de por medio ni cuenta de Google: el servidor y el teléfono
 * comparten un secreto y cada uno calcula seis dígitos a partir del reloj. Por
 * eso funciona sin conexión y por eso el usuario puede elegir la aplicación que
 * prefiera.
 *
 * El secreto se guarda cifrado: si alguien se lleva el archivo de la base de
 * datos, con el secreto en claro podría generar códigos válidos y el segundo
 * factor no serviría de nada.
 *
 * No lleva `server-only`: al depender de `node:crypto` ya no puede acabar en el
 * paquete del navegador, y así los recorridos de prueba pueden importar el
 * mismo código para calcular los códigos que teclean.
 */

export const DIGITOS = 6;
export const PERIODO = 30; // segundos
export const EMISOR = "Distrisel";

/** Ventana de tolerancia: un paso antes y uno después (±30 s de desfase). */
export const VENTANA = 1;

/* ------------------------------------------------------------- base32 ---- */

const ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function aBase32(bytes: Uint8Array): string {
  let bits = 0;
  let valor = 0;
  let salida = "";
  for (const b of bytes) {
    valor = (valor << 8) | b;
    bits += 8;
    while (bits >= 5) {
      salida += ALFABETO[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) salida += ALFABETO[(valor << (5 - bits)) & 31];
  return salida;
}

export function deBase32(texto: string): Buffer {
  const limpio = texto.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let valor = 0;
  const salida: number[] = [];
  for (const c of limpio) {
    valor = (valor << 5) | ALFABETO.indexOf(c);
    bits += 5;
    if (bits >= 8) {
      salida.push((valor >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(salida);
}

/* -------------------------------------------------------------- código --- */

/** Paso de tiempo actual: el contador que comparten servidor y teléfono. */
export function pasoActual(ahora: number = Date.now()): number {
  return Math.floor(ahora / 1000 / PERIODO);
}

/** Los seis dígitos que corresponden a un secreto y un paso. */
export function codigoPara(secretoBase32: string, paso: number): string {
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(paso));

  const mac = createHmac("sha1", deBase32(secretoBase32)).update(contador).digest();

  // Truncado dinámico: los cuatro últimos bits dicen dónde empieza el número.
  const inicio = mac[mac.length - 1] & 0x0f;
  const binario =
    ((mac[inicio] & 0x7f) << 24) |
    (mac[inicio + 1] << 16) |
    (mac[inicio + 2] << 8) |
    mac[inicio + 3];

  return String(binario % 10 ** DIGITOS).padStart(DIGITOS, "0");
}

/**
 * Comprueba un código dentro de la ventana de tolerancia y devuelve el paso
 * que coincidió, o `null`. El paso se devuelve para poder guardarlo y rechazar
 * el mismo código si lo reenvían: dentro de sus 30 segundos, un código robado
 * de la pantalla del teléfono valdría dos veces.
 */
export function verificarCodigo(
  secretoBase32: string,
  codigo: string,
  opciones: { ahora?: number; ultimoPaso?: number } = {},
): number | null {
  const limpio = codigo.replace(/\D/g, "");
  if (limpio.length !== DIGITOS) return null;

  const centro = pasoActual(opciones.ahora ?? Date.now());
  const ultimo = opciones.ultimoPaso ?? 0;

  for (let d = -VENTANA; d <= VENTANA; d++) {
    const paso = centro + d;
    if (paso <= ultimo) continue; // ya se usó: no se acepta de nuevo
    if (iguales(codigoPara(secretoBase32, paso), limpio)) return paso;
  }
  return null;
}

/** Comparación de tiempo constante, para no filtrar dígitos acertados. */
function iguales(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/* ---------------------------------------------------------- enrolamiento -- */

/** Secreto nuevo de 20 bytes (160 bits), el tamaño que recomienda el RFC. */
export function generarSecreto(): string {
  return aBase32(randomBytes(20));
}

/**
 * Dirección `otpauth://` que se convierte en QR. El nombre de la cuenta lleva
 * el emisor delante porque así lo muestran las aplicaciones cuando alguien
 * tiene varias cuentas de sitios distintos.
 */
export function uriOtpauth(correo: string, secreto: string): string {
  const etiqueta = encodeURIComponent(`${EMISOR}:${correo}`);
  const parametros = new URLSearchParams({
    secret: secreto,
    issuer: EMISOR,
    algorithm: "SHA1",
    digits: String(DIGITOS),
    period: String(PERIODO),
  });
  return `otpauth://totp/${etiqueta}?${parametros.toString()}`;
}

/** El secreto en grupos de cuatro, para quien lo teclee a mano. */
export function secretoLegible(secreto: string): string {
  return secreto.replace(/(.{4})/g, "$1 ").trim();
}

/* ------------------------------------------------------------- cifrado --- */

function clave(): Buffer {
  const base =
    process.env.SESSION_SECRET ?? "distrisel-clave-de-desarrollo-no-usar-en-produccion";
  // Se deriva de la clave de sesión para no añadir otro secreto que configurar.
  return createHash("sha256").update(`distrisel.totp.v1:${base}`).digest();
}

/** Cifra el secreto para guardarlo: `iv.etiqueta.contenido`, todo en base64. */
export function cifrarSecreto(secreto: string): string {
  const iv = randomBytes(12);
  const cifrador = createCipheriv("aes-256-gcm", clave(), iv);
  const datos = Buffer.concat([cifrador.update(secreto, "utf8"), cifrador.final()]);
  return [iv, cifrador.getAuthTag(), datos].map((b) => b.toString("base64")).join(".");
}

export function descifrarSecreto(guardado: string): string | null {
  try {
    const [iv, etiqueta, datos] = guardado.split(".").map((p) => Buffer.from(p, "base64"));
    const descifrador = createDecipheriv("aes-256-gcm", clave(), iv);
    descifrador.setAuthTag(etiqueta);
    return Buffer.concat([descifrador.update(datos), descifrador.final()]).toString("utf8");
  } catch {
    // Pasa si cambió SESSION_SECRET: el secreto es irrecuperable y hay que
    // volver a enrolar. Se trata como "sin segundo factor", no como un fallo.
    return null;
  }
}

/* -------------------------------------------------- códigos de respaldo --- */

export const CODIGOS_RESPALDO = 8;

/** Códigos de un solo uso para cuando se pierde el teléfono. */
export function generarCodigosRespaldo(): string[] {
  return Array.from({ length: CODIGOS_RESPALDO }, () => {
    // Sin vocales ni caracteres que se confundan al copiarlos a mano.
    const letras = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = randomBytes(10);
    const texto = Array.from(bytes, (b) => letras[b % letras.length]).join("");
    return `${texto.slice(0, 5)}-${texto.slice(5)}`;
  });
}

export function normalizarRespaldo(codigo: string): string {
  return codigo.toUpperCase().replace(/[^A-Z0-9]/g, "");
}
