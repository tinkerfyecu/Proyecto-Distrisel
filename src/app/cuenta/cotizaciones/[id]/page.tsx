import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { cotizacionDeCliente, mensajesDe, versionDe, versionesDe } from "@/lib/data";
import { permitido, vigente } from "@/lib/cotizaciones/reglas";
import { aceptarAction, pedirCambiosAction, rechazarAction } from "@/app/actions/cotizaciones";
import { formatDateTime } from "@/lib/format";
import { Alert, Card } from "@/components/ui";
import { RespuestaCliente } from "@/components/cotizaciones/respuesta-cliente";
import {
  Conversacion,
  DetalleVersion,
  ResumenSolicitud,
  semanaDeRecuperacion,
} from "@/components/cotizaciones/vista";

export const metadata: Metadata = { title: "Cotización" };

export default async function CotizacionClientePage({ params }: { params: Promise<{ id: string }> }) {
  const [user, { id }] = await Promise.all([requireRole("customer"), params]);
  // Una sola puerta: si no es suya ni de su empresa, no existe para esta cuenta.
  const c = cotizacionDeCliente(user, Number(id));
  if (!c) notFound();
  const actual = versionDe(c.id, c.version_actual);
  const anteriores = versionesDe(c.id).filter((v) => v.numero !== c.version_actual);
  const propia = c.user_id === user.id;

  return (
    <div className="mx-auto max-w-3xl space-y-6" data-cotizacion-cuenta>
      <Link href="/cuenta/cotizaciones" className="text-sm text-fg-muted hover:text-fg">← Cotizaciones</Link>
      <ResumenSolicitud c={c} />

      {c.pedido_id && (
        <Alert tone="success" title={`Pedido ${c.pedido_code}`}>
          Distrisel creó el pedido a partir de esta cotización.{" "}
          <Link href={`/cuenta/pedidos/${c.pedido_id}`} className="font-semibold underline">Seguirlo</Link>
        </Alert>
      )}
      {semanaDeRecuperacion(c) && (
        <Alert tone="warn" title="Esta oferta venció">
          Su precio ya no se puede aceptar. Si todavía le interesa, pida cambios para que le
          preparemos una oferta nueva, o llámenos. Sin novedades, la cotización se borra después del{" "}
          {formatDateTime(c.borrar_desde)}.
        </Alert>
      )}

      {actual ? (
        <Card className="p-5 sm:p-6">
          <DetalleVersion v={actual} />
          <div className="mt-6">
            {propia ? (
              <RespuestaCliente
                code={c.code}
                ocultos={{ cotizacionId: String(c.id) }}
                oferta={actual}
                puede={{
                  aceptar: permitido("aceptar", c) && vigente(actual),
                  pedirCambios: permitido("pedir_cambios", c),
                  rechazar: permitido("rechazar", c),
                }}
                cambiosAbiertos={c.cambios_abiertos}
                condicion={
                  user.status === "active"
                    ? null
                    : "Su cuenta está en revisión: la aceptación queda condicionada a que la aprobemos."
                }
                aceptar={aceptarAction}
                pedirCambios={pedirCambiosAction}
                rechazar={rechazarAction}
              />
            ) : (
              <p className="text-sm text-fg-subtle">
                La pidió {c.cliente_nombre}, de su empresa: la puede ver, pero responde quien la pidió.
              </p>
            )}
          </div>
        </Card>
      ) : (
        <Alert tone="info">Todavía no hay una oferta. Le avisaremos aquí y por correo cuando esté lista.</Alert>
      )}

      <Card className="p-5 sm:p-6">
        <h2 className="mb-4 text-base font-bold">Historial</h2>
        <Conversacion mensajes={mensajesDe(c.id)} />
        {anteriores.length > 0 && (
          <details className="mt-6">
            <summary className="cursor-pointer text-sm font-medium">Versiones anteriores ({anteriores.length})</summary>
            <div className="mt-4 space-y-6">
              {anteriores.map((v) => (
                <div key={v.id} className="rounded-lg border border-border-base p-4 opacity-80" data-version-anterior={v.numero}>
                  <DetalleVersion v={v} />
                  <p className="mt-2 text-xs text-fg-subtle">Reemplazada: ya no se puede aceptar.</p>
                </div>
              ))}
            </div>
          </details>
        )}
      </Card>
    </div>
  );
}
