import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { getSetting } from "@/lib/db";
import { solicitudesVisibles } from "@/lib/data";
import { enlaceActivo } from "@/lib/enlaces";
import { etapaDe, eventosDe } from "@/lib/pedidos/etapas";
import {
  ETAPA_PEDIDO,
  cancelableDirecto,
  cancelacionSolicitable,
  progresoDe,
} from "@/lib/cotizaciones/reglas";
import { aprobarPrecioAction, cancelOrderAction, pedirCancelacionAction } from "@/app/actions/orders";
import { formatDate, formatMoney, formatQuantity } from "@/lib/format";
import { Alert, Badge, Card } from "@/components/ui";
import { FormAccion } from "@/components/cotizaciones/form-accion";
import { HistorialPedido } from "@/components/pedidos/historial";
import { GestionSeguimiento } from "@/components/pedidos/seguimiento-gestion";

export const metadata: Metadata = { title: "Pedido" };

export default async function PedidoClientePage({ params }: { params: Promise<{ id: string }> }) {
  const [user, { id }] = await Promise.all([requireRole("customer"), params]);
  // La misma puerta que la lista: lo de su empresa, o lo suyo.
  const o = solicitudesVisibles(user).find((x) => x.id === Number(id));
  if (!o) notFound();
  const etapa = etapaDe(o);
  const propio = o.user_id === user.id;

  return (
    <div className="mx-auto max-w-3xl space-y-6" data-pedido-cuenta>
      <Link href="/cuenta/pedidos" className="text-sm text-fg-muted hover:text-fg">← Solicitudes</Link>
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-bold">{o.code}</span>
          <Badge><span data-etapa={etapa}>{ETAPA_PEDIDO[etapa].nombre}</span></Badge>
          {o.cancelacion_pedida_el && <Badge className="border-red-300 text-red-700 dark:text-red-300">Cancelación pedida</Badge>}
        </div>
        <p className="mt-2 text-sm text-fg-muted">{ETAPA_PEDIDO[etapa].explicacion}</p>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          <div><dt className="text-xs text-fg-subtle">Pedido</dt><dd>{formatQuantity(o.quantity, o.unit)} de {o.product_name}</dd></div>
          <div><dt className="text-xs text-fg-subtle">Entrega</dt><dd>{o.delivery_address}{o.delivery_date ? ` · ${formatDate(o.delivery_date)}` : ""}</dd></div>
          <div><dt className="text-xs text-fg-subtle">Valor (sin impuestos)</dt><dd className="font-semibold">{formatMoney(o.quoted_total)}{o.cargo_entrega ? ` + ${formatMoney(o.cargo_entrega)} de entrega` : ""}</dd></div>
        </dl>
        {o.cotizacion_id && (
          <p className="mt-3 text-sm">
            <Link href={`/cuenta/cotizaciones/${o.cotizacion_id}`} className="text-brand-600 underline dark:text-brand-400">Ver la cotización de la que salió</Link>
          </p>
        )}
        {!["cancelado", "rechazado"].includes(etapa) && (
          <ol className="mt-5 flex flex-wrap gap-2 text-xs">
            {progresoDe(etapa).map((p) => (
              <li key={p.etapa} className={`rounded-full px-2.5 py-1 ${p.hecho ? "bg-brand-600 text-white" : "border border-border-base text-fg-subtle"}`}>
                {ETAPA_PEDIDO[p.etapa].nombre}
              </li>
            ))}
          </ol>
        )}
      </Card>

      {etapa === "cambios_pendientes" && o.quoted_total != null && (
        <Card className="p-5 sm:p-6" data-aprobar-precio>
          <h2 className="text-base font-bold">Precio por aprobar</h2>
          <p className="mt-1 text-sm text-fg-muted">
            Distrisel propone {formatMoney(o.quoted_total)} por {formatQuantity(o.quantity, o.unit)}.
            El pedido se confirma después de que usted lo apruebe.
          </p>
          {propio ? (
            <div className="mt-4">
              <FormAccion action={aprobarPrecioAction} ocultos={{ orderId: o.id }} boton="Aprobar el precio" exito="Precio aprobado." />
            </div>
          ) : (
            <p className="mt-2 text-xs text-fg-subtle">Lo aprueba quien hizo el pedido, {o.customer_name}.</p>
          )}
        </Card>
      )}

      {propio && cancelableDirecto(etapa) && (
        <form action={cancelOrderAction}>
          <input type="hidden" name="orderId" value={o.id} />
          <button type="submit" className="btn btn-ghost btn-sm text-red-600 dark:text-red-400">Cancelar este pedido</button>
        </form>
      )}
      {propio && cancelacionSolicitable(etapa) && !o.cancelacion_pedida_el && (
        <Card className="p-5 sm:p-6">
          <h2 className="text-base font-bold">¿Necesita cancelarlo?</h2>
          <p className="mt-1 text-sm text-fg-muted">El pedido ya está confirmado: Distrisel revisa la cancelación antes de que salga.</p>
          <div className="mt-4">
            <FormAccion action={pedirCancelacionAction} ocultos={{ orderId: o.id }} boton="Pedir la cancelación" exito="Pedimos la cancelación; le avisaremos." claseBoton="btn btn-outline btn-sm" datos="pedir-cancelacion">
              <label className="label" htmlFor="motivoCancelacion">Motivo</label>
              <textarea id="motivoCancelacion" name="motivo" required minLength={5} maxLength={500} className="textarea" />
            </FormAccion>
          </div>
        </Card>
      )}
      {o.cancelacion_pedida_el && (
        <Alert tone="warn" title="Cancelación pedida">Distrisel la está revisando. Motivo: {o.cancelacion_motivo}</Alert>
      )}

      <Card className="p-5 sm:p-6">
        <h2 className="mb-3 text-base font-bold">Compartir el seguimiento</h2>
        <GestionSeguimiento
          orderId={o.id}
          activo={enlaceActivo("seguimiento", o.id)}
          disponible={!["pendiente_confirmacion", "cambios_pendientes", "rechazado"].includes(etapa)}
          sinPinPermitido={getSetting("seguimiento_pin_obligatorio", "1") !== "1"}
        />
      </Card>

      <Card className="p-5 sm:p-6">
        <h2 className="mb-3 text-base font-bold">Historial</h2>
        <HistorialPedido eventos={eventosDe(o.id)} />
      </Card>
    </div>
  );
}
