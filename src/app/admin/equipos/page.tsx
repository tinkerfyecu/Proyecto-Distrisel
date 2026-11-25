import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { EQUIPOS } from "@/lib/equipos";
import { listarFotosEquipos, listProducts } from "@/lib/data";
import { FotosEquipos } from "./fotos-form";

export const metadata: Metadata = { title: "Fotografías de equipos" };

/** La base cambia al subir una foto, así que la pantalla no se cachea. */
export const dynamic = "force-dynamic";

export default async function AdminEquiposPage() {
  // El middleware ya deja fuera a quien no es administrador, pero cada página
  // lo comprueba por su cuenta: una plantilla no se vuelve a ejecutar al pasar
  // de una página a otra dentro de ella, y el middleware solo mira la ruta.
  await requireRole("admin");
  const fotos = listarFotosEquipos();
  const productos = listProducts(true);

  const equipos = EQUIPOS.map((eq) => ({
    clave: eq.icon,
    nombre: eq.label,
    producto: productos.find((p) => p.slug === eq.slug)?.name ?? eq.slug,
    cambiada: fotos.get(eq.icon) ?? null,
  }));

  return (
    <>
      <PageHeader
        title="Fotografías de equipos"
        description="Son las imágenes de la sección «Los equipos que abastecemos» de la portada. El equipo que no tenga fotografía muestra la ilustración del producto que lo alimenta, así que se pueden ir cambiando de una en una."
      />
      <FotosEquipos equipos={equipos} />
    </>
  );
}
