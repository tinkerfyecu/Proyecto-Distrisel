import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { listProducts, listUsers } from "@/lib/data";
import { Card, PageHeader } from "@/components/ui";
import { NuevaCotizacionPersonalForm } from "./nueva-form";

export const metadata: Metadata = { title: "Registrar solicitud de cotización" };

/** Una solicitud que llegó por teléfono, correo o en una visita: queda en el mismo sistema. */
export default async function NuevaCotizacionPersonalPage() {
  await requireStaff();
  const clientes = listUsers({ role: "customer" })
    .filter((u) => u.status !== "suspended")
    .map((u) => ({ id: u.id, nombre: `${u.company ?? u.name} · ${u.name}` }));
  const productos = listProducts().map((p) => ({ id: p.id, name: p.name }));
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Registrar solicitud de cotización"
        description="Para un cliente con cuenta, elíjalo: la cotización será suya y la verá en su cuenta. Para alguien sin cuenta, escriba su contacto; la verá con un enlace privado."
      />
      <Card className="p-6 sm:p-8">
        <NuevaCotizacionPersonalForm clientes={clientes} productos={productos} />
      </Card>
    </div>
  );
}
