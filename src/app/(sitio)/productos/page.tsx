import type { Metadata } from "next";
import Link from "next/link";
import { listProducts, listarImagenesSitio, parseSectors, parseSpecs, type ImagenSitio } from "@/lib/data";
import { SectionHeading } from "@/components/ui";
import { IlustracionProducto } from "@/components/illustrations";
import { formatQuantity } from "@/lib/format";
import { claveProducto } from "@/lib/imagenes";
import { SECTORES_CATALOGO, volumenMinimoTexto } from "@/lib/catalogo-inicial";
import { PORTAL_HOJAS_SEGURIDAD, hojaSeguridad } from "@/lib/hojas-seguridad";
import type { Product } from "@/lib/types";

export const metadata: Metadata = {
  title: "Productos",
  description:
    "Combustibles para el sector industrial y naviero del Ecuador: Diesel 2, Diesel Premium, Gasolina Extra con Etanol y Fuel Oil, con la hoja de seguridad de cada producto.",
  alternates: { canonical: "/productos" },
};

/**
 * El catálogo por sectores, como lo pidió Distrisel: industrial y naviero, cada
 * uno con sus productos. Desde cada producto se llega a su ficha y, sin pasar
 * por ella, a su hoja de seguridad.
 *
 * Un producto sin sector —uno creado antes de que existiera el campo y que
 * administración no ha clasificado— sale en «Otros productos» en vez de
 * desaparecer del catálogo.
 */
export default function ProductosPage() {
  const products = listProducts();
  // Las fotografías que administración puso en lugar de los dibujos.
  const imagenes = listarImagenesSitio();
  const grupos = [
    ...SECTORES_CATALOGO.map((s) => ({
      clave: s.clave,
      nombre: s.nombre,
      descripcion: s.descripcion,
      productos: products.filter((p) => p.sector === s.clave),
    })),
    {
      clave: "otros",
      nombre: "Otros productos",
      descripcion: "",
      productos: products.filter((p) => !SECTORES_CATALOGO.some((s) => s.clave === p.sector)),
    },
  ].filter((g) => g.productos.length > 0);

  return (
    <>
      <header className="border-b border-border-base bg-bg-elevated">
        <div className="container-page py-16 sm:py-20">
          <SectionHeading
            eyebrow="Catálogo"
            title="Productos"
            description="Vendemos combustibles a dos sectores: el industrial y el naviero. Elija el suyo; cada producto tiene su ficha y la hoja de seguridad de EP PETROECUADOR."
          />
          <nav aria-label="Sectores" className="mt-8 flex flex-wrap gap-2">
            {grupos.map((g) => (
              <a key={g.clave} href={`#${g.clave}`} className="btn btn-outline btn-sm">
                {g.nombre}
              </a>
            ))}
          </nav>
        </div>
      </header>

      <div className="container-page space-y-16 py-16 sm:py-20">
        {grupos.map((g) => (
          <section
            key={g.clave}
            id={g.clave}
            className="scroll-mt-24"
            data-sector-catalogo={g.clave}
            aria-labelledby={`titulo-${g.clave}`}
          >
            <h2 id={`titulo-${g.clave}`} className="text-2xl font-bold sm:text-3xl">
              {g.nombre}
            </h2>
            {g.descripcion && (
              <p className="mt-2 max-w-2xl leading-relaxed text-fg-muted">{g.descripcion}</p>
            )}

            <div className="mt-8 space-y-8">
              {g.productos.map((p, i) => (
                <FichaCatalogo key={p.id} p={p} orden={i} foto={imagenes.get(claveProducto(p.id))} />
              ))}
            </div>
          </section>
        ))}

        <p className="text-sm leading-relaxed text-fg-subtle">
          Las hojas de seguridad son las que publica EP PETROECUADOR en su{" "}
          <a
            href={PORTAL_HOJAS_SEGURIDAD}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-brand-600 hover:underline dark:text-brand-400"
          >
            portal de Cliente Directo
          </a>
          . Los valores de las fichas son referenciales y pueden variar según el
          lote y la normativa vigente. Los precios se cotizan caso por caso;
          solicite una cotización para conocer las condiciones aplicables a su
          operación.
        </p>
      </div>
    </>
  );
}

