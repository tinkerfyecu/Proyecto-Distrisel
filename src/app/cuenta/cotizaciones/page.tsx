import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { cotizacionesVisibles, getEmpresa } from "@/lib/data";
import { formatDate, formatDateTime, formatMoney, formatQuantity } from "@/lib/format";
import { aSqlite } from "@/lib/cotizaciones/reglas";
import { EmptyState, PageHeader } from "@/components/ui";
import { Icon } from "@/components/dashboard/icons";
import { EstadoCotizacionBadge } from "@/components/cotizaciones/vista";

export const metadata: Metadata = { title: "Cotizaciones" };

/**
 * Mis cotizaciones: las que pidió desde la cuenta, las que el personal registró
 * para ella y las que se trajo desde un enlace privado. Con empresa vinculada,
 * las de todas sus personas. Aquí no hay enlaces ni códigos: la cuenta basta.
 */
export default async function CotizacionesClientePage() {
  const user = await requireRole("customer");
  const empresa = user.empresa_id ? getEmpresa(user.empresa_id) : null;
  const lista = cotizacionesVisibles(user);
  const ahora = aSqlite(new Date());

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={empresa ? `Cotizaciones de ${empresa.nombre}` : "Mis cotizaciones"}
        description="Pida precio, negocie y acepte desde aquí. Aceptar una oferta no crea el pedido: Distrisel lo prepara aparte."
        actions={
          <Link href="/cuenta/cotizaciones/nueva" className="btn btn-primary">
            Pedir cotización
          </Link>
        }
      />

      {user.status === "pending" && (
        <p className="mb-6 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200" data-cuenta-en-revision>
          Su cuenta está en revisión. Ya puede pedir cotizaciones, negociarlas y aceptarlas con
          condiciones; el pedido se prepara cuando aprobemos la cuenta.
        </p>
      )}

      {lista.length === 0 ? (
        <EmptyState
          icon={<Icon name="pedidos" />}
          title="Todavía no tiene cotizaciones"
          description="Pida precio indicando el combustible, el volumen y el punto de entrega."
          action={
            <Link href="/cuenta/cotizaciones/nueva" className="btn btn-primary">
              Pedir la primera
            </Link>
          }
        />
      ) : (
        <div className="table-wrap">
          <table className="table" style={{ minWidth: "56rem" }}>
            <thead>
              <tr>
                <th>Código</th>
                {empresa && <th>Pidió</th>}
                <th>Pedido</th>
                <th>Estado</th>
                <th>Versión</th>
                <th>Validez</th>
                <th>Total</th>
                <th>Pedido</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((c) => (
                <tr key={c.id} data-cotizacion={c.code}>
                  <td className="whitespace-nowrap font-mono text-xs font-semibold">
                    <Link href={`/cuenta/cotizaciones/${c.id}`} className="hover:text-brand-600 dark:hover:text-brand-400">
                      {c.code}
                    </Link>
                  </td>
                  {empresa && <td className="text-sm">{c.user_id === user.id ? <span className="font-medium">Usted</span> : c.cliente_nombre}</td>}
                  <td>
                    <p className="font-medium">{c.product_name}</p>
                    <p className="text-xs text-fg-subtle">{formatQuantity(c.cantidad, c.unidad)} · {formatDate(c.creada)}</p>
                  </td>
                  <td>
                    <EstadoCotizacionBadge estado={c.estado} />
                  </td>
                  <td className="tabular-nums">{c.version_actual ?? "—"}</td>
                  <td className="text-xs">
                    {c.vence_el ? (c.vence_el > ahora ? `hasta ${formatDateTime(c.vence_el)}` : "vencida") : "—"}
                  </td>
                  <td className="tabular-nums font-medium">{c.total != null ? formatMoney(c.total) : "—"}</td>
                  <td className="text-xs">
                    {c.pedido_id ? (
                      <Link href={`/cuenta/pedidos/${c.pedido_id}`} className="font-mono font-semibold text-brand-600 dark:text-brand-400">
                        {c.pedido_code}
                      </Link>
                    ) : "—"}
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
