import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import {
  getProductBySlug,
  listarImagenesSitio,
  listProducts,
  parseSectors,
  parseSpecs,
} from "@/lib/data";
import { claveProducto } from "@/lib/imagenes";
import { getSettings } from "@/lib/db";
import {
  etiquetaJsonLd,
  migasJsonLd,
  productoJsonLd,
} from "@/lib/datos-estructurados";
import { Card } from "@/components/ui";
import { IlustracionProducto } from "@/components/illustrations";
import { DIRECCIONES_ANTERIORES, sectorCatalogo } from "@/lib/catalogo-inicial";
import { hojaSeguridad } from "@/lib/hojas-seguridad";
import { formatDate, formatQuantity, telHref } from "@/lib/format";

/**
 * La ficha se renderiza en cada petición, no se genera de forma estática.
 *
 * Dos razones: la cabecera del sitio lee la sesión para saber si mostrar
 * «Ingresar» o «Mi cuenta», lo que ya obliga a render dinámico —generarla
 * estáticamente provocaba errores `DYNAMIC_SERVER_USAGE` en cada precarga—; y
 * el contenido sale de la base de datos, así que una versión estática seguiría
 * mostrando el texto antiguo después de editar el producto desde el panel.
 */
export const dynamic = "force-dynamic";

/**
 * Recorta el resumen a lo que muestran los buscadores sin partir la última
 * palabra por la mitad, que es lo que pasaba al cortar por el carácter 180.
 */
function resumen(texto: string, limite = 180): string {
  const limpio = texto.replace(/\s+/g, " ").trim();
  if (limpio.length <= limite) return limpio;
  const corte = limpio.slice(0, limite - 1);
  const espacio = corte.lastIndexOf(" ");
  return `${(espacio > limite * 0.6 ? corte.slice(0, espacio) : corte).replace(/[\s.,;:]+$/, "")}…`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = getProductBySlug(slug);
  if (!product) {
    // La página redirige; esto solo evita un título de «no encontrado» de paso.
    const nueva = DIRECCIONES_ANTERIORES[slug];
    return { title: nueva ? "Producto" : "Producto no encontrado" };
  }

  const descripcion = resumen(product.summary);

  return {
    title: product.name,
    description: descripcion,
    alternates: { canonical: `/productos/${product.slug}` },
    openGraph: {
      // Declarar `openGraph` aquí sustituye entero al de la raíz, así que hay
      // que repetir lo que no cambia. La imagen incluida: sin nombrarla, la
      // ficha del producto se compartía sin tarjeta mientras el resto del
      // sitio sí la tenía.
      type: "website",
      locale: "es_EC",
      siteName: "Distrisel",
      title: `${product.name} · Distrisel`,
      description: descripcion,
      images: ["/opengraph-image.jpg"],
    },
  };
}

/** Los textos de la base de datos vienen con saltos de línea como párrafos. */
function Paragraphs({ text }: { text: string }) {
  return (
    <div className="prose-basic">
      {text
        .split(/\n{2,}/)
        .filter(Boolean)
        .map((p, i) => (
          <p key={i}>{p.trim()}</p>
        ))}
    </div>
  );
}

