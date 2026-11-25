import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { ProductForm } from "../product-form";
import { Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Nuevo producto" };

export default async function NuevoProductoPage() {
  await requireRole("admin");

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Nuevo producto"
        description="Se publicará en el catálogo y pasará a formar parte de la base de conocimiento del asistente virtual."
      />
      <Card className="p-6 sm:p-8">
        <ProductForm />
      </Card>
    </div>
  );
}
