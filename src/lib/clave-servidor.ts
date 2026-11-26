/**
 * La clave del servidor, `SESSION_SECRET`, de la que se derivan las demás: la de
 * cifrar los secretos del segundo factor, la de firmar los códigos de los
 * enlaces y la de sellar la bitácora.
 *
 * En desarrollo, sin configurar nada, se usa una clave fija para poder trabajar.
 * En producción no: esa clave está publicada en el código, y cifrar con ella es
 * como no cifrar. Antes cada módulo caía en ella por su cuenta si faltaba la
 * variable; la aplicación no arrancaba sin ella, pero una orden de consola
 * lanzada dentro del contenedor sin la variable sí habría usado la publicada.
 *
 * Pura y sin «server-only»: la usan también los guiones de consola.
 */
export const CLAVE_DESARROLLO = "distrisel-clave-de-desarrollo-no-usar-en-produccion";

export function claveServidor(): string {
  const clave = process.env.SESSION_SECRET?.trim();
  if (clave) return clave;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "SESSION_SECRET no está definida. En producción no hay clave por defecto: defínala en el " +
        "archivo .env del servidor (la misma que usa la plataforma) antes de lanzar esta orden.",
    );
  }
  return CLAVE_DESARROLLO;
}