export default async function ProductoPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = getProductBySlug(slug);
  // Las direcciones de antes de la revisión del catálogo («diesel-2»,
  // «mdo2-nacional») ya se compartieron: llevan a la ficha nueva, no a un 404.
  if (!product && DIRECCIONES_ANTERIORES[slug]) {
    permanentRedirect(`/productos/${DIRECCIONES_ANTERIORES[slug]}`);
  }
  if (!product || !product.active) notFound();

  const specs = parseSpecs(product);
  const sectors = parseSectors(product);
  const sector = sectorCatalogo(product.sector);
  const hoja = hojaSeguridad(product.hoja_seguridad);
  // La misma imagen que su tarjeta del catálogo, si administración puso una.
  const foto = listarImagenesSitio().get(claveProducto(product.id));
  // Los del mismo sector: quien mira el Diesel 2 Pesquero busca entre los navieros.
  const others = listProducts().filter(
    (p) => p.id !== product.id && (!sector || p.sector === product.sector),
  );
  const s = getSettings();

  return (
    <>
      {/* La ficha del producto y la ruta hasta él: con esto el resultado de
          búsqueda muestra «Inicio › Productos › Diesel 2» en vez de la
          dirección cruda. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={etiquetaJsonLd(productoJsonLd(product, s))}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={etiquetaJsonLd(
          migasJsonLd([
            { nombre: "Inicio", ruta: "/" },
            { nombre: "Productos", ruta: "/productos" },
            { nombre: product.name, ruta: `/productos/${product.slug}` },
          ]),
        )}
      />
      <header className="border-b border-border-base bg-bg-elevated">
        <div className="container-page py-12 sm:py-16">
          <nav aria-label="Ruta" className="mb-6 text-sm text-fg-subtle">
            <Link href="/" className="hover:text-fg">
              Inicio
            </Link>
            <span className="mx-2">/</span>
            <Link href="/productos" className="hover:text-fg">
              Productos
            </Link>
            {sector && (
              <>
                <span className="mx-2">/</span>
                <Link href={`/productos#${sector.clave}`} className="hover:text-fg">
                  {sector.nombre}
                </Link>
              </>
            )}
            <span className="mx-2">/</span>
            <span className="text-fg-muted">{product.name}</span>
          </nav>

          {/* El sector, no la familia del combustible: Distrisel vende por
              sectores y pidió quitar «Destilado», «Residual» y «Marino». */}
          {sector && (
            <span
              className="badge border-brand-500/30 bg-brand-500/10 text-brand-700 dark:text-brand-300"
              data-sector-ficha={sector.clave}
            >
              {sector.nombre}
            </span>
          )}

          <div className="mt-4 grid items-center gap-8 lg:grid-cols-[1.3fr_1fr]">
            <div>
              <h1 className="text-balance text-4xl font-extrabold tracking-tight sm:text-5xl">
                {product.name}
              </h1>
              <p className="mt-3 max-w-2xl text-lg text-fg-muted">
                {product.tagline}
              </p>
            </div>

            {foto ? (
              <div className="hidden overflow-hidden rounded-2xl lg:block" data-imagen-hueco={claveProducto(product.id)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={foto.src} alt={foto.alt} className="block h-48 w-full object-cover" />
              </div>
            ) : (
              <div
                className={`hidden rounded-2xl p-6 lg:block ${
                  product.accent === "accent" ? "bg-accent-500/8" : "bg-brand-500/8"
                }`}
                data-imagen-hueco={claveProducto(product.id)}
              >
                <IlustracionProducto
                  slug={product.slug}
                  sector={product.sector}
                  className="mx-auto block h-36 w-full max-w-sm"
                />
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="container-page py-14 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-[1.7fr_1fr]">
          <article>
            <p className="text-pretty text-lg leading-relaxed text-fg-muted">
              {product.summary}
            </p>

            {/* Lo primero tras el resumen: Distrisel pidió que al entrar en un
                producto aparezca su hoja de seguridad. */}
            <section
              id="hoja-de-seguridad"
              className="mt-8 scroll-mt-24 rounded-xl border border-border-base bg-surface-muted p-5"
              data-hoja-ficha={hoja?.clave ?? "ninguna"}
            >
              <h2 className="text-base font-bold">Hoja de seguridad</h2>
              {hoja ? (
                <>
                  <p className="mt-1 text-sm leading-relaxed text-fg-muted">
                    Hoja de seguridad de materiales peligrosos de EP PETROECUADOR para{" "}
                    <strong className="font-semibold text-fg">{hoja.titulo}</strong>: identificación,
                    peligros, manejo, almacenamiento y qué hacer ante un derrame o una
                    exposición. PDF de {hoja.paginas} páginas, versión del{" "}
                    {formatDate(`${hoja.version}T12:00:00Z`)}.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <a href={hoja.archivo} target="_blank" rel="noopener" className="btn btn-primary btn-sm">
                      Ver la hoja de seguridad
                    </a>
                    <a href={hoja.archivo} download className="btn btn-outline btn-sm">
                      Descargar
                    </a>
                  </div>
                </>
              ) : (
                <p className="mt-1 text-sm leading-relaxed text-fg-muted">
                  EP PETROECUADOR no publica en línea la hoja de seguridad de este
                  producto. Pídasela a Distrisel y se la enviamos:{" "}
                  <a href={telHref(s.phone_pbx)} className="font-medium text-brand-600 hover:underline dark:text-brand-400">
                    {s.phone_pbx}
                  </a>{" "}
                  o desde la{" "}
                  <Link href="/contacto" className="font-medium text-brand-600 hover:underline dark:text-brand-400">
                    página de contacto
                  </Link>
                  .
                </p>
              )}
            </section>

            <section className="mt-12">
              <h2 className="text-2xl font-bold">Características</h2>
              <div className="mt-4">
                <Paragraphs text={product.characteristics} />
              </div>
            </section>

            <section className="mt-12">
              <h2 className="text-2xl font-bold">Usos</h2>
              <div className="mt-4">
                <Paragraphs text={product.uses} />
              </div>
            </section>

            {sectors.length > 0 && (
              <section className="mt-12">
                <h2 className="text-2xl font-bold">Sectores que lo emplean</h2>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {sectors.map((s) => (
                    <li
                      key={s}
                      className="rounded-lg border border-border-base bg-surface-muted px-3 py-1.5 text-sm font-medium text-fg-muted"
                    >
                      {s}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </article>

          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
            <Card className="overflow-hidden">
              <div
                className="hazard-stripe h-1.5 opacity-80"
                aria-hidden="true"
              />
              <div className="p-6">
                <h2 className="text-sm font-bold uppercase tracking-wider text-fg-subtle">
                  Datos referenciales
                </h2>
                <dl className="mt-4 divide-y divide-[color:var(--border)]">
                  {specs.map((spec) => (
                    <div
                      key={spec.label}
                      className="flex items-start justify-between gap-4 py-2.5"
                    >
                      <dt className="text-sm text-fg-subtle">{spec.label}</dt>
                      <dd className="text-right text-sm font-semibold text-fg">
                        {spec.value}
                      </dd>
                    </div>
                  ))}
                  <div className="flex items-start justify-between gap-4 py-2.5">
                    <dt className="text-sm text-fg-subtle">Volumen mínimo</dt>
                    <dd className="text-right text-sm font-semibold text-fg">
                      {product.min_order > 0
                        ? formatQuantity(product.min_order, product.unit)
                        : "A convenir"}
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-4 py-2.5">
                    <dt className="text-sm text-fg-subtle">Precio</dt>
                    <dd className="text-right text-sm font-semibold text-fg">
                      Por cotizar
                    </dd>
                  </div>
                </dl>

                <div className="mt-6 space-y-2">
                  <Link href={`/solicitar-cotizacion?producto=${product.slug}`} className="btn btn-primary w-full">
                    Solicitar cotización
                  </Link>
                  <Link href="/registro" className="btn btn-outline w-full">
                    Ser cliente
                  </Link>
                </div>

                <p className="mt-4 text-xs leading-relaxed text-fg-subtle">
                  Los valores son referenciales y pueden variar según el lote y
                  la normativa vigente.
                </p>
              </div>
            </Card>

            {others.length > 0 && (
              <Card className="p-6">
                <h2 className="text-sm font-bold uppercase tracking-wider text-fg-subtle">
                  {sector ? `Otros productos del ${sector.nombre.toLowerCase()}` : "Otros productos"}
                </h2>
                <ul className="mt-4 space-y-3">
                  {others.map((o) => (
                    <li key={o.id}>
                      <Link
                        href={`/productos/${o.slug}`}
                        className="group block rounded-lg border border-border-base p-3 transition hover:border-brand-400"
                      >
                        <p className="text-sm font-semibold group-hover:text-brand-600 dark:group-hover:text-brand-400">
                          {o.name}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-xs text-fg-subtle">
                          {o.tagline}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </aside>
        </div>
      </div>
    </>
  );
}
