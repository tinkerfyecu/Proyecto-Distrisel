import type { Metadata } from "next";
import Link from "next/link";
import { listFaqs } from "@/lib/data";
import { SectionHeading } from "@/components/ui";
import { etiquetaJsonLd } from "@/lib/datos-estructurados";

export const metadata: Metadata = {
  title: "Preguntas frecuentes",
  description:
    "Requisitos para ser cliente de Distrisel, productos disponibles, volúmenes mínimos, facturación electrónica y datos de contacto.",
  alternates: { canonical: "/preguntas-frecuentes" },
};

export default function FaqPage() {
  const faqs = listFaqs();

  const grouped = faqs.reduce<Record<string, typeof faqs>>((acc, faq) => {
    (acc[faq.category] ??= []).push(faq);
    return acc;
  }, {});

  // Datos estructurados para que los buscadores muestren las respuestas.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={etiquetaJsonLd(jsonLd)}
      />

      <header className="border-b border-border-base bg-bg-elevated">
        <div className="container-page py-16 sm:py-20">
          <SectionHeading
            eyebrow="Ayuda"
            title="Preguntas frecuentes"
            description="Las consultas que recibimos con más frecuencia. Si no encuentra la suya, nuestro asistente virtual puede ayudarle o derivarla a un ejecutivo."
          />
        </div>
      </header>

      <div className="container-page py-16 sm:py-20">
        <div className="grid gap-12 lg:grid-cols-[1fr_16rem] lg:gap-16">
          <div className="space-y-12">
            {Object.entries(grouped).map(([category, items]) => (
              <section key={category} id={slugify(category)}>
                <h2 className="text-xl font-bold sm:text-2xl">{category}</h2>
                <div className="mt-5 space-y-3">
                  {items.map((faq) => (
                    <details
                      key={faq.id}
                      className="card group overflow-hidden [&_summary::-webkit-details-marker]:hidden"
                    >
                      <summary className="flex cursor-pointer list-none items-start justify-between gap-4 px-5 py-4 font-semibold">
                        <span className="text-pretty">{faq.question}</span>
                        <svg
                          className="mt-0.5 h-5 w-5 shrink-0 text-fg-subtle transition-transform group-open:rotate-180"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="m6 9 6 6 6-6" />
                        </svg>
                      </summary>
                      <div className="border-t border-border-base px-5 py-4 text-sm leading-relaxed text-fg-muted">
                        {faq.answer}
                      </div>
                    </details>
                  ))}
                </div>
              </section>
            ))}
          </div>

          <aside className="lg:sticky lg:top-24 lg:self-start">
            <nav aria-label="Categorías" className="card p-5">
              <p className="text-xs font-bold uppercase tracking-wider text-fg-subtle">
                Categorías
              </p>
              <ul className="mt-3 space-y-1.5">
                {Object.keys(grouped).map((c) => (
                  <li key={c}>
                    <a
                      href={`#${slugify(c)}`}
                      className="block rounded-lg px-2 py-1.5 text-sm text-fg-muted transition hover:bg-surface-muted hover:text-fg"
                    >
                      {c}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="card mt-5 p-5">
              <p className="text-sm font-semibold">¿No encuentra su respuesta?</p>
              <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">
                Pregunte a nuestro asistente virtual o escríbanos y un ejecutivo
                le contactará.
              </p>
              <Link href="/contacto" className="btn btn-primary btn-sm mt-4 w-full">
                Contactarnos
              </Link>
            </div>
          </aside>
        </div>
      </div>
    </>
  );
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
