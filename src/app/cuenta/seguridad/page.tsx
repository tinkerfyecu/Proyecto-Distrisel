import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { PanelSeguridad } from "@/components/seguridad/panel";
import { requireRole } from "@/lib/auth";

export const metadata: Metadata = { title: "Seguridad" };

export default async function SeguridadClientePage() {
  const user = await requireRole("customer");

  return (
    <>
      <PageHeader
        title="Seguridad"
        description="Proteja su cuenta con un segundo factor además de la contraseña."
      />
      <PanelSeguridad user={user} />
    </>
  );
}
