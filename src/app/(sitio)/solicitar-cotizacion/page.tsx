import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { listProducts } from "@/lib/data";
import { getSettings } from "@/lib/db";
import { telHref } from "@/lib/format";
import { Card, SectionHeading } from "@/components/ui";
import { SolicitudPublicaForm } from "./solicitud-form";
import { canalesConfigurados } from "@/lib/avisos/mensajeria";
import { correoConfigurado } from "@/lib/avisos/correo";

export const metadata: Metadata = {
  title: "Solicitar cotización",
  description:
    "Pida una cotización de combustible para el sector industrial o naviero sin registrarse. Un ejecutivo de Distrisel le prepara la oferta.",
  alternates: { canonical: "/solicitar-cotizacion" },
};

/**
 * Pedir precio no exige cuenta. Quien la tiene la pide desde su cuenta —así la
 * ve, la negocia y recibe los avisos ahí—; al resto se le pide lo justo para
 * prepararla y se le da el código de la solicitud. El precio lo pone siempre un
 * ejecutivo: esta página no calcula ni promete ninguno.
 */
export default async function SolicitarCotizacionPage({
  searchParams,
}: {
  searchParams: Promise<{ producto?: string }>;
}) {
  const [user, sp] = await Promise.all([getCurrentUser(), searchParams]);
  const s = getSettings();
  const productos = listProducts().map((p) => ({ id: p.id, slug: p.slug, name: p.name, unit: p.unit }));
  const elegido = productos.find((p) => p.slug === sp.producto)?.id;

  return (
    <>
      <header className="border-b border-border-base bg-bg-elevated">
        <div className="container-page py-16 sm:py-20">
          <SectionHeading
            eyebrow="Cotización"
            title="Solicite una cotización"
            description="Sin registrarse. Díganos qué combustible necesita, cuánto y dónde; un ejecutivo le prepara la oferta y le avisa cuando esté lista."
          />
        </div>
      </header>

      <div className="container-page py-16 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-[1.6fr_1fr]">
          <Card className="p-7 sm:p-9">
            {user?.role === "customer" ? (
              <div data-con-cuenta>
                <h2 className="text-xl font-bold">Ya tiene cuenta de cliente</h2>
                <p className="mt-2 text-sm text-fg-muted">
                  Pídala desde su cuenta: ahí la verá, la podrá negociar y recibirá los avisos, sin
                  enlaces ni códigos.
                </p>
                <Link href="/cuenta/cotizaciones/nueva" className="btn btn-primary mt-5">
                  Pedir desde mi cuenta
                </Link>
              </div>
            ) : (
              <SolicitudPublicaForm productos={productos} productoInicial={elegido} codigosAutomaticos={correoConfigurado() && canalesConfigurados().length > 0} />
            )}
          </Card>

          <div className="space-y-6">
            <Card className="p-6 sm:p-7">
              <h2 className="text-sm font-bold uppercase tracking-wider text-fg-subtle">Cómo sigue</h2>
              <ol className="mt-4 space-y-3 text-sm leading-relaxed text-fg-muted">
                <li>1. Le damos un código de solicitud. El correo de recibo no lleva precios.</li>
                <li>2. Un ejecutivo prepara la oferta y le envía un enlace privado.</li>
                <li>
                  3. Para abrirlo hace falta además un código que le da su ejecutivo por teléfono:
                  si el correo llega a otra persona, no ve su precio.
                </li>
                <li>4. Puede aceptarla, pedir cambios o rechazarla. Aceptar no crea un pedido.</li>
                <li>5. Para comprar, cree su cuenta de cliente: la cotización se pasa a ella.</li>
              </ol>
            </Card>
            <Card className="p-6 sm:p-7">
              <h2 className="text-sm font-bold uppercase tracking-wider text-fg-subtle">¿Es urgente?</h2>
              <p className="mt-3 text-sm text-fg-muted">
                Llámenos al{" "}
                <a href={telHref(s.phone_pbx)} className="font-semibold text-brand-600 dark:text-brand-400">
                  {s.phone_pbx}
                </a>
                .
              </p>
            </Card>
          </div>
        </div>
      </div>
    </>
  );
}
