import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { listUsers } from "@/lib/data";
import { formatDate, formatDateTime } from "@/lib/format";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { Icon } from "@/components/dashboard/icons";

export const metadata: Metadata = { title: "Clientes" };

export default async function ClientesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const [, sp] = await Promise.all([requireStaff(), searchParams]);
  const customers = listUsers({ role: "customer", q: sp.q });

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Clientes"
        description="Directorio de empresas registradas en la plataforma."
      />

      <form action="/portal/clientes" className="mb-6 flex max-w-md gap-2">
        <input
          type="search"
          name="q"
          defaultValue={sp.q ?? ""}
          placeholder="Buscar por nombre, empresa o correo…"
          className="input"
          aria-label="Buscar clientes"
        />
        <button type="submit" className="btn btn-outline btn-sm">
          Buscar
        </button>
      </form>

      {customers.length === 0 ? (
        <EmptyState
          icon={<Icon name="usuarios" />}
          title="Sin resultados"
          description="No hay clientes que coincidan con la búsqueda."
          action={
            <Link href="/portal/clientes" className="btn btn-outline btn-sm">
              Ver todos
            </Link>
          }
        />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Empresa</th>
                <th>Contacto</th>
                <th>RUC</th>
                <th>Estado</th>
                <th>Registro</th>
                <th>Último acceso</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link
                      href={`/portal/clientes/${c.id}`}
                      className="font-medium hover:text-brand-600 dark:hover:text-brand-400"
                    >
                      {c.company || "—"}
                    </Link>
                  </td>
                  <td>
                    <p className="font-medium">{c.name}</p>
                    <p className="text-xs text-fg-subtle">{c.email}</p>
                  </td>
                  <td className="font-mono text-xs">{c.ruc ?? "—"}</td>
                  <td>
                    <Badge
                      className={
                        c.status === "active"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                          : c.status === "pending"
                            ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                            : "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
                      }
                    >
                      {c.status === "active"
                        ? "Activo"
                        : c.status === "pending"
                          ? "En revisión"
                          : "Suspendido"}
                    </Badge>
                  </td>
                  <td className="text-sm">{formatDate(c.created_at)}</td>
                  <td className="text-sm text-fg-muted">
                    {formatDateTime(c.last_login_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
