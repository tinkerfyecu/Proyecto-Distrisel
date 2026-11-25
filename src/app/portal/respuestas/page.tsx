import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { listarPredefinidas } from "@/lib/data";
import { borrarPredefinidaAction } from "@/app/actions/mesa";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { FormularioPredefinida } from "./formulario";

export const metadata: Metadata = { title: "Respuestas predefinidas" };

/**
 * Las respuestas que el equipo reutiliza. Las escribe cualquiera del personal
 * —son de todos— y se ordenan por lo que más se usa. Al elegir una en un
 * ticket, los huecos se rellenan con los datos del caso.
 */
export default async function RespuestasPage() {
  await requireStaff();
  const lista = listarPredefinidas();
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Respuestas predefinidas"
        description="Textos que el equipo usa a menudo. En un ticket se eligen desde «Respuestas predefinidas», y también aparecen entre las sugerencias cuando encajan con la consulta."
      />

      <div className="card mb-8 p-6">
        <h2 className="text-base font-bold">Nueva respuesta</h2>
        <p className="mt-1 text-sm text-fg-muted">
          Puede dejar huecos que se rellenan solos: <code>{"{nombre}"}</code>, <code>{"{empresa}"}</code>,{" "}
          <code>{"{codigo}"}</code> (el del ticket) y <code>{"{ejecutivo}"}</code> (quien responde).
        </p>
        <FormularioPredefinida />
      </div>

      <ul className="space-y-3" data-lista-predefinidas>
        {lista.map((p) => (
          <li key={p.id} className="card p-5" data-predefinida-fila={p.id}>
            <details>
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{p.titulo}</span>
                <span className="text-xs text-fg-subtle">
                  {p.usos === 1 ? "usada 1 vez" : `usada ${p.usos} veces`}
                  {p.creada_por_nombre ? ` · de ${p.creada_por_nombre}` : ""} · {formatDate(p.actualizada)}
                </span>
              </summary>
              <p className="mt-3 whitespace-pre-wrap text-sm text-fg-muted">{p.cuerpo}</p>
              <div className="mt-4 border-t border-border-base pt-4">
                <FormularioPredefinida predefinida={p} />
                <form action={borrarPredefinidaAction} className="mt-2">
                  <input type="hidden" name="id" value={p.id} />
                  <button type="submit" className="btn btn-ghost btn-sm text-red-600 dark:text-red-400">
                    Borrar
                  </button>
                </form>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
