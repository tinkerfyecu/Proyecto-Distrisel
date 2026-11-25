import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { COLAS, contarCola, listarCotizaciones, proteccionDe, type Cola } from "@/lib/data";
import { aSqlite } from "@/lib/cotizaciones/reglas";
import { formatDateTime, formatMoney, formatQuantity, relativeTime } from "@/lib/format";
import { EmptyState, PageHeader } from "@/components/ui";
import { Icon } from "@/components/dashboard/icons";
import { EstadoCotizacionBadge } from "@/components/cotizaciones/vista";

export const metadata: Metadata = { title: "Cotizaciones" };

/**
 * La bandeja de cotizaciones del personal. Cualquier empleado puede tomar
 * cualquier caso: asignar una cotización es para saber quién responde, no para
 * cerrarle la puerta a los demás. Arriba, lo que Distrisel debe y vence antes.
 */
export default async function CotizacionesPersonalPage({
  searchParams,
}: {
  searchParams: Promise<{ cola?: string; q?: string; mias?: string }>;
}) {
  const [user, sp] = await Promise.all([requireStaff(), searchParams]);
  const cola = (COLAS.some((c) => c.clave === sp.cola) ? sp.cola : "activas") as Cola;
  const lista = listarCotizaciones({ cola, q: sp.q, asignadaA: sp.mias ? user.id : undefined });
  const ahora = aSqlite(new Date());
  const enlace = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const todo = { cola, q: sp.q, mias: sp.mias, ...extra };
    for (const [k, v] of Object.entries(todo)) if (v) p.set(k, v);
    return `/portal/cotizaciones?${p.toString()}`;
  };

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Cotizaciones"
        description="Solicitudes, ofertas, negociación y recuperación. Lo crítico primero: Distrisel debía responder y el plazo pasó."
        actions={<Link href="/portal/cotizaciones/nueva" className="btn btn-primary">Registrar solicitud</Link>}
      />

      <div className="mb-4 flex flex-wrap gap-2" data-colas>
        {COLAS.map((c) => {
          const n = contarCola(c.clave);
          return (
            <Link
              key={c.clave}
              href={enlace({ cola: c.clave })}
              data-cola={c.clave}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                cola === c.clave
                  ? "bg-brand-600 text-white"
                  : c.clave === "criticas" && n > 0
                    ? "border border-red-300 text-red-700 hover:bg-red-50 dark:border-red-500/40 dark:text-red-300"
                    : "border border-border-base text-fg-muted hover:bg-surface-muted hover:text-fg"
              }`}
            >
              {c.nombre} <span className="tabular-nums opacity-70">{n}</span>
            </Link>
          );
        })}
      </div>

      <form className="mb-6 flex flex-wrap items-end gap-3" action="/portal/cotizaciones">
        <input type="hidden" name="cola" value={cola} />
        <div className="min-w-[16rem] flex-1">
          <label className="label" htmlFor="q">Buscar</label>
          <input id="q" name="q" defaultValue={sp.q} className="input" placeholder="Código, cliente, empresa o correo" />
        </div>
        <label className="flex items-center gap-2 pb-2.5 text-sm">
          <input type="checkbox" name="mias" value="1" defaultChecked={Boolean(sp.mias)} /> Solo las mías
        </label>
        <button type="submit" className="btn btn-outline">Filtrar</button>
      </form>

      {lista.length === 0 ? (
        <EmptyState icon={<Icon name="negocio" />} title="Nada en esta bandeja" description="Pruebe con otra bandeja o quite el filtro." />
      ) : (
        <div className="table-wrap">
          <table className="table" style={{ minWidth: "64rem" }}>
            <thead>
              <tr>
                <th>Código</th>
                <th>Cliente</th>
                <th>Pedido</th>
                <th>Estado</th>
                <th>Responde</th>
                <th>Plazo</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((c) => {
                const critica = c.respuesta_debida_el != null && c.respuesta_debida_el <= ahora;
                const protegida = proteccionDe(c).length > 0;
                return (
                  <tr key={c.id} data-cotizacion={c.code} data-critica={critica ? "si" : undefined}>
                    <td className="whitespace-nowrap font-mono text-xs font-semibold">
                      <Link href={`/portal/cotizaciones/${c.id}`} className="hover:text-brand-600 dark:hover:text-brand-400">{c.code}</Link>
                      <p className="font-sans text-[0.6875rem] font-normal text-fg-subtle">{c.origen === "publico" ? "visitante" : c.origen}</p>
                    </td>
                    <td className="text-sm">
                      <p className="font-medium">{c.empresa_nombre ?? c.contacto_empresa ?? c.contacto_nombre}</p>
                      <p className="text-xs text-fg-subtle">{c.cliente_nombre ?? c.contacto_nombre}{c.user_id ? "" : " · sin cuenta"}</p>
                    </td>
                    <td className="text-sm">{formatQuantity(c.cantidad, c.unidad)}<p className="text-xs text-fg-subtle">{c.product_name}</p></td>
                    <td>
                      <EstadoCotizacionBadge estado={c.estado} />
                      {critica && <p className="mt-1 text-xs font-bold text-red-700 dark:text-red-400">CRÍTICA — respuesta vencida</p>}
                      {c.retenciones_activas > 0 && <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">Retenida</p>}
                    </td>
                    <td className="text-sm">{c.asignado_nombre ?? <span className="text-fg-subtle">Sin asignar</span>}</td>
                    <td className="text-xs">
                      {c.respuesta_debida_el
                        ? <>Responder {relativeTime(c.respuesta_debida_el)}</>
                        : c.borrar_desde && !protegida
                          ? <>Se borra tras {formatDateTime(c.borrar_desde)}</>
                          : c.vence_el
                            ? <>Vence {formatDateTime(c.vence_el)}</>
                            : "—"}
                    </td>
                    <td className="tabular-nums">{c.total != null ? formatMoney(c.total) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
