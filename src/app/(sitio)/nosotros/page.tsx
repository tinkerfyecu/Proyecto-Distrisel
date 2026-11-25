import type { Metadata } from "next";
import Link from "next/link";
import { getSettings } from "@/lib/db";
import { Card, SectionHeading } from "@/components/ui";
import { EscenaPuerto } from "@/components/illustrations";

export const metadata: Metadata = {
  title: "Nosotros",
  description:
    "Distrisel S.A. es una comercializadora de combustibles que distribuye al sector industrial y naviero del Ecuador de manera responsable.",
  alternates: { canonical: "/nosotros" },
};

const VALORES = [
  {
    title: "Compromiso",
    text: "Asumimos la responsabilidad de que el combustible llegue donde y cuando su operación lo necesita.",
  },
  {
    title: "Liderazgo",
    text: "Buscamos ser referentes nacionales en la comercialización de combustibles para industria y sector naviero.",
  },
  {
    title: "Integridad",
    text: "Operamos dentro del marco regulatorio, con trazabilidad y documentación completa en cada despacho.",
  },
  {
    title: "Innovación",
    text: "Incorporamos herramientas digitales que simplifican la relación con nuestros clientes.",
  },
  {
    title: "Excelencia",
    text: "Un equipo humano eficiente y con iniciativa propia, orientado a resolver antes que a informar.",
  },
  {
    title: "Respeto ambiental",
    text: "Promovemos una cultura de respeto al medio ambiente en toda la cadena de distribución.",
  },
];

export default function NosotrosPage() {
  const s = getSettings();

  return (
    <>
      <header className="relative overflow-hidden border-b border-border-base">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10"
          style={{
            background:
              "radial-gradient(52rem 26rem at 82% -18%, rgb(37 120 235 / 0.14), transparent 62%)",
          }}
        />
        <div className="container-page py-16 sm:py-20">
          <SectionHeading
            eyebrow="Acerca de"
            title="Quiénes somos"
            description="Distrisel S.A. — Comercializadora de Combustible del Ecuador. Distribuimos al sector industrial y naviero desde Guayaquil."
          />
        </div>

        <div className="-mb-px">
          <EscenaPuerto className="block h-36 w-full sm:h-48" />
        </div>
      </header>

      <div className="container-page py-16 sm:py-20">
        {/* Misión y visión */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="overflow-hidden">
            <div className="hazard-stripe h-1.5 opacity-80" aria-hidden="true" />
            <div className="p-7 sm:p-9">
              <h2 className="text-2xl font-bold">Misión</h2>
              <p className="mt-4 text-pretty leading-relaxed text-fg-muted">
                Somos una comercializadora de combustibles, con un equipo
                profesional, que asume el compromiso de distribuir nuestros
                productos al sector industrial y naviero del Ecuador de una
                manera responsable.
              </p>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div
              className="h-1.5 bg-brand-600 opacity-80"
              aria-hidden="true"
            />
            <div className="p-7 sm:p-9">
              <h2 className="text-2xl font-bold">Visión</h2>
              <p className="mt-4 text-pretty leading-relaxed text-fg-muted">
                Ser una comercializadora líder a nivel nacional en ventas de
                combustibles a todas las empresas que requieren nuestros
                productos, diferenciándonos por un recurso humano comprometido y
                eficiente, con iniciativa propia, que brinde un excelente
                servicio para satisfacer las necesidades de los clientes
                promoviendo una cultura de respeto al medio ambiente.
              </p>
            </div>
          </Card>
        </div>

        {/* Valores */}
        <section className="mt-20">
          <SectionHeading eyebrow="Cultura" title="Nuestros valores" />
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {VALORES.map((v) => (
              <div key={v.title} className="card p-6">
                <h3 className="text-lg font-bold">{v.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-fg-muted">
                  {v.text}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Marco regulatorio */}
        <section className="mt-20">
          <div className="grid gap-10 lg:grid-cols-2 lg:items-start">
            <div>
              <SectionHeading
                eyebrow="Marco regulatorio"
                title="Operamos bajo control estatal"
                description="La comercialización de combustibles en Ecuador está regulada. Cada despacho requiere que el cliente cuente con un código de consumo asignado por EP PETROECUADOR y con los permisos habilitantes vigentes de su segmento."
              />
              <p className="mt-6 leading-relaxed text-fg-muted">
                Acompañamos a nuestros clientes en la conformación del
                expediente y en la gestión ante los entes de control, de modo
                que el proceso de habilitación avance sin trabas.
              </p>
              <Link href="/registro" className="btn btn-primary mt-8">
                Conocer los requisitos
              </Link>
            </div>

            <Card className="p-7 sm:p-8">
              <h3 className="text-sm font-bold uppercase tracking-wider text-fg-subtle">
                Datos de la empresa
              </h3>
              <dl className="mt-5 divide-y divide-[color:var(--border)]">
                {[
                  ["Razón social", s.company_legal],
                  ["Dirección", s.address],
                  ["Ciudad", s.city],
                  ["PBX", s.phone_pbx],
                  ["Celular", s.phone_mobile],
                  ["Fax", s.fax],
                  ["Correo", s.email],
                  ["Horario", s.hours],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6"
                  >
                    <dt className="text-sm text-fg-subtle">{label}</dt>
                    <dd className="text-sm font-medium text-fg sm:text-right">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </Card>
          </div>
        </section>
      </div>
    </>
  );
}
