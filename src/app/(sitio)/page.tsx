import type { Metadata } from "next";
import Link from "next/link";
import { getSettings } from "@/lib/db";
import { etiquetaJsonLd, organizacionJsonLd } from "@/lib/datos-estructurados";
import { listProducts, parseSectors, listarFotosEquipos } from "@/lib/data";
import { formatQuantity, telHref } from "@/lib/format";
import { SectionHeading } from "@/components/ui";
import { LlegadaAlEntrar } from "@/components/escena-llegada";
import { EQUIPOS } from "@/lib/equipos";
import { IconoSector, IlustracionProducto } from "@/components/illustrations";

/** El título y la descripción los pone la raíz; aquí solo la dirección canónica. */
export const metadata: Metadata = { alternates: { canonical: "/" } };

const SERVICIOS = [
  {
    title: "Venta de combustible",
    text: "Diesel 2, Fuel Oil No. 4 y MDO2 Nacional, cotizados por volumen y modalidad de entrega, con despacho a planta o a costado de buque.",
    icon: (
      <path d="M12 3c3.5 4.2 6 7.6 6 10.5a6 6 0 0 1-12 0C6 10.6 8.5 7.2 12 3Zm0 14a3.5 3.5 0 0 1-3.5-3.5" />
    ),
  },
  {
    title: "Asesoría técnica",
    text: "Evaluamos su instalación —calderas, motores, turbinas— y recomendamos el combustible y la mezcla adecuados para su operación.",
    icon: (
      <path d="M12 2 4 6v6c0 5 3.4 9.4 8 10 4.6-.6 8-5 8-10V6l-8-4Zm0 7v4m0 3h.01" />
    ),
  },
  {
    title: "Coordinación logística",
    text: "Programamos el despacho a planta o el abastecimiento a costado de buque, con seguimiento del autotanque hasta la entrega.",
    icon: (
      <path d="M3 7h11v8H3V7Zm11 3h4l3 3v2h-7v-5ZM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm11 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" />
    ),
  },
  {
    title: "Trámites y permisos",
    text: "Le acompañamos en el expediente ante los entes de control y en la gestión del código de consumo con EP PETROECUADOR.",
    icon: (
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Zm0 0v6h6M9 15l2 2 4-4" />
    ),
  },
  {
    title: "Tanques en sitio",
    text: "Instalamos el tanque en su planta o en el frente de obra, vigilamos el nivel y lo reponemos antes de que se vacíe, para que la operación no dependa de un viaje a la estación.",
    icon: (
      <path d="M5 8h11a3 3 0 0 1 3 3v3a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3v-3a3 3 0 0 1 3-3Zm2 9v3m10-3v3M6 12h7M10 8V5h6" />
    ),
  },
  {
    title: "Facturación electrónica",
    text: "Emitimos comprobantes electrónicos conforme a la normativa del SRI, disponibles para descarga desde su panel de cliente.",
    icon: (
      <path d="M4 3h16v18l-3-2-2 2-3-2-3 2-2-2-3 2V3Zm4 5h8M8 12h8M8 16h5" />
    ),
  },
];


