import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { getPreferences, listProducts, listStaff, listUsers } from "@/lib/data";
import { SaleForm } from "./sale-form";
import { Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Registrar venta" };
export const dynamic = "force-dynamic";

export default async function NuevaVentaPage() {
  const user = await requireStaff();

  const clientes = listUsers({ role: "customer" })
    .filter((c) => c.status !== "suspended")
    .map((c) => {
      const prefs = getPreferences(c.id);
      return {
        id: c.id,
        name: c.name,
        company: c.company,
        status: c.status,
        direccion: prefs?.delivery_address ?? null,
        productoHabitual: prefs?.default_product_id ?? null,
      };
    });

  const productos = listProducts().map((p) => ({
    id: p.id,
    name: p.name,
    unit: p.unit,
    minOrder: p.min_order,
  }));

  const ejecutivos = listStaff().map((e) => ({ id: e.id, name: e.name }));

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Registrar una venta"
        description="Para los pedidos que llegan por teléfono, WhatsApp, correo o en una visita comercial. Queda igual que si el cliente la hubiera pedido desde el portal: él la ve en su panel."
        actions={
          <Link href="/portal/pedidos" className="btn btn-outline">
            Volver
          </Link>
        }
      />

      <Card className="p-6">
        <SaleForm
          clientes={clientes}
          productos={productos}
          ejecutivos={ejecutivos}
          yoId={user.id}
        />
      </Card>
    </div>
  );
}
