import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { homeFor } from "@/lib/session";
import { LogoMark } from "@/components/logo";

export const metadata: Metadata = {
  title: "Sin permiso",
  robots: { index: false, follow: false },
};

export default async function SinPermisoPage() {
  const user = await getCurrentUser();

  return (
    <main className="grid min-h-screen place-items-center px-5 py-16">
      <div className="w-full max-w-md text-center">
        <LogoMark className="mx-auto h-12 w-12" />
        <h1 className="mt-6 text-2xl font-bold">No tiene acceso a esta sección</h1>
        <p className="mt-3 text-pretty leading-relaxed text-fg-muted">
          {user
            ? `Su cuenta no tiene los permisos necesarios para ver esta página. Si cree que se trata de un error, comuníquese con el administrador de la plataforma.`
            : `Necesita iniciar sesión para ver esta página.`}
        </p>

        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {user ? (
            <Link href={homeFor(user.role)} className="btn btn-primary">
              Ir a mi panel
            </Link>
          ) : (
            <Link href="/ingresar" className="btn btn-primary">
              Ingresar
            </Link>
          )}
          <Link href="/" className="btn btn-outline">
            Volver al inicio
          </Link>
        </div>
      </div>
    </main>
  );
}