export default function HomePage() {
  const s = getSettings();
  const products = listProducts();
  // Qué equipos tienen fotografía, y de cuándo: se consulta en cada visita, de
  // modo que cambiarla desde administración se ve sin recompilar.
  const fotos = listarFotosEquipos();

  return (
    <>
      {/* La ficha de la empresa para los buscadores. Va en la portada porque es
          la página que leen primero y de la que sacan la identidad del sitio. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={etiquetaJsonLd(organizacionJsonLd(s))}
      />

      {/* ------------------------------------------------------------ Hero */}
      <section className="relative overflow-hidden border-b border-border-base">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10"
          style={{
            background:
              "radial-gradient(60rem 32rem at 78% -12%, rgb(37 120 235 / 0.16), transparent 62%), radial-gradient(42rem 26rem at 8% 8%, rgb(245 158 11 / 0.10), transparent 60%)",
          }}
        />
        <div
          aria-hidden="true"
          className="hazard-stripe absolute inset-x-0 top-0 h-1 opacity-70"
        />

        <div className="container-page grid items-center gap-14 py-20 sm:py-28 lg:grid-cols-[1.15fr_1fr] lg:py-28">
          <div className="max-w-2xl">
            <p className="animate-fade-up inline-flex items-center gap-2 rounded-full border border-border-base bg-surface px-3.5 py-1.5 text-xs font-semibold text-fg-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Comercializadora autorizada · Guayaquil, Ecuador
            </p>

            <h1
              className="animate-fade-up mt-6 text-balance text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl"
              style={{ animationDelay: "60ms" }}
            >
              Combustible para la industria y el mar del Ecuador
            </h1>

            <p
              className="animate-fade-up mt-6 max-w-2xl text-pretty text-lg leading-relaxed text-fg-muted"
              style={{ animationDelay: "120ms" }}
            >
              Distribuimos Diesel 2, Fuel Oil y MDO2 Nacional al sector
              industrial y naviero, con asesoría técnica, coordinación logística
              y acompañamiento en los trámites ante los entes de control.
            </p>

            <div
              className="animate-fade-up mt-9 flex flex-wrap gap-3"
              style={{ animationDelay: "180ms" }}
            >
              <Link href="/productos" className="btn btn-primary btn-lg">
                Ver productos
              </Link>
              <Link href="/registro" className="btn btn-outline btn-lg">
                Solicitar cuenta de cliente
              </Link>
              {/* En el móvil, que es donde se busca un proveedor a pie de obra,
                  lo más útil no es un formulario sino marcar. El número sale de
                  los ajustes, no escrito aquí. */}
              <a href={telHref(s.phone_mobile)} className="btn btn-outline btn-lg gap-2">
                <svg
                  viewBox="0 0 24 24"
                  className="h-4 w-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M6.5 3h3l1.5 4-2 1.5a12 12 0 0 0 5.5 5.5L16 12l4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4 6.2 2 2 0 0 1 6 4Z" />
                </svg>
                Llamar ahora
              </a>
            </div>

            <dl
              className="animate-fade-up mt-14 grid max-w-2xl grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-4"
              style={{ animationDelay: "240ms" }}
            >
              {[
                { k: "3", v: "Productos en catálogo" },
                { k: "24 h", v: "Respuesta a soporte" },
                { k: "2", v: "Sectores atendidos" },
                { k: "100 %", v: "Facturación electrónica" },
              ].map((item) => (
                <div key={item.v}>
                  <dt className="text-2xl font-bold tracking-tight text-brand-600 dark:text-brand-400">
                    {item.k}
                  </dt>
                  <dd className="mt-0.5 text-xs leading-snug text-fg-subtle">
                    {item.v}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Resumen del catálogo: ocupa la mitad derecha en pantallas anchas */}
          <div
            className="animate-fade-up hidden lg:block"
            style={{ animationDelay: "300ms" }}
          >
            <div className="card overflow-hidden shadow-[var(--shadow-lift)]">
              <div className="hazard-stripe h-1.5" aria-hidden="true" />
              <div className="border-b border-border-base px-6 py-4">
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-fg-subtle">
                  Catálogo
                </p>
                <p className="mt-1 text-sm text-fg-muted">
                  Tres productos, un mismo estándar de servicio
                </p>
              </div>

              <ul className="divide-y divide-[color:var(--border)]">
                {products.map((p) => (
                  <li key={p.id}>
                    <Link
                      href={`/productos/${p.slug}`}
                      className="group flex items-center gap-4 px-6 py-4 transition hover:bg-surface-muted"
                    >
                      <span
                        className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
                          p.accent === "accent"
                            ? "bg-accent-500/15 text-accent-600"
                            : "bg-brand-500/15 text-brand-600 dark:text-brand-400"
                        }`}
                        aria-hidden="true"
                      >
                        <svg
                          viewBox="0 0 24 24"
                          className="h-5 w-5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M12 3c3.5 4.2 6 7.6 6 10.5a6 6 0 0 1-12 0C6 10.6 8.5 7.2 12 3Z" />
                        </svg>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{p.name}</span>
                        <span className="mt-0.5 block truncate text-xs text-fg-subtle">
                          {p.category} · desde{" "}
                          {formatQuantity(p.min_order, p.unit)}
                        </span>
                      </span>
                      <svg
                        className="h-4 w-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M5 12h14M13 6l6 6-6 6" />
                      </svg>
                    </Link>
                  </li>
                ))}
              </ul>

              <div className="border-t border-border-base bg-surface-muted px-6 py-4">
                <p className="text-xs leading-relaxed text-fg-muted">
                  Los precios se cotizan caso por caso según volumen, producto y
                  punto de entrega.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* El autotanque llega y se detiene: cierra el hero a todo lo ancho */}
        <div className="relative -mb-px">
          <LlegadaAlEntrar className="block h-40 w-full sm:h-52 lg:h-64" />
        </div>
      </section>

      {/* -------------------------------------------------------- Productos */}
      <section className="container-page py-20 sm:py-24">
        <SectionHeading
          eyebrow="Catálogo"
          title="Nuestros combustibles"
          description="Cada producto tiene su ficha técnica con características, usos y los sectores donde se emplea."
        />

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {products.map((p) => {
            const sectors = parseSectors(p).slice(0, 3);
            const accent = p.accent === "accent";
            return (
              <Link
                key={p.id}
                href={`/productos/${p.slug}`}
                className="card card-hover group flex flex-col p-6"
              >
                {/* Ilustración según el destino habitual del producto */}
                <div
                  className={`-mx-6 -mt-6 mb-5 rounded-t-[var(--radius-card)] px-6 pt-5 ${
                    accent ? "bg-accent-500/8" : "bg-brand-500/8"
                  }`}
                >
                  <IlustracionProducto
                    slug={p.slug}
                    className="mx-auto block h-28 w-full max-w-[15rem]"
                  />
                </div>

                <span
                  className={`badge self-start ${
                    accent
                      ? "border-accent-500/30 bg-accent-500/10 text-accent-700 dark:text-accent-400"
                      : "border-brand-500/30 bg-brand-500/10 text-brand-700 dark:text-brand-300"
                  }`}
                >
                  {p.category}
                </span>

                <h3 className="mt-3 text-xl font-bold">{p.name}</h3>
                <p className="mt-1 text-sm font-medium text-fg-subtle">
                  {p.tagline}
                </p>
                <p className="mt-3 flex-1 text-sm leading-relaxed text-fg-muted">
                  {p.summary}
                </p>

                {sectors.length > 0 && (
                  <ul className="mt-5 flex flex-wrap gap-1.5">
                    {sectors.map((sec) => (
                      <li
                        key={sec}
                        className="rounded-md bg-surface-muted px-2 py-1 text-[0.6875rem] font-medium text-fg-muted"
                      >
                        {sec}
                      </li>
                    ))}
                  </ul>
                )}

                <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600 dark:text-brand-400">
                  Ver ficha técnica
                  <svg
                    className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* -------------------------------------------------------- Servicios */}
      <section className="border-y border-border-base bg-bg-elevated">
        <div className="container-page py-20 sm:py-24">
          <SectionHeading
            eyebrow="Servicios"
            title="Más que vender combustible"
            description="Acompañamos toda la operación: desde elegir el producto correcto hasta que el autotanque llega a su planta."
          />

          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {SERVICIOS.map((srv) => (
              <div key={srv.title} className="card p-6">
                <span
                  className="grid h-11 w-11 place-items-center rounded-xl bg-brand-500/12 text-brand-600 dark:text-brand-400"
                  aria-hidden="true"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    {srv.icon}
                  </svg>
                </span>
                <h3 className="mt-4 text-lg font-bold">{srv.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-fg-muted">
                  {srv.text}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-10">
            <Link href="/servicios" className="btn btn-outline">
              Conocer todos los servicios
            </Link>
          </div>
        </div>
      </section>

      {/* ----------------------------------------------------------- Equipos */}
      <section className="container-page py-20 sm:py-24">
        <SectionHeading
          eyebrow="A quién servimos"
          title="Los equipos que abastecemos"
          description="Nadie pide «un destilado medio»: pide combustible para lo que tiene encendido. Busque su equipo y llegará al producto que le corresponde, con su volumen mínimo."
        />

        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {EQUIPOS.map((eq, i) => {
            // Si el producto ya no está en el catálogo, el equipo no se anuncia:
            // más vale una tarjeta de menos que un enlace a una ficha retirada.
            const producto = products.find((p) => p.slug === eq.slug);
            if (!producto) return null;
            const accent = producto.accent === "accent";
            // La marca de tiempo va en la dirección: sin ella el navegador
            // seguiría enseñando la fotografía anterior después de cambiarla.
            const cambiada = fotos.get(eq.icon);
            const foto = cambiada
              ? `/equipos/${eq.icon}?v=${encodeURIComponent(cambiada)}`
              : null;

            return (
              <li key={eq.label} className="contents">
                <Link
                  href={`/productos/${producto.slug}`}
                  className="card card-hover group flex flex-col overflow-hidden"
                >
                  <div className="relative overflow-hidden">
                    {foto ? (
                      // Decorativa: el nombre del equipo va en el encabezado de
                      // al lado, así que repetirlo aquí solo estorbaría a quien
                      // usa lector de pantalla.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={foto}
                        alt=""
                        className="block aspect-[16/9] w-full object-cover"
                      />
                    ) : (
                      // Los equipos de una misma familia comparten escena —es
                      // el producto que los alimenta—, así que cada tarjeta la
                      // encuadra distinto: sin esto, cuatro tarjetas seguidas
                      // parecen la misma pegada cuatro veces.
                      <IlustracionProducto
                        slug={producto.slug}
                        escena={eq.escena}
                        className={`block aspect-[16/9] w-full ${
                          accent ? "bg-accent-500/10" : "bg-brand-500/10"
                        }`}
                        style={{
                          transform: `scale(${1.05 + (i % 3) * 0.07}) translate(${((i % 4) - 1.5) * 3.5}%, ${i % 2 ? 2.5 : -2}%)`,
                        }}
                      />
                    )}

                    {/* Velo hacia abajo: el nombre tiene que leerse igual sobre
                        la ilustración clara y sobre una fotografía cualquiera. */}
                    <span
                      className="absolute inset-0 bg-gradient-to-t from-brand-950/90 via-brand-950/40 to-transparent"
                      aria-hidden="true"
                    />

                    <span
                      className={`absolute left-3 top-3 grid h-9 w-9 place-items-center rounded-lg backdrop-blur-sm ${
                        accent ? "bg-accent-500/90 text-white" : "bg-brand-600/90 text-white"
                      }`}
                      aria-hidden="true"
                    >
                      <IconoSector sector={eq.icon} className="h-[1.15rem] w-[1.15rem]" />
                    </span>

                    <h3 className="absolute inset-x-0 bottom-0 px-4 pb-3 text-base font-bold leading-snug text-white">
                      {eq.label}
                    </h3>
                  </div>

                  <div className="flex flex-1 flex-col p-5">
                  <p className="mb-5 text-sm leading-relaxed text-fg-muted">{eq.nota}</p>

                  <span className="mt-auto flex items-center gap-1.5 border-t border-border-base pt-4 text-sm font-semibold text-brand-600 dark:text-brand-400">
                    {producto.name}
                    <svg
                      className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M5 12h14M13 6l6 6-6 6" />
                    </svg>
                  </span>
                  <span className="mt-1 text-xs text-fg-subtle">
                    desde {formatQuantity(producto.min_order, producto.unit)}
                  </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      {/* --------------------------------------------------------- Habilitación */}
      <section className="container-page pb-20 sm:pb-24">
        <div className="grid gap-12 lg:grid-cols-2 lg:items-center">
          <div>
            <SectionHeading
              eyebrow="Habilitación"
              title="Vender combustible no es un carrito de compras"
              description="Distrisel es un mayorista regulado: para comprar hace falta un expediente ante los entes de control y un código de consumo asignado por EP PETROECUADOR."
            />
            <p className="mt-6 max-w-prose text-sm leading-relaxed text-fg-muted">
              El asistente virtual, abajo a la derecha, puede orientarle sobre los
              requisitos de su segmento antes de que empiece el trámite; si el caso
              necesita a una persona, lo deriva a un ejecutivo con todo el historial.
            </p>
          </div>

          <div className="card overflow-hidden">
            <div className="hazard-stripe h-1.5 opacity-80" aria-hidden="true" />
            <div className="p-7 sm:p-8">
              <h3 className="text-xl font-bold">¿Cómo ser cliente?</h3>
              <p className="mt-2 text-sm leading-relaxed text-fg-muted">
                La compra directa a una comercializadora requiere habilitación
                ante los entes de control. El proceso es el siguiente:
              </p>
              <ol className="mt-6 space-y-4">
                {[
                  "Presente un oficio dirigido al Presidente Ejecutivo indicando productos, volúmenes mensuales y uso.",
                  "Adjunte la documentación de persona natural o jurídica, según corresponda.",
                  "Incluya los permisos habilitantes vigentes de su segmento.",
                  "Distrisel gestiona su código de consumo ante EP PETROECUADOR.",
                ].map((step, i) => (
                  <li key={i} className="flex gap-3 text-sm">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-surface-muted text-xs font-bold text-fg-muted">
                      {i + 1}
                    </span>
                    <span className="leading-relaxed text-fg-muted">{step}</span>
                  </li>
                ))}
              </ol>
              <Link href="/registro" className="btn btn-primary mt-7 w-full">
                Iniciar mi solicitud
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- CTA */}
      <section className="container-page pb-24">
        <div
          className="relative overflow-hidden rounded-2xl border border-border-base px-7 py-14 text-center sm:px-12"
          style={{
            background:
              "linear-gradient(135deg, rgb(15 47 107 / 0.96), rgb(37 120 235 / 0.92))",
          }}
        >
          <div
            aria-hidden="true"
            className="hazard-stripe absolute inset-x-0 top-0 h-1 opacity-60"
          />
          <h2 className="text-balance text-3xl font-bold text-white sm:text-4xl">
            ¿Necesita una cotización?
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-pretty leading-relaxed text-brand-100">
            Escríbanos con el producto, el volumen mensual y el lugar de
            consumo. Nuestro equipo comercial le responde con las condiciones y
            los requisitos que apliquen a su segmento.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/solicitar-cotizacion" className="btn btn-accent btn-lg">
              Solicitar cotización
            </Link>
            <Link href="/contacto" className="btn btn-lg border border-white/30 text-white hover:bg-white/10">
              Contactar a ventas
            </Link>
            <a
              href={telHref(s.phone_pbx)}
              className="btn btn-lg border border-white/30 text-white hover:bg-white/10"
            >
              {s.phone_pbx}
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
