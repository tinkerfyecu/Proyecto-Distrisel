import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";

/**
 * «Fotos de equipos» pasó a ser una carpeta de «Imágenes del sitio», donde están
 * también los sectores, los productos y la franja de la portada. Quien tenga
 * guardada esta dirección llega a esa carpeta.
 */
export default async function AdminEquiposPage() {
  await requireRole("admin");
  redirect("/admin/imagenes?carpeta=equipos");
}
