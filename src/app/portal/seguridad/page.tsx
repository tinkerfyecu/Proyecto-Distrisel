import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { PanelSeguridad } from "@/components/seguridad/panel";
import { requireStaff } from "@/lib/auth";

export const metadata: Metadata = { title: "Seguridad" };

export default async function SeguridadPersonalPage() {
  const user = await requireStaff();

  return (
    <>
      <PageHeader
        title="Seguridad"
        description="La verificación en dos pasos es obligatoria para el personal de Distrisel."
      />
      <PanelSeguridad user={user} />
    </>
  );
}
