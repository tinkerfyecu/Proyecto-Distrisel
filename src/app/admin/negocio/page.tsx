import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import {
  ETIQUETA_CANAL,
  embudo,
  hayVentas,
  mejoresClientes,
  rendimientoEquipo,
  resumenNegocio,
  serieMensual,
  ventasPorCanal,
  ventasPorProducto,
} from "@/lib/business";
import { formatMoney, formatNumber, formatQuantity, relativeTime } from "@/lib/format";
import { Alert, Card, EmptyState, PageHeader } from "@/components/ui";
import { BarrasRanking, Embudo, SerieMensual } from "@/components/dashboard/charts";

export const metadata: Metadata = { title: "Negocio" };
export const dynamic = "force-dynamic";

const RANGOS = [
  { meses: 3, etiqueta: "3 meses" },
  { meses: 6, etiqueta: "6 meses" },
  { meses: 12, etiqueta: "12 meses" },
];

/**
 * Comparar contra un periodo anterior casi vacío produce porcentajes absurdos
 * —«+890 %» solo dice que antes no había casi nada—, así que por debajo de un
 * puñado de solicitudes no se compara y se dice por qué.
 */
const MINIMO_PARA_COMPARAR = 5;

function variacion(
  actual: number,
  anterior: number,
  pedidosAnteriores: number,
): { texto: string; tono: string } | null {
  if (!anterior || pedidosAnteriores < MINIMO_PARA_COMPARAR) return null;
  const pct = Math.round(((actual - anterior) / anterior) * 100);
  if (pct === 0) return { texto: "sin cambio", tono: "text-fg-subtle" };
  return {
    texto: `${pct > 0 ? "+" : ""}${pct} %`,
    tono: pct > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400",
  };
}

function Baldosa({
  valor,
  etiqueta,
  nota,
  cambio,
}: {
  valor: string;
  etiqueta: string;
  nota?: string;
  cambio?: { texto: string; tono: string } | null;
}) {
  return (
    <Card className="p-4">
      <div data-kpi={etiqueta} className="text-2xl font-extrabold tracking-tight tabular-nums">
        {valor}
      </div>
      <div className="mt-0.5 text-sm text-fg-muted">{etiqueta}</div>
      <div className="mt-2 flex items-baseline gap-2 text-xs">
        {cambio && (
          <span className={`whitespace-nowrap font-semibold ${cambio.tono}`}>{cambio.texto}</span>
        )}
        <span className="text-fg-subtle">
          {nota ?? (cambio ? "frente al periodo anterior" : "sin periodo anterior con que comparar")}
        </span>
      </div>
    </Card>
  );
}

