/**
 * Si se puede hablar con un sistema externo en esa dirección. Solo por https:
 * por http viajarían en claro el token de Listo Soft y los datos de cada
 * cliente y cada factura, y bastaría una errata al configurarlo. La excepción
 * es la propia máquina —localhost—, que no cruza ninguna red y es donde corren
 * las pruebas.
 *
 * Sin «server-only» para poder probarlo en el mismo proceso que los recorridos.
 */
export function direccionSegura(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol === "https:") return true;
  return u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
}
