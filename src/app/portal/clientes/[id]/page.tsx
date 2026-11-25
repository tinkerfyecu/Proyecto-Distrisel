import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import {
  cuentasDeEmpresa,
  customerStats,
  getEmpresa,
  getPreferences,
  getUser,
  listOrders,
  listTickets,
} from "@/lib/data";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  formatNumber,
  formatQuantity,
  orderStatusClasses,
  relativeTime,
  ticketStatusClasses,
} from "@/lib/format";
import { ORDER_STATUS_LABEL, TICKET_STATUS_LABEL } from "@/lib/types";
import { Badge, Card, EmptyState, PageHeader, StatCard } from "@/components/ui";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const user = getUser(Number(id));
  return { title: user ? (user.company ?? user.name) : "Cliente" };
}

export default async function ClienteDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [, { id }] = await Promise.all([requireStaff(), params]);

  const customerId = Number(id);
  if (!Number.isInteger(customerId)) notFound();

  const customer = getUser(customerId);
  if (!customer || customer.role !== "customer") notFound();

  const stats = customerStats(customer.id);
  const prefs = getPreferences(customer.id);
  const orders = listOrders({ userId: customer.id });
  const tickets = listTickets({ userId: customer.id });
  const empresa = customer.empresa_id ? getEmpresa(customer.empresa_id) : null;
  const colegas = empresa
    ? cuentasDeEmpresa(empresa.id).filter((c) => c.id !== customer.id)
    : [];

  return (
    <div className="mx-auto max-w-5xl">
      <Link
        href="/portal/clientes"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-fg-muted transition hover:text-fg"
      >
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M19 12H5M11 18l-6-6 6-6" />
        </svg>
        Volver a clientes
      </Link>

      <div className="mt-4">
        <PageHeader
          title={customer.company ?? customer.name}
          description={`${customer.name}${customer.job_title ? ` · ${customer.job_title}` : ""} · ${customer.email}`}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Llevan a su sección, más abajo en esta misma ficha. */}
        <StatCard label="Solicitudes activas" value={stats.activeOrders} href="#solicitudes" />
        <StatCard label="Solicitudes totales" value={stats.totalOrders} href="#solicitudes" />
        <StatCard
          label="Tickets abiertos"
          value={stats.openTickets}
          tone={stats.openTickets > 0 ? "warn" : "default"}
          href="#soporte"
        />
        <StatCard
          label="Volumen del año"
          value={formatNumber(stats.volumeThisYear)}
          hint="galones"
          href="#solicitudes"
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        {/* Ficha */}
        <div className="space-y-6">
          <Card className="p-6">
            <h2 className="text-sm font-bold uppercase tracking-wider text-fg-subtle">
              Datos de la empresa
            </h2>
            <dl className="mt-4 divide-y divide-[color:var(--border)] text-sm">
              {[
                ["Empresa vinculada", empresa ? empresa.nombre : "Ninguna"],
                [
                  "Comparte solicitudes con",
                  empresa ? colegas.map((c) => c.name).join(", ") || "Nadie más" : null,
                ],
                ["Razón social", customer.company],
                ["RUC", customer.ruc],
                ["Contacto", customer.name],
                ["Cargo", customer.job_title],
                ["Correo", customer.email],
                ["Teléfono", customer.phone],
                [
                  "Estado",
                  customer.status === "active"
                    ? "Activo"
                    : customer.status === "pending"
                      ? "En revisión"
                      : "Suspendido",
                ],
                ["Registro", formatDate(customer.created_at)],
                ["Último acceso", formatDateTime(customer.last_login_at)],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 py-2.5">
                  <dt className="text-fg-subtle">{label}</dt>
                  <dd className="text-right font-medium">{value || "—"}</dd>
                </div>
              ))}
            </dl>
          </Card>

          <Card className="p-6">
            <h2 className="text-sm font-bold uppercase tracking-wider text-fg-subtle">
              Preferencias operativas
            </h2>
            <dl className="mt-4 divide-y divide-[color:var(--border)] text-sm">
              {[
                ["Punto de entrega", prefs?.delivery_address],
                ["Ciudad", prefs?.city],
                ["Contacto operativo", prefs?.contact_person],
                ["Teléfono operativo", prefs?.contact_phone],
                ["Sector", prefs?.sector],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 py-2.5">
                  <dt className="text-fg-subtle">{label}</dt>
                  <dd className="text-right font-medium">{value || "—"}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>

        {/* Actividad */}
        <div className="space-y-6">
          <Card className="p-6">
            <h2 id="solicitudes" className="mb-4 scroll-mt-24 text-lg font-bold">Solicitudes</h2>
            {orders.length === 0 ? (
              <EmptyState title="Sin solicitudes registradas" />
            ) : (
              <ul className="space-y-2.5">
                {orders.slice(0, 8).map((o) => (
                  <li
                    key={o.id}
                    className="rounded-lg border border-border-base p-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {o.product_name} · {formatQuantity(o.quantity, o.unit)}
                        </p>
                        <p className="text-xs text-fg-subtle">
                          {o.code} · {formatDate(o.created_at)} ·{" "}
                          {formatMoney(o.quoted_total)}
                        </p>
                      </div>
                      <Badge className={orderStatusClasses(o.status)}>
                        {ORDER_STATUS_LABEL[o.status]}
                      </Badge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-6">
            <h2 id="soporte" className="mb-4 scroll-mt-24 text-lg font-bold">Historial de soporte</h2>
            {tickets.length === 0 ? (
              <EmptyState title="Sin tickets registrados" />
            ) : (
              <ul className="space-y-2.5">
                {tickets.slice(0, 8).map((t) => (
                  <li key={t.id}>
                    <Link
                      href={`/portal/tickets/${t.id}`}
                      className="block rounded-lg border border-border-base p-3 transition hover:border-brand-400"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {t.subject}
                          </p>
                          <p className="text-xs text-fg-subtle">
                            {t.code} · {relativeTime(t.last_activity)}
                          </p>
                        </div>
                        <Badge className={ticketStatusClasses(t.status)}>
                          {TICKET_STATUS_LABEL[t.status]}
                        </Badge>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
