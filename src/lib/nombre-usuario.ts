/**
 * Nombres de usuario: otra forma de escribir quién se es al entrar, con la
 * misma contraseña. Sin «server-only» porque lo usan también la consola de
 * cuentas y los recorridos.
 *
 * Nunca llevan «@»: así, lo que se escribe en «Correo o usuario» se sabe qué es
 * sin buscar dos veces, y un usuario no puede hacerse pasar por el correo de
 * otra persona.
 */

/** De 3 a 30: letras, números, punto, guion y guion bajo; empieza y acaba en letra o número. */
const FORMA = /^[a-z0-9](?:[a-z0-9._-]{1,28})[a-z0-9]$/;

/**
 * Los que no se pueden elegir. «admin» es el de la cuenta de arranque, que lo
 * tiene escrito en su correo: si alguien más se llamara así, entrar con «admin»
 * sería ambiguo. Los demás suenan a la empresa o a soporte y servirían para
 * engañar a un cliente.
 */
export const USUARIOS_RESERVADOS = new Set([
  "admin", "administrador", "administracion", "root", "soporte", "sistema",
  "distrisel", "ventas", "seguridad", "ayuda", "contacto", "info",
]);

export function normalizarUsuario(valor: string): string {
  return valor.trim().toLowerCase();
}

/** null si sirve; si no, el motivo, para enseñarlo tal cual. */
export function problemaConUsuario(valor: string): string | null {
  const v = normalizarUsuario(valor);
  if (v.includes("@")) return "El usuario no puede llevar «@»: para eso está el correo.";
  if (v.length < 3 || v.length > 30) return "Entre 3 y 30 caracteres.";
  if (!FORMA.test(v)) {
    return "Solo letras sin tildes, números, punto, guion y guion bajo; que empiece y acabe en letra o número.";
  }
  if (USUARIOS_RESERVADOS.has(v)) return "Ese nombre está reservado. Elija otro.";
  return null;
}
