import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { getPreferences, listProducts } from "@/lib/data";
import { PreferencesForm } from "./preferences-form";
import { Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Preferencias" };

export default async function PreferenciasPage() {
  const user = await requireRole("customer");
  const prefs = getPreferences(user.id);
  const products = listProducts().map((p) => ({ id: p.id, name: p.name }));

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Preferencias"
        description="Guarde los datos que usa habitualmente para agilizar sus solicitudes."
      />

      <Card className="p-6 sm:p-8">
        <PreferencesForm prefs={prefs} products={products} />
      </Card>
    </div>
  );
}
