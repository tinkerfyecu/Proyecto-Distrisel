import bcrypt from "bcryptjs";

/**
 * Comparación de contraseñas, aparte de `auth.ts` para poder medirla.
 *
 * `auth.ts` es solo de servidor y no se deja importar desde un guion; esto sí, y
 * así `prueba-cripto.mjs` cronometra la comparación de verdad, en el mismo
 * proceso. Medida desde el navegador, el ruido de pintar cada respuesta tapaba
 * los 50 ms que se querían ver.
 */

/**
 * Hash contra el que se compara cuando el correo no existe.
 *
 * Tiene que ser un hash de verdad, con el mismo coste que los guardados. El que
 * había era una cadena con forma de hash pero de longitud inválida, y bcryptjs
 * la descartaba sin calcular nada: un correo inexistente respondía en 0 ms y uno
 * registrado en 90, así que cronometrando se sabía quién tiene cuenta.
 */
let senuelo: string | null = null;
function hashSenuelo(): string {
  senuelo ??= bcrypt.hashSync(crypto.randomUUID(), 10);
  return senuelo;
}

/** Sin hash guardado —el correo no existe— tarda lo mismo y dice que no. */
export function compararContrasena(texto: string, guardado: string | null | undefined): boolean {
  return bcrypt.compareSync(texto, guardado ?? hashSenuelo());
}
