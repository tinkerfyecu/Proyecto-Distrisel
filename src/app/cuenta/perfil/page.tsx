import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { ProfileForm } from "./profile-forms";
import { Card, PageHeader } from "@/components/ui";
import { formatDate, formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Mi perfil" };

export default async function PerfilPage() {
  const user = await requireRole("customer");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Mi perfil"
        description="Datos de su cuenta y credenciales de acceso."
      />

      <Card className="p-6 sm:p-8">
        <h2 className="text-lg font-bold">Datos de contacto</h2>
        <p className="mb-6 mt-1 text-sm text-fg-muted">
          El correo{" "}
          <span className="font-medium text-fg">{user.email}</span> es su
          identificador de acceso y no puede modificarse aquí.
        </p>
        <ProfileForm user={user} />
      </Card>

      <Card className="p-6 sm:p-8">
        <h2 className="text-lg font-bold">Contraseña y acceso</h2>
        <p className="mt-1 text-sm text-fg-muted">
          La contraseña y la verificación en dos pasos se cambian en una sola
          pantalla, para no tener las credenciales repartidas en dos sitios.
        </p>
        <Link href="/cuenta/seguridad" className="btn btn-outline mt-5">
          Ir a Seguridad
        </Link>
      </Card>

      <Card className="p-6 sm:p-8">
        <h2 className="text-lg font-bold">Información de la cuenta</h2>
        <dl className="mt-5 divide-y divide-[color:var(--border)]">
          {[
            ["Estado", user.status === "active" ? "Activa" : "En revisión"],
            ["Cliente desde", formatDate(user.created_at)],
            ["Último acceso", formatDateTime(user.last_login_at)],
          ].map(([label, value]) => (
            <div
              key={label}
              className="flex items-baseline justify-between gap-6 py-3"
            >
              <dt className="text-sm text-fg-subtle">{label}</dt>
              <dd className="text-sm font-medium text-fg">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}
