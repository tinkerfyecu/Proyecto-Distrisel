import Link from "next/link";
import { requireRole } from "@/lib/auth";
import {
  customerStats,
  getEmpresa,
  getPreferences,
  listTickets,
  solicitudesVisibles,
  ultimoPedidoEmpresa,
} from "@/lib/data";
import {
  formatDate,
  formatNumber,
  formatQuantity,
  orderStatusClasses,
  relativeTime,
  ticketStatusClasses,
} from "@/lib/format";
import { ORDER_STATUS_LABEL, TICKET_STATUS_LABEL } from "@/lib/types";
import { Alert, Badge, Card, EmptyState, PageHeader, StatCard } from "@/components/ui";
import { Icon } from "@/components/dashboard/icons";
import { estadoSegundoFactor } from "@/lib/segundo-factor";

export default async function CuentaPage({
  searchParams,
}: {
  searchParams: Promise<{ bienvenida?: string }>;
}) {
  const [user, { bienvenida }] = await Promise.all([
    requireRole("customer"),
    searchParams,
  ]);

  const stats = customerStats(user.id, user.empresa_id);
  const prefs = getPreferences(user.id);
  const orders = solicitudesVisibles(user).slice(0, 5);
  const empresa = user.empresa_id ? getEmpresa(user.empresa_id) : null;
  const pedido = empresa ? null : ultimoPedidoEmpresa(user.id);
  const tickets = listTickets({ userId: user.id }).slice(0, 5);
  const sinSegundoFactor = !estadoSegundoFactor(user.id).activo;

  const firstName = user.name.split(" ")[0];

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={`Hola, ${firstName}`}
        description={
          empresa
            ? `Panel de ${empresa.nombre}`
            : user.company
              ? `Panel de ${user.company}`
              : "Resumen de su actividad con Distrisel"
        }
        actions={
          <>
            <Link href="/cuenta/pedidos/nuevo" className="btn btn-primary">
              Nueva solicitud
            </Link>
            <Link href="/cuenta/tickets/nuevo" className="btn btn-outline">
              Abrir ticket
            </Link>
          </>
        }
      />

      {bienvenida === "1" && (
        <div className="mb-6">
          <Alert tone="success" title="Cuenta creada">
            Bienvenido a Distrisel. Su cuenta quedó registrada y está en
            revisión: el equipo verificará la documentación habilitante de su
            empresa antes de activarla para solicitudes de combustible.
          </Alert>
        </div>
      )}

      {pedido?.estado === "pendiente" && (
        <div className="mb-6">
          <Alert tone="info" title={`Pidió unirse a ${pedido.empresa_nombre}`}>
            Su RUC coincide con el de esa empresa. Cuando Distrisel lo apruebe, verá las
            solicitudes de sus colegas para no pedir dos veces lo mismo.
          </Alert>
        </div>
      )}

      {user.status === "pending" && bienvenida !== "1" && (
        <div className="mb-6">
          <Alert tone="warn" title="Cuenta en revisión">
            Estamos verificando la documentación de su empresa. Mientras tanto
            puede pedir cotizaciones, negociarlas y aceptarlas con condiciones, y
            abrir tickets de soporte; los pedidos se habilitarán al completar el
            proceso.
          </Alert>
        </div>
      )}

      {/* A un cliente no se le exige —el personal sí, con siete días de plazo—,
          pero su cuenta pide combustible a nombre de la empresa: se le recomienda
          sin cerrarle el paso. */}
      {sinSegundoFactor && (
        <div className="mb-6" data-recomendar-2fa>
          <Alert tone="info" title="Recomendado: verificación en dos pasos">
            Con ella, quien averigüe su contraseña no puede entrar ni pedir
            combustible a nombre de su empresa: hace falta también su huella o su
            rostro —con una llave de acceso— o un código de su teléfono. No es
            obligatoria y se activa en dos minutos.{" "}
            <Link href="/cuenta/seguridad" className="font-semibold underline">
              Activarla
            </Link>
          </Alert>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={empresa ? "Solicitudes activas de la empresa" : "Solicitudes activas"}
          value={stats.activeOrders}
          hint={`${stats.totalOrders} en total`}
          href="/cuenta/pedidos"
          icon={<Icon name="pedidos" />}
        />
        <StatCard
          label="Tickets abiertos"
          value={stats.openTickets}
          hint={`${stats.totalTickets} en total`}
          href="/cuenta/tickets"
          tone={stats.openTickets > 0 ? "warn" : "default"}
          icon={<Icon name="tickets" />}
        />
        <StatCard
          label="Volumen del año"
          value={formatNumber(stats.volumeThisYear)}
          hint="galones confirmados"
          href="/cuenta/pedidos"
          icon={<Icon name="productos" />}
        />
        <StatCard
          label="Estado de cuenta"
          value={user.status === "active" ? "Activa" : "En revisión"}
          hint={`Cliente desde ${formatDate(user.created_at)}`}
          tone={user.status === "active" ? "good" : "warn"}
          href="/cuenta/perfil"
          icon={<Icon name="perfil" />}
        />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        {/* Solicitudes recientes */}
        <Card className="p-6">
          <div className="mb-5 flex items-center justify-between gap-4">
            <h2 className="text-lg font-bold">Solicitudes recientes</h2>
            <Link
              href="/cuenta/pedidos"
              className="text-sm font-semibold text-brand-600 hover:underline dark:text-brand-400"
            >
              Ver todas
            </Link>
          </div>

          {orders.length === 0 ? (
            <EmptyState
              title="Aún no tiene solicitudes"
              description="Cuando pida una cotización de combustible aparecerá aquí."
              action={
                <Link href="/cuenta/pedidos/nuevo" className="btn btn-primary btn-sm">
                  Nueva solicitud
                </Link>
              }
            />
          ) : (
            <ul className="space-y-3">
              {orders.map((o) => (
                <li key={o.id}>
                  <Link
                    href="/cuenta/pedidos"
                    className="block rounded-xl border border-border-base p-3.5 transition hover:border-brand-400"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">
                          {o.product_name}
                        </p>
                        <p className="mt-0.5 text-xs text-fg-subtle">
                          {o.code} · {formatQuantity(o.quantity, o.unit)}
                          {empresa && ` · ${o.user_id === user.id ? "usted" : o.customer_name}`}
                        </p>
                      </div>
                      <Badge className={orderStatusClasses(o.status)}>
                        {ORDER_STATUS_LABEL[o.status]}
                      </Badge>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Tickets recientes */}
        <Card className="p-6">
          <div className="mb-5 flex items-center justify-between gap-4">
            <h2 className="text-lg font-bold">Soporte</h2>
            <Link
              href="/cuenta/tickets"
              className="text-sm font-semibold text-brand-600 hover:underline dark:text-brand-400"
            >
              Ver todos
            </Link>
          </div>

          {tickets.length === 0 ? (
            <EmptyState
              title="Sin tickets de soporte"
              description="Si necesita ayuda, abra un ticket y un ejecutivo le responderá."
              action={
                <Link href="/cuenta/tickets/nuevo" className="btn btn-primary btn-sm">
                  Abrir ticket
                </Link>
              }
            />
          ) : (
            <ul className="space-y-3">
              {tickets.map((t) => (
                <li key={t.id}>
                  <Link
                    href={`/cuenta/tickets/${t.id}`}
                    className="block rounded-xl border border-border-base p-3.5 transition hover:border-brand-400"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">
                          {t.subject}
                        </p>
                        <p className="mt-0.5 text-xs text-fg-subtle">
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

      {/* Preferencias guardadas */}
      <Card className="mt-6 p-6">
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 className="text-lg font-bold">Sus preferencias</h2>
          <Link
            href="/cuenta/preferencias"
            className="text-sm font-semibold text-brand-600 hover:underline dark:text-brand-400"
          >
            Editar
          </Link>
        </div>
        <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Punto de entrega", prefs?.delivery_address],
            ["Ciudad", prefs?.city],
            ["Contacto operativo", prefs?.contact_person],
            ["Sector", prefs?.sector],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">
                {label}
              </dt>
              <dd className="mt-1 text-sm text-fg-muted">
                {value || <span className="text-fg-subtle">Sin definir</span>}
              </dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}
