import type { Metadata } from "next";
import Link from "next/link";
import { listProducts, parseSectors, parseSpecs } from "@/lib/data";
import { SectionHeading } from "@/components/ui";
import { IlustracionProducto } from "@/components/illustrations";
import { formatQuantity } from "@/lib/format";

export const metadata: Metadata = {
  title: "Productos",
  description:
    "Diesel 2, Fuel Oil No. 4 y MDO2 Nacional: características, usos y sectores atendidos por Distrisel en Ecuador.",
  alternates: { canonical: "/productos" },
};

export default function ProductosPage() {
  const products = listProducts();

  return (
    <>
      <header className="border-b border-border-base bg-bg-elevated">
        <div className="container-page py-16 sm:py-20">
          <SectionHeading
            eyebrow="Catálogo"
            title="Productos"
            description="Comercializamos combustibles para el sector industrial y naviero del Ecuador. Consulte la ficha de cada producto para conocer sus características y usos."
          />
        </div>
      </header>

      <div className="container-page py-16 sm:py-20">
        <div className="space-y-8">
          {products.map((p) => {
            const specs = parseSpecs(p).slice(0, 4);
            const sectors = parseSectors(p);
            const accent = p.accent === "accent";

            return (
              <article
                key={p.id}
                className="card overflow-hidden lg:grid lg:grid-cols-[1.6fr_1fr]"
              >
                <div className="p-7 sm:p-9">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`badge ${
                        accent
                          ? "border-accent-500/30 bg-accent-500/10 text-accent-700 dark:text-accent-400"
                          : "border-brand-500/30 bg-brand-500/10 text-brand-700 dark:text-brand-300"
                      }`}
                    >
                      {p.category}
                    </span>
                    <span className="badge border-border-base bg-surface-muted text-fg-muted">
                      Mínimo referencial {formatQuantity(p.min_order, p.unit)}
                    </span>
                  </div>

                  <h2 className="mt-4 text-2xl font-bold sm:text-3xl">
                    {p.name}
                  </h2>
                  <p className="mt-1 text-sm font-medium text-fg-subtle">
                    {p.tagline}
                  </p>
                  <p className="mt-4 leading-relaxed text-fg-muted">
                    {p.summary}
                  </p>

                  {sectors.length > 0 && (
                    <>
                      <h3 className="mt-7 text-xs font-bold uppercase tracking-wider text-fg-subtle">
                        Sectores
                      </h3>
                      <ul className="mt-2.5 flex flex-wrap gap-1.5">
                        {sectors.map((s) => (
                          <li
                            key={s}
                            className="rounded-md bg-surface-muted px-2.5 py-1 text-xs font-medium text-fg-muted"
                          >
                            {s}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}

                  <div className="mt-8 flex flex-wrap gap-3">
                    <Link
                      href={`/productos/${p.slug}`}
                      className="btn btn-primary"
                    >
                      Ficha técnica completa
                    </Link>
                    <Link href={`/solicitar-cotizacion?producto=${p.slug}`} className="btn btn-outline">
                      Solicitar cotización
                    </Link>
                  </div>
                </div>

                <div className="border-t border-border-base bg-surface-muted p-7 sm:p-9 lg:border-l lg:border-t-0">
                  <IlustracionProducto
                    slug={p.slug}
                    className="mb-7 block h-32 w-full"
                  />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-fg-subtle">
                    Datos referenciales
                  </h3>
                  <dl className="mt-4 space-y-3.5">
                    {specs.map((spec) => (
                      <div key={spec.label}>
                        <dt className="text-xs text-fg-subtle">{spec.label}</dt>
                        <dd className="mt-0.5 text-sm font-semibold text-fg">
                          {spec.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </article>
            );
          })}
        </div>

        <p className="mt-10 text-sm leading-relaxed text-fg-subtle">
          Los valores indicados son referenciales y pueden variar según el lote
          y la normativa vigente. Los precios se cotizan caso por caso; solicite
          una cotización para conocer las condiciones aplicables a su operación.
        </p>
      </div>
    </>
  );
}
