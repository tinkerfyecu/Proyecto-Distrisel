import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "./login-form";
import { Alert, Card } from "@/components/ui";
import { INACTIVIDAD_SEGUNDOS } from "@/lib/session";

export const metadata: Metadata = {
  title: "Ingresar",
  description:
    "Acceda al portal de Distrisel para gestionar sus pedidos de combustible, solicitudes de soporte y preferencias.",
  alternates: { canonical: "/ingresar" },
};


export default async function IngresarPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; caducada?: string }>;
}) {
  const { next, caducada } = await searchParams;
  const minutos = Math.round(INACTIVIDAD_SEGUNDOS / 60);

  return (
    <div className="container-page py-16 sm:py-24">
      <div className="mx-auto grid max-w-4xl gap-10 lg:grid-cols-2">
        <div>
          <h1 className="text-3xl font-bold sm:text-4xl">Acceso al portal</h1>
          <p className="mt-3 text-pretty leading-relaxed text-fg-muted">
            Gestione sus solicitudes de combustible, revise el estado de sus
            despachos y comuníquese con nuestro equipo de soporte.
          </p>

          {/* Donde antes estaba el panel de cuentas de demostración. Lo que
              necesita aquí un cliente de verdad es saber qué hacer si olvidó la
              contraseña: todavía no hay restablecimiento por correo, así que lo
              hace administración. */}
          <div className="mt-8 rounded-xl border border-border-base p-5 text-sm leading-relaxed text-fg-muted">
            <p className="font-semibold text-fg">¿Olvidó su contraseña?</p>
            <p className="mt-1">
              Comuníquese con Distrisel desde la página de{" "}
              <Link
                href="/contacto"
                className="font-semibold text-brand-600 hover:underline dark:text-brand-400"
              >
                contacto
              </Link>
              . Le daremos una contraseña provisional, que podrá cambiar por una
              propia en cuanto entre.
            </p>
          </div>
        </div>

        <Card className="h-fit p-6 sm:p-8">
          <h2 className="text-xl font-bold">Ingrese a su cuenta</h2>
          <p className="mb-6 mt-1 text-sm text-fg-muted">
            Use el correo registrado ante Distrisel.
          </p>

          {caducada && (
            <div className="mb-5">
              <Alert tone="warn">
                {caducada === "maximo"
                  ? "Su sesión alcanzó el tiempo máximo permitido. Vuelva a ingresar."
                  : caducada === "credenciales"
                    ? "Su sesión se cerró porque las credenciales de la cuenta cambiaron. Vuelva a ingresar."
                    : `Su sesión se cerró tras ${minutos} minutos sin actividad. Vuelva a ingresar.`}
              </Alert>
            </div>
          )}

          <LoginForm next={next} />

          <p className="mt-6 border-t border-border-base pt-5 text-sm text-fg-muted">
            ¿Aún no es cliente?{" "}
            <Link
              href="/registro"
              className="font-semibold text-brand-600 hover:underline dark:text-brand-400"
            >
              Solicite su cuenta
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
}
