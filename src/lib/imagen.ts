/**
 * El tipo de una imagen por sus primeros bytes, no por lo que diga quien la
 * sube. La cabecera `data:image/png` la escribe el navegador —o quien lo
 * imite— y puede decir lo que quiera: un HTML o un SVG con guiones etiquetado
 * como PNG. Aquí se mira la firma del propio archivo.
 *
 * Sin «server-only» para poder probarlo en el mismo proceso que los recorridos.
 */
export type TipoImagen = "image/jpeg" | "image/png" | "image/webp";

export function tipoDeImagen(bytes: Uint8Array): TipoImagen | null {
  const empieza = (...firma: number[]) => firma.every((b, i) => bytes[i] === b);
  if (bytes.length >= 3 && empieza(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (bytes.length >= 8 && empieza(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  // RIFF <tamaño> WEBP
  if (
    bytes.length >= 12 &&
    empieza(0x52, 0x49, 0x46, 0x46) &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}
