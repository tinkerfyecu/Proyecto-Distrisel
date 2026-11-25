import Link from "next/link";
import { marcarLeidasAction } from "@/app/actions/avisos";
import type { Notificacion } from "@/lib/datos/avisos";
import { formatDateTime } from "@/lib/format";
import { EmptyState, PageHeader } from "@/components/ui";
import { Icon } from "@/components/dashboard/icons";

/** Los avisos de una cuenta: qué pasó, cuándo, con qué registro, y si se leyó. */
export function CentroAvisos({ avisos }: { avisos: Notificacion[] }) {
  const sinLeer = avisos.filter((a) => !a.leida_el).length;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Avisos"
        description="Lo que pasó en sus tickets, cotizaciones y pedidos. Los mismos avisos van por correo, sin precios."
        actions={
          sinLeer > 0 ? (
            <form action={marcarLeidasAction}>
              <button type="submit" className="btn btn-outline btn-sm">Marcar todo como leído</button>
            </form>
          ) : undefined
        }
      />
      {avisos.length === 0 ? (
        <EmptyState icon={<Icon name="mensajes" />} title="Sin avisos" description="Aquí aparecerá lo que pase en sus tickets, cotizaciones y pedidos." />
      ) : (
        <ul className="space-y-2" data-avisos>
          {avisos.map((a) => (
            <li
              key={a.id}
              data-aviso={a.evento}
              data-leido={a.leida_el ? "si" : "no"}
              className={`card flex flex-wrap items-start justify-between gap-3 p-4 ${a.leida_el ? "opacity-70" : "border-l-4 border-l-brand-500"}`}
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold">{a.titulo}</p>
                {a.cuerpo && <p className="mt-0.5 text-sm text-fg-muted">{a.cuerpo}</p>}
                <p className="mt-1 text-xs text-fg-subtle">{formatDateTime(a.creada)}</p>
              </div>
              <div className="flex shrink-0 gap-2">
                {a.enlace && (
                  <Link href={a.enlace} className="btn btn-outline btn-sm">Ver</Link>
                )}
                {!a.leida_el && (
                  <form action={marcarLeidasAction}>
                    <input type="hidden" name="id" value={a.id} />
                    <button type="submit" className="btn btn-ghost btn-sm">Leído</button>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
