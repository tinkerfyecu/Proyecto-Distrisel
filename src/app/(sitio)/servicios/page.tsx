import type { Metadata } from "next";
import Link from "next/link";
import { Card, SectionHeading } from "@/components/ui";

export const metadata: Metadata = {
  title: "Servicios",
  description:
    "Asesoría técnica, venta de combustible, coordinación logística, tanques en sitio, facturación electrónica y acompañamiento en trámites ante los entes de control.",
  alternates: { canonical: "/servicios" },
};

const SERVICIOS = [
  {
    title: "Asesoría técnica",
    lead: "Elegir bien el combustible ahorra más que negociar el precio.",
    points: [
      "Evaluación de calderas, motores marinos, turbinas y equipos estacionarios.",
      "Recomendación de producto según viscosidad requerida y sistema de precalentamiento disponible.",
      "Definición de mezclas IFO diluyendo Fuel Oil con Diesel 1 o Diesel 2.",
      "Revisión de capacidad de almacenamiento y consumo por hora y por día.",
    ],
  },
  {
    title: "Venta de combustible",
    lead: "Combustibles para el sector industrial y naviero, bajo cupo asignado.",
    points: [
      "Cotización por volumen y modalidad de entrega.",
      "Despacho a planta mediante autotanque o abastecimiento a costado de buque.",
      "Programación de despachos recurrentes para consumos mensuales estables.",
      "Seguimiento del estado de cada solicitud desde el panel de cliente.",
    ],
  },
  {
    title: "Coordinación logística",
    lead: "El combustible sirve cuando llega a tiempo.",
    points: [
      "Programación de fecha y ventana de descarga.",
      "Coordinación con capitanía y terminal portuario para abastecimiento marítimo.",
      "Reprogramación ante cambios de itinerario de la nave.",
      "Documentación de entrega y certificados de calidad del lote despachado.",
    ],
  },
  {
    title: "Trámites y permisos",
    lead: "El expediente ante los entes de control, acompañado.",
    points: [
      "Armado del expediente de habilitación como cliente.",
      "Gestión del código de consumo ante EP PETROECUADOR.",
      "Revisión de permisos habilitantes vigentes según segmento.",
      "Orientación sobre requisitos de persona natural y persona jurídica.",
    ],
  },
  {
    title: "Tanques en sitio",
    lead: "El combustible esperando donde se consume, no a un viaje de distancia.",
    points: [
      "Instalación del tanque en planta, patio de maquinaria o frente de obra.",
      "Control del nivel y reposición programada antes de que el tanque se vacíe.",
      "Dimensionamiento del tanque según el consumo por hora y por día del equipo.",
      "Retiro del tanque al terminar la obra o el contrato.",
    ],
  },
  {
    title: "Facturación electrónica",
    lead: "Comprobantes electrónicos conforme a la normativa del SRI.",
    points: [
      "Emisión de comprobantes electrónicos por cada despacho.",
      "Envío automático al correo registrado en sus preferencias.",
      "Consulta y descarga histórica desde el portal de clientes.",
      "Soporte ante inconsistencias en la recepción de comprobantes.",
    ],
  },
  {
    title: "Soporte al cliente",
    lead: "Un canal único para todo lo que necesite resolver.",
    points: [
      "Asistente virtual disponible las 24 horas para consultas frecuentes.",
      "Tickets de soporte con seguimiento y mensajería directa con su ejecutivo.",
      "Derivación automática a una persona cuando la consulta lo requiere.",
      "Historial completo de cada caso en su panel.",
    ],
  },
];

export default function ServiciosPage() {
  return (
    <>
      <header className="border-b border-border-base bg-bg-elevated">
        <div className="container-page py-16 sm:py-20">
          <SectionHeading
            eyebrow="Qué hacemos"
            title="Servicios"
            description="Distrisel brinda asesoría, coordinación logística y asistencia técnica además de la venta de combustible."
          />
        </div>
      </header>

      <div className="container-page py-16 sm:py-20">
        <div className="grid gap-6 lg:grid-cols-2">
          {SERVICIOS.map((srv) => (
            <Card key={srv.title} className="p-7 sm:p-8">
              <h2 className="text-xl font-bold">{srv.title}</h2>
              <p className="mt-1.5 text-sm font-medium text-fg-subtle">
                {srv.lead}
              </p>
              <ul className="mt-5 space-y-2.5">
                {srv.points.map((point) => (
                  <li key={point} className="flex gap-2.5 text-sm">
                    <span
                      className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500"
                      aria-hidden="true"
                    />
                    <span className="leading-relaxed text-fg-muted">
                      {point}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>

        <div className="mt-14 flex flex-wrap gap-3">
          <Link href="/contacto" className="btn btn-primary btn-lg">
            Hablar con un ejecutivo
          </Link>
          <Link href="/productos" className="btn btn-outline btn-lg">
            Ver catálogo
          </Link>
        </div>
      </div>
    </>
  );
}
