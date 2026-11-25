import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { TicketForm } from "./ticket-form";
import { Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Nuevo ticket" };

export default async function NuevoTicketPage() {
  await requireRole("customer");

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Abrir un ticket de soporte"
        description="Describa su caso y un ejecutivo de Distrisel le responderá desde este mismo portal."
      />

      <Card className="p-6 sm:p-8">
        <TicketForm />
      </Card>
    </div>
  );
}
