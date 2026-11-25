import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { getProduct, parseSectors } from "@/lib/data";
import { ProductForm } from "../product-form";
import { Card, PageHeader } from "@/components/ui";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const product = getProduct(Number(id));
  return { title: product ? `Editar ${product.name}` : "Producto" };
}

export default async function EditarProductoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [, { id }] = await Promise.all([requireRole("admin"), params]);

  const productId = Number(id);
  if (!Number.isInteger(productId)) notFound();

  const product = getProduct(productId);
  if (!product) notFound();

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={`Editar ${product.name}`}
        description="Los cambios se publican de inmediato en el sitio público."
      />
      <Card className="p-6 sm:p-8">
        <ProductForm
          product={{
            id: product.id,
            slug: product.slug,
            name: product.name,
            tagline: product.tagline,
            category: product.category,
            summary: product.summary,
            characteristics: product.characteristics,
            uses: product.uses,
            sectors: parseSectors(product).join(", "),
            unit: product.unit,
            minOrder: product.min_order,
            accent: product.accent,
            sortOrder: product.sort_order,
            active: product.active === 1,
            sector: product.sector,
            hojaSeguridad: product.hoja_seguridad,
          }}
        />
      </Card>
    </div>
  );
}
