import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { listOrders, listStaff } from "@/lib/data";
import { OrderControls } from "@/components/dashboard/order-controls";
import {
  formatDate,
  formatMoney,
  formatQuantity,
  orderStatusClasses,
  relativeTime,
} from "@/lib/format";
import type { OrderStatus } from "@/lib/types";
import { ETAPA_PEDIDO } from "@/lib/cotizaciones/reglas";
import { etapaDe } from "@/lib/pedidos/etapas";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { Icon } from "@/components/dashboard/icons";

export const metadata: Metadata = { title: "Solicitudes" };

const FILTROS: { key: string; label: string }[] = [
  { key: "activas", label: "Activas" },
  { key: "pendiente", label: "Por cotizar" },
  { key: "cotizado", label: "Cotizadas" },
  { key: "confirmado", label: "Confirmadas" },
  { key: "despachado", label: "En despacho" },
  { key: "todas", label: "Todas" },
];

const ACTIVE_STATES: OrderStatus[] = [
  "pendiente",
  "cotizado",
  "confirmado",
  "despachado",
];

export default async function PortalPedidosPage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string }>;
}) {
  const [, sp] = await Promise.all([requireStaff(), searchParams]);
  const estado = sp.estado ?? "activas";

  const all = listOrders(
    estado !== "activas" && estado !== "todas" ? { status: estado } : undefined,
  );
  const orders =
    estado === "activas"
      ? all.filter((o) => ACTIVE_STATES.includes(o.status))
      : all;

  const staff = listStaff();

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Solicitudes de combustible"
        description="Cotice, confirme y dé seguimiento a los despachos. Las ventas que llegan por teléfono o en una visita se registran desde aquí."
        actions={
          <Link href="/portal/pedidos/nueva" className="btn btn-primary">
            Registrar venta
          </Link>
        }
      />

      <div className="mb-6 flex flex-wrap gap-2">
        {FILTROS.map((f) => (
          <Link
            key={f.key}
            href={
              f.key === "activas"
                ? "/portal/pedidos"
                : `/portal/pedidos?estado=${f.key}`
            }
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              estado === f.key
                ? "bg-brand-600 text-white"
                : "border border-border-base text-fg-muted hover:bg-surface-muted hover:text-fg"
            }`}
          >
            {f.label}
          </Link>
        ))}
      </div>

      {orders.length === 0 ? (
        <EmptyState
          icon={<Icon name="pedidos" />}
          title="Sin solicitudes"
          description="No hay solicitudes que coincidan con este filtro."
          action={
            <Link href="/portal/pedidos" className="btn btn-outline btn-sm">
              Ver activas
            </Link>
          }
        />
      ) : (
        <ul className="space-y-5">
          {orders.map((o) => (
            <li key={o.id}>
              <Card className="overflow-hidden">
                <div className="border-b border-border-base p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/portal/pedidos/${o.id}`}
                          className="font-mono text-xs font-bold hover:text-brand-600 dark:hover:text-brand-400"
                        >
                          {o.code}
                        </Link>
                        <Badge className={orderStatusClasses(o.status)}>
                          {ETAPA_PEDIDO[etapaDe(o)].nombre}
                        </Badge>
                        {o.cancelacion_pedida_el && (
                          <Badge className="border-red-300 bg-red-50 text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300">
                            Cancelación pedida
                          </Badge>
                        )}
                        {o.cotizacion_id && (
                          <Link
                            href={`/portal/cotizaciones/${o.cotizacion_id}`}
                            className="text-xs text-fg-subtle underline"
                          >
                            ver cotización
                          </Link>
                        )}
                      </div>
                      <h2 className="mt-2 text-lg font-bold">
                        {formatQuantity(o.quantity, o.unit)} de {o.product_name}
                      </h2>
                      <p className="mt-1 text-sm text-fg-muted">
                        {o.customer_company || o.customer_name} ·{" "}
                        {o.customer_name}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-fg-subtle">Total cotizado</p>
                      <p className="text-xl font-bold tabular-nums">
                        {formatMoney(o.quoted_total)}
                      </p>
                    </div>
                  </div>

                  <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-3">
                    <div>
                      <dt className="text-xs text-fg-subtle">Punto de entrega</dt>
                      <dd className="mt-0.5 text-fg-muted">
                        {o.delivery_address}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-fg-subtle">Fecha deseada</dt>
                      <dd className="mt-0.5 text-fg-muted">
                        {formatDate(o.delivery_date)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-fg-subtle">Solicitada</dt>
                      <dd className="mt-0.5 text-fg-muted">
                        {relativeTime(o.created_at)}
                      </dd>
                    </div>
                  </dl>

                  {o.notes && (
                    <div className="mt-4 rounded-lg bg-surface-muted px-3.5 py-2.5">
                      <p className="text-xs font-semibold text-fg-subtle">
                        Observaciones del cliente
                      </p>
                      <p className="mt-1 text-sm leading-relaxed text-fg-muted">
                        {o.notes}
                      </p>
                    </div>
                  )}
                </div>

                <div className="bg-surface-muted p-5 sm:p-6">
                  <OrderControls
                    orderId={o.id}
                    etapa={etapaDe(o)}
                    quotedTotal={o.quoted_total}
                    precioAprobado={Boolean(o.precio_aprobado_el)}
                    assignedTo={o.assigned_to}
                    staff={staff}
                  />
                  <Link href={`/portal/pedidos/${o.id}`} className="mt-3 inline-block text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">
                    Historial, seguimiento y cancelaciones →
                  </Link>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
