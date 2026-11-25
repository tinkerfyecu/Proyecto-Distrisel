import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { listUsers } from "@/lib/data";
import { RestablecerContrasena, StaffForm, UserRowControls } from "./user-forms";
import { SegundoFactorCelda } from "./segundo-factor-celda";
import { formatDate, formatDateTime } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/types";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { Icon } from "@/components/dashboard/icons";

export const metadata: Metadata = { title: "Usuarios" };

const TABS = [
  { key: "", label: "Todos" },
  { key: "customer", label: "Clientes" },
  { key: "employee", label: "Empleados" },
  { key: "admin", label: "Administradores" },
];

export default async function AdminUsuariosPage({
  searchParams,
}: {
  searchParams: Promise<{ rol?: string; q?: string }>;
}) {
  const [admin, sp] = await Promise.all([requireRole("admin"), searchParams]);
  const users = listUsers({ role: sp.rol, q: sp.q });

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Usuarios"
        description="Gestione clientes, empleados y administradores de la plataforma."
      />

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={t.key ? `/admin/usuarios?rol=${t.key}` : "/admin/usuarios"}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                (sp.rol ?? "") === t.key
                  ? "bg-brand-600 text-white"
                  : "border border-border-base text-fg-muted hover:bg-surface-muted hover:text-fg"
              }`}
            >
              {t.label}
            </Link>
          ))}
        </div>
        <StaffForm />
      </div>

      <form action="/admin/usuarios" className="mb-6 flex max-w-md gap-2">
        {sp.rol && <input type="hidden" name="rol" value={sp.rol} />}
        <input
          type="search"
          name="q"
          defaultValue={sp.q ?? ""}
          placeholder="Buscar por nombre, correo o empresa…"
          className="input"
          aria-label="Buscar usuarios"
        />
        <button type="submit" className="btn btn-outline btn-sm">
          Buscar
        </button>
      </form>

      {users.length === 0 ? (
        <EmptyState
          icon={<Icon name="usuarios" />}
          title="Sin resultados"
          description="No hay usuarios que coincidan con los filtros."
          action={
            <Link href="/admin/usuarios" className="btn btn-outline btn-sm">
              Limpiar filtros
            </Link>
          }
        />
      ) : (
        <div className="table-wrap">
          <table className="table" style={{ minWidth: "56rem" }}>
            <thead>
              <tr>
                <th>Usuario</th>
                <th>Empresa / RUC</th>
                <th>Rol</th>
                <th>Verificación</th>
                <th>Contraseña</th>
                <th>Registro</th>
                <th>Último acceso</th>
                <th>Gestión</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <p className="font-medium">{u.name}</p>
                    <p className="text-xs text-fg-subtle">{u.email}</p>
                  </td>
                  <td>
                    <p className="text-sm">{u.company ?? "—"}</p>
                    {u.ruc && (
                      <p className="font-mono text-xs text-fg-subtle">{u.ruc}</p>
                    )}
                  </td>
                  <td>
                    <Badge
                      className={
                        u.role === "admin"
                          ? "border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-500/30 dark:bg-purple-500/10 dark:text-purple-300"
                          : u.role === "employee"
                            ? "border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-300"
                            : "border-border-base bg-surface-muted text-fg-muted"
                      }
                    >
                      {ROLE_LABEL[u.role]}
                    </Badge>
                  </td>
                  <td>
                    <SegundoFactorCelda
                      userId={u.id}
                      nombre={u.name}
                      esUnoMismo={u.id === admin.id}
                    />
                  </td>
                  <td>
                    {u.id === admin.id ? (
                      <span className="text-xs text-fg-subtle">Su cuenta</span>
                    ) : (
                      <RestablecerContrasena userId={u.id} nombre={u.name} />
                    )}
                  </td>
                  <td className="text-sm">{formatDate(u.created_at)}</td>
                  <td className="text-sm text-fg-muted">
                    {formatDateTime(u.last_login_at)}
                  </td>
                  <td>
                    <UserRowControls user={u} isSelf={u.id === admin.id} />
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
