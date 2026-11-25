import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import {
  cuentasDeEmpresa,
  empresaQuePuedePedir,
  getEmpresa,
  pedidosPendientes,
  solicitudesVisibles,
  ultimoPedidoEmpresa,
} from "@/lib/data";
import { cancelOrderAction } from "@/app/actions/orders";
import { pedirUnirseAction } from "@/app/actions/account";
import {
  formatDate,
  formatMoney,
  formatQuantity,
  orderStatusClasses,
} from "@/lib/format";
import { ETAPA_PEDIDO, cancelableDirecto } from "@/lib/cotizaciones/reglas";
import { etapaDe } from "@/lib/pedidos/etapas";
import { Alert, Badge, EmptyState, PageHeader } from "@/components/ui";
import { Icon } from "@/components/dashboard/icons";

export const metadata: Metadata = { title: "Solicitudes" };

export default async function PedidosPage({
  searchParams,
}: {
  searchParams: Promise<{ de?: string }>;
}) {
  const [user, sp] = await Promise.all([requireRole("customer"), searchParams]);
  const empresa = user.empresa_id ? getEmpresa(user.empresa_id) : null;
  const colegas = empresa
    ? cuentasDeEmpresa(empresa.id).filter((c) => c.id !== user.id && c.status !== "suspended")
    : [];
  // Sin empresa: el estado de su pedido para unirse, o la empresa a la que
  // puede pedirlo. Con empresa: quién espera para entrar en ella, a la vista de
  // quienes mejor saben si esa persona trabaja ahí.
  const pedido = empresa ? null : ultimoPedidoEmpresa(user.id);
  const puedePedir = empresa ? null : empresaQuePuedePedir(user);
  const esperando = empresa ? pedidosPendientes(empresa.id) : [];
  const soloMias = sp.de === "mias";
  const todas = solicitudesVisibles(user);
  const orders = soloMias ? todas.filter((o) => o.user_id === user.id) : todas;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={empresa ? `Solicitudes de ${empresa.nombre}` : "Mis solicitudes"}
        description={
          empresa
            ? "Las de todas las personas de su empresa: antes de pedir, mire si alguien ya lo hizo."
            : "Cotizaciones y despachos de combustible pedidos a Distrisel."
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/cuenta/cotizaciones/nueva" className="btn btn-outline">
              Pedir cotización
            </Link>
            <Link href="/cuenta/pedidos/nuevo" className="btn btn-primary">
              Nueva solicitud
            </Link>
          </div>
        }
      />

      {pedido?.estado === "pendiente" && (
        <div className="mb-6" data-pedido-estado="pendiente">
          <Alert tone="info" title={`Pidió unirse a ${pedido.empresa_nombre}`}>
            Distrisel tiene que aprobarlo. Cuando lo haga, aquí verá las solicitudes de
            todas las personas de su empresa; mientras tanto, solo las suyas.
          </Alert>
        </div>
      )}
      {pedido?.estado === "rechazado" && !puedePedir && (
        <p className="mb-6 text-sm text-fg-muted" data-pedido-estado="rechazado">
          Distrisel no aprobó su vinculación a {pedido.empresa_nombre}. Si cree que es un
          error, escríbanos desde soporte.
        </p>
      )}
      {puedePedir && pedido?.estado !== "pendiente" && (
        <div className="card mb-6 flex flex-wrap items-center justify-between gap-3 p-5" data-puede-pedir>
          <p className="text-sm text-fg-muted">
            Su RUC coincide con el de <span className="font-medium text-fg">{puedePedir.nombre}</span>.
            Si trabaja ahí, pida unirse para ver las solicitudes de sus colegas. Lo aprueba
            Distrisel.
          </p>
          <form action={pedirUnirseAction}>
            <button type="submit" className="btn btn-outline btn-sm">
              Pedir unirme a {puedePedir.nombre}
            </button>
          </form>
        </div>
      )}

      {esperando.length > 0 && (
        <p className="mb-4 text-sm text-fg-muted" data-esperando>
          Esperan aprobación para unirse a su empresa:{" "}
          <span className="font-medium text-fg">
            {esperando.map((e) => `${e.name} (${e.email})`).join(", ")}
          </span>
          . Si no conoce a alguien, avísenos desde soporte antes de que lo aprobemos.
        </p>
      )}

      {empresa && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-fg-muted" data-colegas>
            {colegas.length > 0 ? (
              <>
                Compartidas con{" "}
                <span className="font-medium text-fg">
                  {colegas.map((c) => c.name).join(", ")}
                </span>
                .
              </>
            ) : (
              "Por ahora es la única persona de su empresa en la plataforma."
            )}
          </p>
          {/* Un filtro y no dos páginas: lo normal es querer ver todas, para no
              pedir dos veces; «solo las mías» es para cuando se busca algo propio. */}
          <div className="flex gap-2 text-sm">
            <Link
              href="/cuenta/pedidos"
              className={`rounded-lg px-3 py-1.5 font-medium ${
                soloMias
                  ? "border border-border-base text-fg-muted hover:bg-surface-muted"
                  : "bg-brand-600 text-white"
              }`}
            >
              De la empresa
            </Link>
            <Link
              href="/cuenta/pedidos?de=mias"
              className={`rounded-lg px-3 py-1.5 font-medium ${
                soloMias
                  ? "bg-brand-600 text-white"
                  : "border border-border-base text-fg-muted hover:bg-surface-muted"
              }`}
            >
              Solo las mías
            </Link>
          </div>
        </div>
      )}

      {orders.length === 0 ? (
        <EmptyState
          icon={<Icon name="pedidos" />}
          title="No tiene solicitudes registradas"
          description="Solicite una cotización indicando producto, volumen y punto de entrega. Nuestro equipo comercial le responderá con las condiciones."
          action={
            <Link href="/cuenta/pedidos/nuevo" className="btn btn-primary">
              Crear la primera
            </Link>
          }
        />
      ) : (
        <div className="table-wrap">
          {/* Con la columna «Pidió» la tabla no cabe en un portátil: mejor que se
              desplace a que el código de cada solicitud se parta en tres líneas. */}
          <table className="table" style={{ minWidth: empresa ? "60rem" : undefined }}>
            <thead>
              <tr>
                <th>Código</th>
                {empresa && <th>Pidió</th>}
                <th>Producto</th>
                <th>Volumen</th>
                <th>Entrega</th>
                <th>Estado</th>
                <th>Cotización</th>
                <th className="text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} data-codigo={o.code}>
                  <td className="whitespace-nowrap font-mono text-xs font-semibold">
                    <Link href={`/cuenta/pedidos/${o.id}`} className="hover:text-brand-600 dark:hover:text-brand-400">
                      {o.code}
                    </Link>
                  </td>
                  {empresa && (
                    <td className="whitespace-nowrap text-sm">
                      {o.user_id === user.id ? (
                        <span className="font-medium">Usted</span>
                      ) : (
                        o.customer_name
                      )}
                    </td>
                  )}
                  <td>
                    <Link
                      href={`/productos/${o.product_slug}`}
                      className="font-medium hover:text-brand-600 dark:hover:text-brand-400"
                    >
                      {o.product_name}
                    </Link>
                    {o.notes && (
                      <p className="mt-0.5 max-w-xs truncate text-xs text-fg-subtle">
                        {o.notes}
                      </p>
                    )}
                  </td>
                  <td className="tabular-nums">
                    {formatQuantity(o.quantity, o.unit)}
                  </td>
                  <td>
                    <p>{formatDate(o.delivery_date)}</p>
                    <p className="max-w-[14rem] truncate text-xs text-fg-subtle">
                      {o.delivery_address}
                    </p>
                  </td>
                  <td>
                    <Badge className={orderStatusClasses(o.status)}>
                      {ETAPA_PEDIDO[etapaDe(o)].nombre}
                    </Badge>
                    {o.cancelacion_pedida_el && (
                      <p className="mt-1 text-xs text-red-600 dark:text-red-400">Cancelación pedida</p>
                    )}
                  </td>
                  <td className="tabular-nums font-medium">
                    {formatMoney(o.quoted_total)}
                  </td>
                  <td className="text-right">
                    {/* Cancela solo quien la pidió: ver la de un colega sirve
                        para no repetirla, no para deshacer su trabajo. */}
                    {o.user_id === user.id && cancelableDirecto(etapaDe(o)) ? (
                      <form action={cancelOrderAction}>
                        <input type="hidden" name="orderId" value={o.id} />
                        <button
                          type="submit"
                          className="btn btn-ghost btn-sm text-red-600 dark:text-red-400"
                        >
                          Cancelar
                        </button>
                      </form>
                    ) : (
                      <span className="text-xs text-fg-subtle">—</span>
                    )}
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
