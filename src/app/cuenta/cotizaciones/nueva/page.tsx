import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { getPreferences, listProducts } from "@/lib/data";
import { Card, PageHeader } from "@/components/ui";
import { NuevaCotizacionForm } from "./nueva-form";

export const metadata: Metadata = { title: "Pedir cotización" };

export default async function NuevaCotizacionPage() {
  const user = await requireRole("customer");
  const prefs = getPreferences(user.id);
  const productos = listProducts().map((p) => ({ id: p.id, name: p.name, unit: p.unit }));
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Pedir cotización"
        description="Indique el combustible, el volumen y el punto de entrega. Un ejecutivo le prepara la oferta y le avisa aquí y por correo, sin precios en el correo."
      />
      <Card className="p-6 sm:p-8">
        <NuevaCotizacionForm
          productos={productos}
          productoInicial={prefs?.default_product_id ?? undefined}
          direccionInicial={prefs?.delivery_address ?? undefined}
        />
      </Card>
    </div>
  );
}
