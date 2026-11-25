import type { Metadata } from "next";
import { sectorCatalogo } from "@/lib/catalogo-inicial";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { listProducts, parseSectors } from "@/lib/data";
import { toggleProductAction } from "@/app/actions/admin";
import { formatQuantity } from "@/lib/format";
import { Badge, Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Productos" };

export default async function AdminProductosPage() {
  await requireRole("admin");
  const products = listProducts(true);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Productos"
        description="Lo que edite aquí se refleja en el catálogo público y en la base de conocimiento del asistente virtual."
        actions={
          <Link href="/admin/productos/nuevo" className="btn btn-primary">
            Nuevo producto
          </Link>
        }
      />

      <ul className="space-y-4">
        {products.map((p) => (
          <li key={p.id}>
            <Card className="p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold">{p.name}</h2>
                    <Badge
                      className={
                        p.active
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                          : "border-border-base bg-surface-muted text-fg-subtle"
                      }
                    >
                      {p.active ? "Visible" : "Oculto"}
                    </Badge>
                    <Badge className="border-border-base bg-surface-muted text-fg-muted" data-sector-admin={p.sector ?? ""}>
                      {sectorCatalogo(p.sector)?.nombre ?? "Sin sector"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-fg-subtle">{p.tagline}</p>
                  <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-fg-muted">
                    {p.summary}
                  </p>

                  <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-fg-subtle">
                    <div className="flex gap-1.5">
                      <dt>Enlace:</dt>
                      <dd className="font-mono">/productos/{p.slug}</dd>
                    </div>
                    <div className="flex gap-1.5">
                      <dt>Mínimo:</dt>
                      <dd>
                        {formatQuantity(p.min_order, p.unit)}
                      </dd>
                    </div>
                    <div className="flex gap-1.5">
                      <dt>Sectores:</dt>
                      <dd>{parseSectors(p).length}</dd>
                    </div>
                    <div className="flex gap-1.5">
                      <dt>Orden:</dt>
                      <dd>{p.sort_order}</dd>
                    </div>
                  </dl>
                </div>

                <div className="flex shrink-0 flex-wrap gap-2">
                  <Link
                    href={`/admin/productos/${p.id}`}
                    className="btn btn-outline btn-sm"
                  >
                    Editar
                  </Link>
                  <form action={toggleProductAction}>
                    <input type="hidden" name="productId" value={p.id} />
                    <button type="submit" className="btn btn-ghost btn-sm">
                      {p.active ? "Ocultar" : "Mostrar"}
                    </button>
                  </form>
                  <Link
                    href={`/productos/${p.slug}`}
                    className="btn btn-ghost btn-sm"
                  >
                    Ver ficha
                  </Link>
                </div>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
