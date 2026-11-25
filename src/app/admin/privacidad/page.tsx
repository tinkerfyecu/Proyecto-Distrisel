import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { listarSolicitudesDerechos, ultimaPurga } from "@/lib/data";
import { purgarAhoraAction } from "@/app/actions/privacidad";
import { CONSERVACION, DERECHOS, DIAS_RESPUESTA } from "@/lib/privacidad";
import { formatDate, formatDateTime } from "@/lib/format";
import { Card, PageHeader } from "@/components/ui";
import { ResolverSolicitud } from "./resolver-form";

export const metadata: Metadata = { title: "Privacidad" };

/**
 * Lo que la LOPDP pide hacer a quien administra: atender cada solicitud de un
 * titular en quince días y no guardar nada más tiempo del necesario.
 */
export default async function PrivacidadPage() {
  await requireRole("admin");
  const solicitudes = listarSolicitudesDerechos();
  const pendientes = solicitudes.filter((s) => s.estado === "pendiente");
  const resueltas = solicitudes.filter((s) => s.estado !== "pendiente");
  const purga = ultimaPurga();

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <PageHeader
        title="Privacidad"
        description={`Solicitudes de los titulares de datos —se responden en ${DIAS_RESPUESTA} días como máximo— y conservación de los datos.`}
      />

      <section data-cola-derechos>
        <h2 className="mb-3 text-lg font-bold">
          Solicitudes pendientes{pendientes.length > 0 && ` (${pendientes.length})`}
        </h2>
        {pendientes.length === 0 ? (
          <p className="text-sm text-fg-subtle">No hay ninguna esperando respuesta.</p>
        ) : (
          <div className="space-y-4">
            {pendientes.map((s) => {
              const urgente = s.dias_restantes <= 3;
              return (
                <Card key={s.id} className="p-5">
                  <div data-solicitud={s.correo} data-tipo={s.tipo}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold">
                          {DERECHOS[s.tipo].nombre} <span className="font-normal text-fg-subtle">(art. {DERECHOS[s.tipo].articulo})</span>
                        </p>
                        <p className="text-sm text-fg-muted">
                          {s.nombre ?? "—"} · {s.correo} · desde {formatDateTime(s.creada)}
                        </p>
                      </div>
                      <p
                        data-vence
                        className={`text-sm font-semibold ${urgente ? "text-red-600 dark:text-red-400" : "text-fg-muted"}`}
                      >
                        {s.dias_restantes < 0
                          ? `Vencida hace ${-s.dias_restantes} ${-s.dias_restantes === 1 ? "día" : "días"}`
                          : `Vence el ${formatDate(s.vence)} (${s.dias_restantes} ${s.dias_restantes === 1 ? "día" : "días"})`}
                      </p>
                    </div>
                    {s.detalle && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-surface-muted p-3 text-sm">{s.detalle}</p>}
                    {s.tipo === "eliminacion" && (
                      <p className="mt-3 text-xs text-fg-subtle">
                        Anonimizar deja la cuenta sin nombre, correo, teléfono, empresa ni RUC, la
                        suspende y borra sus preferencias, su segundo factor, sus conversaciones con el
                        asistente y sus mensajes del formulario. Sus solicitudes de combustible se
                        conservan, ya sin decir de quién son, por la obligación tributaria (art. 18.2).
                      </p>
                    )}
                    <div className="mt-4">
                      <ResolverSolicitud id={s.id} esEliminacion={s.tipo === "eliminacion"} />
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {resueltas.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-bold">Resueltas</h2>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Derecho</th>
                  <th>Titular</th>
                  <th>Estado</th>
                  <th>Resuelta</th>
                </tr>
              </thead>
              <tbody>
                {resueltas.map((s) => (
                  <tr key={s.id}>
                    <td className="text-sm">{DERECHOS[s.tipo].nombre}</td>
                    <td className="text-sm">{s.correo}</td>
                    <td className="text-sm">{s.estado === "atendida" ? "Atendida" : "Rechazada"}</td>
                    <td className="text-sm text-fg-muted">{formatDateTime(s.resuelta)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Card className="p-6">
        <h2 className="text-lg font-bold">Conservación</h2>
        <p className="mt-1 text-sm text-fg-muted">
          Lo que ya no hace falta se borra solo, una vez al día (art. 10, i): las páginas vistas
          a los {CONSERVACION.visitasMeses} meses, las conversaciones del asistente que no
          acabaron en ticket a los {CONSERVACION.conversacionesMeses}, y los mensajes del
          formulario ya atendidos a los {CONSERVACION.contactoMeses}.
        </p>
        <p className="mt-3 text-sm" data-ultima-purga>
          {purga
            ? `Última limpieza: ${formatDateTime(purga.fecha.replace("T", " ").slice(0, 19))} — ${purga.visitas} visitas, ${purga.conversaciones} conversaciones y ${purga.contacto} mensajes borrados.`
            : "Todavía no se ha hecho ninguna limpieza."}
        </p>
        <form action={purgarAhoraAction} className="mt-4">
          <button type="submit" className="btn btn-outline btn-sm">
            Limpiar ahora
          </button>
        </form>
      </Card>
    </div>
  );
}