/**
 * Un producto en el catálogo, con la tarjeta ilustrada de siempre: a la
 * izquierda qué es y para qué sirve, a la derecha su dibujo y sus datos. Lo que
 * añadió la revisión —la hoja de seguridad— va entre los botones, para abrirla
 * sin pasar por la ficha.
 */
function FichaCatalogo({ p, orden, foto }: { p: Product; orden: number; foto?: ImagenSitio }) {
  const hoja = hojaSeguridad(p.hoja_seguridad);
  const specs = parseSpecs(p).slice(0, 4);
  const sectors = parseSectors(p);
  const accent = p.accent === "accent";
  return (
    <article
      className="card overflow-hidden lg:grid lg:grid-cols-[1.6fr_1fr]"
      data-producto-catalogo={p.slug}
    >
      <div className="p-7 sm:p-9">
        <span className="badge border-border-base bg-surface-muted text-fg-muted">
          Mínimo referencial: {volumenMinimoTexto(p.min_order, p.unit, formatQuantity)}
        </span>

        <h3 className="mt-4 text-2xl font-bold sm:text-3xl">{p.name}</h3>
        <p className="mt-1 text-sm font-medium text-fg-subtle">{p.tagline}</p>
        <p className="mt-4 leading-relaxed text-fg-muted">{p.summary}</p>

        {sectors.length > 0 && (
          <ul className="mt-6 flex flex-wrap gap-1.5">
            {sectors.map((s) => (
              <li
                key={s}
                className="rounded-md bg-surface-muted px-2.5 py-1 text-xs font-medium text-fg-muted"
              >
                {s}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-8 flex flex-wrap gap-3">
          <Link href={`/productos/${p.slug}`} className="btn btn-primary">
            Ficha técnica completa
          </Link>
          {hoja ? (
            <a
              href={hoja.archivo}
              target="_blank"
              rel="noopener"
              className="btn btn-outline"
              data-hoja-seguridad={hoja.clave}
            >
              Hoja de seguridad (PDF)
            </a>
          ) : (
            <Link href={`/productos/${p.slug}#hoja-de-seguridad`} className="btn btn-ghost" data-sin-hoja>
              Hoja de seguridad: a pedido
            </Link>
          )}
          <Link href={`/solicitar-cotizacion?producto=${p.slug}`} className="btn btn-ghost">
            Solicitar cotización
          </Link>
        </div>
      </div>

      <div
        className={`border-t border-border-base p-7 sm:p-9 lg:border-l lg:border-t-0 ${
          accent ? "bg-accent-500/5" : "bg-surface-muted"
        }`}
      >
        {/* Varios productos comparten escena —el Diesel 2 de cada segmento es
            el mismo autotanque—, así que cada tarjeta la encuadra distinto,
            como las de los equipos de la portada. */}
        <div className="mb-7 overflow-hidden rounded-xl" data-imagen-hueco={claveProducto(p.id)}>
          {foto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={foto.src} alt={foto.alt} className="block h-32 w-full object-cover" />
          ) : (
            <IlustracionProducto
              slug={p.slug}
              sector={p.sector}
              className="block h-32 w-full"
              style={{
                // Siempre algo de zoom: así el desplazamiento nunca deja ver el borde del dibujo.
                transform: `scale(${1.12 + (orden % 3) * 0.06}) translate(${((orden % 4) - 1.5) * 2.5}%, ${orden % 2 ? 2 : -2}%)`,
              }}
            />
          )}
        </div>
        <h4 className="text-xs font-bold uppercase tracking-wider text-fg-subtle">
          Datos referenciales
        </h4>
        <dl className="mt-4 space-y-3.5">
          {specs.map((spec) => (
            <div key={spec.label}>
              <dt className="text-xs text-fg-subtle">{spec.label}</dt>
              <dd className="mt-0.5 text-sm font-semibold text-fg">{spec.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </article>
  );
}
