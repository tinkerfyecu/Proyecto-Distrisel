import type { Metadata } from "next";
import { Card } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { MINUTOS_IDENTIDAD } from "@/lib/identidad";
import { ConfirmarForm } from "./confirmar-form";

export const metadata: Metadata = {
  title: "Confirme que es usted",
  robots: { index: false, follow: false },
  alternates: { canonical: "/confirmar" },
};

export default async function ConfirmarPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const [user, { next }] = await Promise.all([requireUser(), searchParams]);

  return (
    <div className="container-page py-16 sm:py-24">
      <Card className="mx-auto max-w-md p-6 sm:p-8" data-confirmar>
        <h1 className="text-xl font-bold">Confirme que es usted</h1>
        <p className="mb-6 mt-1 text-sm leading-relaxed text-fg-muted">
          Lo que iba a hacer no tiene vuelta atrás, y su sesión empezó hace más de{" "}
          {MINUTOS_IDENTIDAD} minutos. Escriba su contraseña, {user.name.split(" ")[0]}; después
          vuelva a pulsar el botón. Durante {MINUTOS_IDENTIDAD} minutos no se le volverá a pedir.
        </p>
        <ConfirmarForm next={next} />
      </Card>
    </div>
  );
}
