/**
 * A dónde se puede mandar a alguien después de entrar o de confirmar: solo a
 * una ruta de este mismo sitio. Si no, un enlace como
 * `/ingresar?next=//sitio-falso.com` serviría para que, tras escribir la
 * contraseña en el sitio de verdad, la persona acabara en uno que lo imita.
 *
 * Además de «//», los navegadores tratan «/\» como el comienzo de otro sitio,
 * y quitan tabuladores y saltos de línea antes de leer la dirección. La versión
 * anterior solo miraba «//»: `/\sitio-falso.com` pasaba.
 *
 * Sin «server-only» para poder probarlo en el mismo proceso que los recorridos.
 */
export function destinoSeguro(next: string | undefined | null, otro: string): string {
  if (!next) return otro;
  if (/[\u0000-\u001f\u007f\\]/.test(next)) return otro;
  if (!next.startsWith("/") || next.startsWith("//")) return otro;
  return next;
}
