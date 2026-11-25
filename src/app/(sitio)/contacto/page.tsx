import type { Metadata } from "next";
import { getSettings } from "@/lib/db";
import { etiquetaJsonLd, organizacionJsonLd } from "@/lib/datos-estructurados";
import { ContactForm } from "./contact-form";
import { Card, SectionHeading } from "@/components/ui";
import { telHref } from "@/lib/format";

export const metadata: Metadata = {
  title: "Contacto",
  description:
    "Comuníquese con Distrisel S.A. en General Robles 415 y Francisco Segura, Guayaquil. PBX (04) 244 0380.",
  alternates: { canonical: "/contacto" },
};

export default function ContactoPage() {
  const s = getSettings();
  const lat = s.map_lat || "-2.222318";
  const lng = s.map_lng || "-79.887509";
  const mapSrc = `https://www.openstreetmap.org/export/embed.html?bbox=${
    Number(lng) - 0.006
  }%2C${Number(lat) - 0.004}%2C${Number(lng) + 0.006}%2C${
    Number(lat) + 0.004
  }&layer=mapnik&marker=${lat}%2C${lng}`;

  // La misma ficha que la portada: una sola definición, con el `@id` que las
  // enlaza, en vez de dos descripciones distintas de la misma empresa.
  const jsonLd = organizacionJsonLd(s);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={etiquetaJsonLd(jsonLd)}
      />

      <header className="border-b border-border-base bg-bg-elevated">
        <div className="container-page py-16 sm:py-20">
          <SectionHeading
            eyebrow="Hablemos"
            title="Contáctenos"
            description="Escríbanos con el producto que necesita, el volumen mensual estimado y el lugar de consumo. Le responderemos con las condiciones aplicables."
          />
        </div>
      </header>

      <div className="container-page py-16 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr]">
          <Card className="p-7 sm:p-9">
            <h2 className="text-xl font-bold">Envíenos un mensaje</h2>
            <p className="mb-7 mt-1 text-sm text-fg-muted">
              Respondemos dentro de {s.support_sla_hours || 24} horas hábiles.
            </p>
            <ContactForm />
          </Card>

          <div className="space-y-6">
            <Card className="p-6 sm:p-7">
              <h2 className="text-sm font-bold uppercase tracking-wider text-fg-subtle">
                Datos de contacto
              </h2>
              <ul className="mt-5 space-y-4 text-sm">
                <ContactRow label="Dirección">
                  {s.address}
                  <br />
                  {s.city}
                </ContactRow>
                <ContactRow label="PBX">
                  <a className="hover:text-brand-600" href={telHref(s.phone_pbx)}>
                    {s.phone_pbx}
                  </a>
                </ContactRow>
                <ContactRow label="Celular">
                  <a className="hover:text-brand-600" href={telHref(s.phone_mobile)}>
                    {s.phone_mobile}
                  </a>
                </ContactRow>
                <ContactRow label="Fax">{s.fax}</ContactRow>
                <ContactRow label="Correo">
                  <a className="hover:text-brand-600" href={`mailto:${s.email}`}>
                    {s.email}
                  </a>
                </ContactRow>
                <ContactRow label="Horario">{s.hours}</ContactRow>
              </ul>
            </Card>

            <Card className="overflow-hidden">
              <iframe
                title="Ubicación de Distrisel en Guayaquil"
                src={mapSrc}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                className="h-64 w-full border-0"
              />
              <div className="border-t border-border-base p-4">
                <a
                  href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-semibold text-brand-600 hover:underline dark:text-brand-400"
                >
                  Ver mapa ampliado
                </a>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </>
  );
}

function ContactRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <li>
      <p className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">
        {label}
      </p>
      <p className="mt-1 leading-relaxed text-fg-muted">{children}</p>
    </li>
  );
}
