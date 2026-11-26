import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui";
import { EscenaLlegada, IlustracionProducto } from "@/components/illustrations";
import { requireRole } from "@/lib/auth";
import { listarImagenesSitio, listProducts } from "@/lib/data";
import { CARPETAS, MEDIDAS, huecosDeImagen } from "@/lib/imagenes";
import { GestorImagenes, type HuecoConFoto } from "./gestor";

export const metadata: Metadata = { title: "Imágenes del sitio" };

/** La base cambia al subir una foto, así que la pantalla no se cachea. */
export const dynamic = "force-dynamic";

export default async function AdminImagenesPage({
  searchParams,
}: {
  searchParams: Promise<{ carpeta?: string }>;
}) {
  // El middleware ya deja fuera a quien no es administrador, pero cada página
  // lo comprueba por su cuenta: una plantilla no se vuelve a ejecutar al pasar
  // de una página a otra dentro de ella, y el middleware solo mira la ruta.
  await requireRole("admin");
  const { carpeta } = await searchParams;
  const fotos = listarImagenesSitio();
  const huecos = huecosDeImagen(listProducts(true));

  const lista: HuecoConFoto[] = huecos.map((h) => ({
    ...h,
    medida: MEDIDAS[h.formato],
    foto: fotos.get(h.clave) ?? null,
  }));

  // El dibujo de cada hueco se pinta aquí, en el servidor, y viaja ya hecho: así
  // las ilustraciones no engordan el código que descarga el navegador.
  const ilustraciones: Record<string, ReactNode> = {};
  for (const h of huecos) {
    ilustraciones[h.clave] =
      h.ilustracion.tipo === "llegada" ? (
        <EscenaLlegada className="block h-full w-full" />
      ) : (
        <IlustracionProducto
          slug={h.ilustracion.slug}
          sector={h.ilustracion.sector}
          escena={h.ilustracion.escena}
          className="block h-full w-full"
        />
      );
  }

  return (
    <>
      <PageHeader
        title="Imágenes del sitio"
        description="Cada dibujo del sitio admite una fotografía que lo sustituye. Están ordenadas en carpetas según dónde se ven; al quitar una fotografía vuelve el dibujo, así que se pueden ir cambiando de una en una."
      />
      <GestorImagenes
        carpetas={CARPETAS}
        huecos={lista}
        ilustraciones={ilustraciones}
        carpetaInicial={CARPETAS.some((c) => c.clave === carpeta) ? carpeta! : "todas"}
      />
    </>
  );
}
