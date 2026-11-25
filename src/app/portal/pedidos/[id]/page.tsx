import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { getSetting } from "@/lib/db";
import { getOrder, listStaff } from "@/lib/data";
import { enlaceActivo } from "@/lib/enlaces";
import { etapaDe, eventosDe } from "@/lib/pedidos/etapas";
import { ETAPA_PEDIDO } from "@/lib/cotizaciones/reglas";
import { resolverCancelacionAction } from "@/app/actions/orders";
import { formatDate, formatDateTime, formatMoney, formatQuantity } from "@/lib/format";
import { Alert, Badge, Card } from "@/components/ui";
import { OrderControls } from "@/components/dashboard/order-controls";
import { FormAccion } from "@/components/cotizaciones/form-accion";
import { HistorialPedido } from "@/components/pedidos/historial";
import { GestionSeguimiento } from "@/components/pedidos/seguimiento-gestion";

export const metadata: Metadata = { title: "Pedido" };

export default async function PedidoPersonalPage({ params }: { params: Promise<{ id: string }> }) {
  const [, { id }] = await Promise.all([requireStaff(), params]);
  const o = getOrder(Number(id));
  if (!o) notFound();
  const etapa = etapaDe(o);

  return (
    <div className="mx-auto max-w-4xl space-y-6" data-pedido-personal={o.code}>
      <Link href="/portal/pedidos" className="text-sm text-fg-muted hover:text-fg">← Solicitudes</Link>
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-mono text-xl font-bold">{o.code}</h1>
          <Badge><span data-etapa={etapa}>{ETAPA_PEDIDO[etapa].nombre}</span></Badge>
        </div>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          <div><dt className="text-xs text-fg-subtle">Cliente</dt><dd>{o.customer_company ?? o.customer_name} · {o.customer_name}</dd></div>
          <div><dt className="text-xs text-fg-subtle">Pedido</dt><dd>{formatQuantity(o.quantity, o.unit)} de {o.product_name}</dd></div>
          <div><dt className="text-xs text-fg-subtle">Entrega</dt><dd>{o.delivery_address}{o.delivery_date ? ` · ${formatDate(o.delivery_date)}` : ""}</dd></div>
          <div><dt className="text-xs text-fg-subtle">Precio</dt><dd>{formatMoney(o.quoted_total)}{o.cargo_entrega ? ` + ${formatMoney(o.cargo_entrega)} de entrega` : ""}</dd></div>
          <div>
            <dt className="text-xs text-fg-subtle">Aprobado por el cliente</dt>
            <dd data-precio-aprobado={o.precio_aprobado_el ? "si" : "no"}>
              {o.precio_aprobado_el ? `${formatDateTime(o.precio_aprobado_el)} · ${o.precio_aprobado_por}` : "Todavía no"}
            </dd>
          </div>
          {o.cotizacion_id && (
            <div><dt className="text-xs text-fg-subtle">Cotización</dt><dd><Link href={`/portal/cotizaciones/${o.cotizacion_id}`} className="underline">Ver</Link></dd></div>
          )}
        </dl>
      </Card>

      {o.cancelacion_pedida_el && (
        <Card className="border-red-300 p-5 sm:p-6 dark:border-red-500/40" data-cancelacion-pedida>
          <h2 className="text-base font-bold">El cliente pidió cancelarlo</h2>
          <p className="mt-1 text-sm text-fg-muted">El {formatDateTime(o.cancelacion_pedida_el)}: {o.cancelacion_motivo}</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <FormAccion action={resolverCancelacionAction} ocultos={{ orderId: o.id, decision: "aprobar" }} boton="Cancelar el pedido" claseBoton="btn btn-sm border border-red-300 text-red-700 dark:text-red-300" datos="aprobar-cancelacion">
              <input name="motivo" className="input" placeholder="Nota (opcional)" aria-label="Nota" />
            </FormAccion>
            <FormAccion action={resolverCancelacionAction} ocultos={{ orderId: o.id, decision: "rechazar" }} boton="No se puede cancelar" claseBoton="btn btn-outline btn-sm" datos="rechazar-cancelacion">
              <input name="motivo" required minLength={5} className="input" placeholder="Por qué, para el cliente" aria-label="Motivo" />
            </FormAccion>
          </div>
        </Card>
      )}

      <Card className="p-5 sm:p-6">
        <h2 className="mb-3 text-base font-bold">Etapa, precio y responsable</h2>
        <OrderControls
          orderId={o.id}
          etapa={etapa}
          quotedTotal={o.quoted_total}
          precioAprobado={Boolean(o.precio_aprobado_el)}
          assignedTo={o.assigned_to}
          staff={listStaff()}
        />
      </Card>

      <Card className="p-5 sm:p-6">
        <h2 className="mb-3 text-base font-bold">Enlace de seguimiento</h2>
        <GestionSeguimiento
          orderId={o.id}
          activo={enlaceActivo("seguimiento", o.id)}
          disponible={!["pendiente_confirmacion", "cambios_pendientes", "rechazado"].includes(etapa)}
          sinPinPermitido={getSetting("seguimiento_pin_obligatorio", "1") !== "1"}
        />
      </Card>

      <Card className="p-5 sm:p-6">
        <h2 className="mb-3 text-base font-bold">Historial</h2>
        <HistorialPedido eventos={eventosDe(o.id)} interno />
        {!eventosDe(o.id).length && (
          <Alert tone="info">Este pedido es anterior al historial de etapas: sus cambios están en la bitácora de auditoría.</Alert>
        )}
      </Card>
    </div>
  );
}
