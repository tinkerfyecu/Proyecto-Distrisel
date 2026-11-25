import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { accesoVerificado, enlacePorToken } from "@/lib/enlaces";
import { getCotizacion, mensajesDe, versionDe, versionesDe } from "@/lib/data";
import { mantenerSiToca } from "@/lib/cotizaciones/mantenimiento";
import { permitido, vigente } from "@/lib/cotizaciones/reglas";
import {
  aceptarInvitadoAction,
  pedirCambiosInvitadoAction,
  rechazarInvitadoAction,
  salirCotizacionAction,
  vincularMiCuentaAction,
} from "@/app/actions/cotizacion-publica";
import { Alert, Card } from "@/components/ui";
import { EnlaceNoDisponible } from "@/components/enlace-no-disponible";
import { FormAccion } from "@/components/cotizaciones/form-accion";
import { RespuestaCliente } from "@/components/cotizaciones/respuesta-cliente";
import { Conversacion, DetalleVersion, ResumenSolicitud } from "@/components/cotizaciones/vista";
import { VerificarCodigoForm } from "./verificar-form";
import { PedirCodigo } from "@/components/pedir-codigo";
import { canalesDelEnlace } from "@/lib/codigos";
import { enmascararTelefono } from "@/lib/avisos/mensajeria";

export const metadata: Metadata = { title: "Su cotización" };
export const dynamic = "force-dynamic";

/**
 * La cotización de un visitante, por su enlace privado.
 *
 * El enlace solo no basta: sin el código, la página no dice ni de qué
 * cotización se trata. Con el código verificado se abre una sesión corta que
 * vale para esta cotización y ninguna otra.
 */
export default async function CotizacionPrivadaPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  mantenerSiToca();
  const enlace = enlacePorToken("cotizacion", token);
  if (!enlace) return <EnlaceNoDisponible tipo="cotizacion" token={token} />;

  const acceso = await accesoVerificado("cotizacion", token);
  if (!acceso) {
    const automatico = enlace.modo === "automatico";
    return (
      <Card className="mx-auto max-w-md p-7">
        <h1 className="text-xl font-bold">Cotización privada de Distrisel</h1>
        {automatico ? (
          <>
            <p className="mt-2 text-sm leading-relaxed text-fg-muted">
              Para ver el precio y las condiciones, confirme que es usted con un código que le
              enviamos al teléfono que nos dejó. Así, si este enlace llega a otra persona, no ve
              su cotización.
            </p>
            <div className="mt-6">
              <PedirCodigo token={token} tipo="cotizacion" canales={canalesDelEnlace(enlace)} destino={enmascararTelefono(enlace.telefono)} />
            </div>
          </>
        ) : (
          <p className="mt-2 text-sm leading-relaxed text-fg-muted">
            Para ver el precio y las condiciones, escriba el código de seis cifras que le dio su
            ejecutivo de Distrisel. Si no lo tiene, llámenos: lo damos por un canal distinto del
            correo para que nadie más pueda abrirla.
          </p>
        )}
        <div className="mt-6">
          <VerificarCodigoForm token={token} />
        </div>
      </Card>
    );
  }

  const c = getCotizacion(enlace.cotizacion_id!);
  if (!c) return <EnlaceNoDisponible tipo="cotizacion" token={token} />;
  const actual = versionDe(c.id, c.version_actual);
  const anteriores = versionesDe(c.id).filter((v) => v.numero !== c.version_actual);
  const usuario = await getCurrentUser();
  const ocultos = { token };
  const puedeAceptar = permitido("aceptar", c) && vigente(actual);

  return (
    <div className="mx-auto max-w-3xl space-y-6" data-cotizacion-privada>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Su cotización</h1>
        <form action={salirCotizacionAction}>
          <input type="hidden" name="token" value={token} />
          <button type="submit" className="btn btn-ghost btn-sm">Cerrar en este equipo</button>
        </form>
      </div>

      <ResumenSolicitud c={c} />

      {actual ? (
        <Card className="p-5 sm:p-6">
          <DetalleVersion v={actual} />
          <div className="mt-6">
            <RespuestaCliente
              code={c.code}
              ocultos={ocultos}
              oferta={actual}
              puede={{
                aceptar: puedeAceptar,
                pedirCambios: permitido("pedir_cambios", c),
                rechazar: permitido("rechazar", c),
              }}
              cambiosAbiertos={c.cambios_abiertos}
              condicion={
                c.vinculo_pendiente
                  ? "Antes de preparar el pedido, Distrisel tiene que aprobar su cuenta de cliente."
                  : "Para que Distrisel prepare el pedido, tendrá que crear su cuenta de cliente."
              }
              aceptar={aceptarInvitadoAction}
              pedirCambios={pedirCambiosInvitadoAction}
              rechazar={rechazarInvitadoAction}
            />
          </div>
        </Card>
      ) : (
        <Alert tone="info">Todavía no hay una oferta. Le avisaremos cuando esté lista.</Alert>
      )}

      <Card className="p-5 sm:p-6" data-cuenta-cliente>
        <h2 className="text-base font-bold">Su cuenta de cliente</h2>
        {c.vinculo_pendiente ? (
          <p className="mt-2 text-sm text-fg-muted" data-vinculo-pendiente>
            Ya creó su cuenta. La cotización pasará a ella cuando Distrisel la apruebe; mientras
            tanto puede seguir usando este enlace.
          </p>
        ) : usuario?.role === "customer" ? (
          <>
            <p className="mt-2 text-sm text-fg-muted">
              Entró como {usuario.name}. Puede llevar esta cotización a su cuenta y seguirla desde ahí.
            </p>
            <div className="mt-4">
              <FormAccion action={vincularMiCuentaAction} ocultos={ocultos} boton="Añadirla a mi cuenta" exito="Pedido el vínculo: se completará al aprobar su cuenta." datos="vincular" />
            </div>
          </>
        ) : (
          <>
            <p className="mt-2 text-sm text-fg-muted">
              Para que Distrisel le prepare un pedido necesita una cuenta de cliente. Créela desde
              aquí y esta cotización pasará a ella —con su historial y su aceptación— en cuanto
              aprobemos la cuenta. No tendrá que pedirla otra vez.
            </p>
            <Link href="/registro?desde=cotizacion" className="btn btn-outline btn-sm mt-4">
              Crear mi cuenta de cliente
            </Link>
          </>
        )}
      </Card>

      <Card className="p-5 sm:p-6">
        <h2 className="mb-4 text-base font-bold">Historial</h2>
        <Conversacion mensajes={mensajesDe(c.id)} />
        {anteriores.length > 0 && (
          <details className="mt-6">
            <summary className="cursor-pointer text-sm font-medium">Versiones anteriores ({anteriores.length})</summary>
            <div className="mt-4 space-y-6">
              {anteriores.map((v) => (
                <div key={v.id} className="rounded-lg border border-border-base p-4 opacity-80">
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