export default async function NegocioPage({
  searchParams,
}: {
  searchParams: Promise<{ meses?: string }>;
}) {
  // Solo la dirección. Las cifras del negocio —facturación, márgenes por
  // cliente, rendimiento comparado del equipo— no son información que un
  // ejecutivo necesite para su trabajo, y sí lo es para quien dirige.
  await requireRole("admin");

  const { meses: mesesParam } = await searchParams;
  const meses = RANGOS.some((r) => String(r.meses) === mesesParam) ? Number(mesesParam) : 12;

  const { actual, anterior } = resumenNegocio(meses);
  const serie = serieMensual(meses);
  const productos = ventasPorProducto(meses);
  const clientes = mejoresClientes(meses);
  const equipo = rendimientoEquipo(meses).filter((e) => e.pedidos > 0 || e.registrados > 0);
  const canales = ventasPorCanal(meses);
  const etapas = embudo(meses);

  const selector = (
    <div className="flex gap-1 rounded-lg border border-border-base p-1">
      {RANGOS.map((r) => (
        <Link
          key={r.meses}
          href={`/admin/negocio?meses=${r.meses}`}
          className={`rounded-md px-3 py-1 text-sm font-semibold ${
            r.meses === meses
              ? "bg-brand-600 text-white"
              : "text-fg-muted hover:bg-surface-muted hover:text-fg"
          }`}
        >
          {r.etiqueta}
        </Link>
      ))}
    </div>
  );

  const unidad = productos[0]?.unidad ?? "galón";

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Analítica del negocio"
        description={`Ventas, volumen y clientes de los últimos ${meses} meses.`}
        actions={selector}
      />

      {!hayVentas() ? (
        <Card className="p-6">
          <EmptyState
            title="Todavía no hay ventas registradas"
            description="Registre la primera desde «Solicitudes» y aquí aparecerán las cifras."
            action={
              <Link href="/portal/pedidos/nueva" className="btn btn-primary">
                Registrar venta
              </Link>
            }
          />
        </Card>
      ) : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Baldosa
              valor={formatMoney(actual.ingresos)}
              etiqueta="Ventas cerradas"
              cambio={variacion(actual.ingresos, anterior.ingresos, anterior.pedidos)}
            />
            <Baldosa
              valor={`${formatNumber(Math.round(actual.volumen))} ${unidad === "galón" ? "gal" : unidad}`}
              etiqueta="Volumen despachado"
              cambio={variacion(actual.volumen, anterior.volumen, anterior.pedidos)}
            />
            <Baldosa
              valor={formatMoney(actual.ticketMedio)}
              etiqueta="Venta media"
              cambio={variacion(actual.ticketMedio, anterior.ticketMedio, anterior.pedidos)}
            />
            <Baldosa
              valor={`${actual.tasaCierre} %`}
              etiqueta="Cotizaciones que cierran"
              nota={`${actual.porCotizar} sin cotizar ahora`}
              cambio={variacion(actual.tasaCierre, anterior.tasaCierre, anterior.pedidos)}
            />
          </div>

          {actual.porCotizar > 0 && (
            <div className="mb-6">
              <Alert tone="warn" title={`${actual.porCotizar} solicitudes esperan cotización`}>
                Cada día sin cotizar es una venta que puede irse a otra
                comercializadora.{" "}
                <Link href="/portal/pedidos?estado=pendiente" className="font-semibold underline">
                  Verlas ahora
                </Link>
              </Alert>
            </div>
          )}

          {/* Dinero y galones son magnitudes distintas: dos gráficos con el
              mismo eje de tiempo, nunca dos escalas en uno solo. */}
          <div className="mb-6 grid gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <h2 className="text-base font-bold">Ventas por mes</h2>
              <p className="mb-4 mt-0.5 text-sm text-fg-muted">
                Solo lo confirmado, despachado o entregado.
              </p>
              <SerieMensual datos={serie} campo="ingresos" formato="dinero" />
            </Card>
            <Card className="p-5">
              <h2 className="text-base font-bold">Volumen por mes</h2>
              <p className="mb-4 mt-0.5 text-sm text-fg-muted">
                {unidad === "galón" ? "Galones" : unidad} despachados en el mismo periodo.
              </p>
              <SerieMensual datos={serie} campo="volumen" formato="numero" />
            </Card>
          </div>

          <div className="mb-6 grid items-start gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <h2 className="text-base font-bold">Qué se vende</h2>
              <p className="mb-4 mt-0.5 text-sm text-fg-muted">
                Facturación por producto en el periodo.
              </p>
              <BarrasRanking
                filas={productos.map((p) => ({
                  etiqueta: p.producto,
                  valor: Math.round(p.ingresos),
                  nota: `${formatQuantity(Math.round(p.volumen), p.unidad)} · ${p.pedidos} solicitudes`,
                  formato: "dinero" as const,
                }))}
              />
            </Card>

            <Card className="p-5">
              <h2 className="text-base font-bold">Cómo llegan los pedidos</h2>
              <p className="mb-4 mt-0.5 text-sm text-fg-muted">
                Canal por el que entró cada solicitud.
              </p>
              <BarrasRanking
                filas={canales.map((c) => ({
                  etiqueta: ETIQUETA_CANAL[c.canal] ?? c.canal,
                  valor: c.pedidos,
                  nota: c.ingresos ? `${formatMoney(c.ingresos)} cerrados` : undefined,
                }))}
                sufijo="solicitudes"
              />
            </Card>
          </div>

          <Card className="mb-6 p-5">
            <h2 className="text-base font-bold">Del pedido al despacho</h2>
            <p className="mb-4 mt-0.5 text-sm text-fg-muted">
              Cuántas solicitudes llegan a cada etapa. Cada una incluye las que ya la pasaron.
            </p>
            <Embudo etapas={etapas} />
          </Card>

          <div className="mb-6 grid items-start gap-4 lg:grid-cols-2">
            <Card className="min-w-0 p-5">
              <h2 className="text-base font-bold">Mejores clientes</h2>
              <p className="mb-4 mt-0.5 text-sm text-fg-muted">Por facturación en el periodo.</p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border-base">
                      <th className="p-2 text-left text-xs font-bold uppercase tracking-wider text-fg-subtle">
                        Cliente
                      </th>
                      <th className="p-2 text-right text-xs font-bold uppercase tracking-wider text-fg-subtle">
                        Facturado
                      </th>
                      <th className="p-2 text-right text-xs font-bold uppercase tracking-wider text-fg-subtle">
                        Volumen
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {clientes.map((c) => (
                      <tr key={c.id} className="border-b border-border-base last:border-0">
                        <td className="p-2">
                          <Link
                            href={`/portal/clientes/${c.id}`}
                            className="font-medium hover:underline"
                          >
                            {c.empresa ?? c.nombre}
                          </Link>
                          <div className="text-xs text-fg-subtle">
                            {c.pedidos} solicitudes · última {relativeTime(c.ultimo)}
                          </div>
                        </td>
                        <td className="p-2 text-right tabular-nums">
                          {formatMoney(c.ingresos)}
                        </td>
                        <td className="p-2 text-right tabular-nums text-fg-muted">
                          {formatNumber(Math.round(c.volumen))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card className="min-w-0 p-5">
              <h2 className="text-base font-bold">Equipo comercial</h2>
              <p className="mb-4 mt-0.5 text-sm text-fg-muted">
                Solicitudes a su cargo y cuántas registró en persona.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border-base">
                      <th className="p-2 text-left text-xs font-bold uppercase tracking-wider text-fg-subtle">
                        Ejecutivo
                      </th>
                      <th className="p-2 text-right text-xs font-bold uppercase tracking-wider text-fg-subtle">
                        Cerradas
                      </th>
                      <th className="p-2 text-right text-xs font-bold uppercase tracking-wider text-fg-subtle">
                        Registró
                      </th>
                      <th className="p-2 text-right text-xs font-bold uppercase tracking-wider text-fg-subtle">
                        Facturado
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {equipo.map((e) => (
                      <tr key={e.id} className="border-b border-border-base last:border-0">
                        <td className="p-2 font-medium">{e.nombre}</td>
                        <td className="p-2 text-right tabular-nums">
                          {e.cerrados}
                          <span className="text-xs text-fg-subtle"> / {e.pedidos}</span>
                        </td>
                        <td className="p-2 text-right tabular-nums text-fg-muted">
                          {e.registrados}
                        </td>
                        <td className="p-2 text-right tabular-nums">{formatMoney(e.ingresos)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </>
      )}

      <Alert tone="info" title="Qué cuenta como venta">
        Solo el dinero de las solicitudes confirmadas, despachadas o entregadas:
        una solicitud pendiente todavía no vale nada, y contarla inflaría las
        cifras. El volumen sigue el mismo criterio. Los pedidos que entran por
        teléfono, WhatsApp o visita comercial se registran desde{" "}
        <Link href="/portal/pedidos/nueva" className="font-semibold underline">
          Solicitudes → Registrar venta
        </Link>
        , y por eso el reparto por canal refleja el negocio completo y no solo lo
        que pasa por el portal.
      </Alert>
    </div>
  );
}
