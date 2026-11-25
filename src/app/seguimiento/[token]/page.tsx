import type { Metadata } from "next";
import { accesoVerificado, enlacePorToken } from "@/lib/enlaces";
import { vistaSeguimiento } from "@/lib/pedidos/etapas";
import { ETAPA_PEDIDO, progresoDe } from "@/lib/cotizaciones/reglas";
import { formatDateTime, formatQuantity } from "@/lib/format";
import { verificarSeguimientoAction } from "@/app/actions/seguimiento";
import { Card } from "@/components/ui";
import { EnlaceNoDisponible } from "@/components/enlace-no-disponible";
import { VerificarCodigoForm } from "@/app/cotizacion/[token]/verificar-form";
import { PedirCodigo } from "@/components/pedir-codigo";
import { canalesDelEnlace } from "@/lib/codigos";
import { enmascararTelefono } from "@/lib/avisos/mensajeria";

export const metadata: Metadata = { title: "Seguimiento del despacho" };
export const dynamic = "force-dynamic";

/**
 * El seguimiento de un despacho para quien lo recibe, sin cuenta.
 *
 * De solo lectura y con lo mínimo: la referencia, el producto y el volumen, la
 * etapa y cuándo se registró cada paso. Nunca precios, facturas, condiciones,
 * la empresa, la dirección ni el vehículo: la página lee `vistaSeguimiento()`,
 * que elige esas columnas una a una.
 *
 * Las etapas las registra el personal a mano: no es una ubicación en vivo, y la
 * página no lo insinúa.
 */
export default async function SeguimientoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const enlace = enlacePorToken("seguimiento", token);
  if (!enlace) return <EnlaceNoDisponible tipo="seguimiento" />;

  // Con código fijo o con códigos automáticos, sin sesión verificada no se ve nada.
  const pideCodigo = Boolean(enlace.pin_hash) || enlace.modo === "automatico";
  if (pideCodigo && !(await accesoVerificado("seguimiento", token))) {
    return (
      <Card className="mx-auto max-w-md p-7">
        <h1 className="text-xl font-bold">Seguimiento de un despacho de Distrisel</h1>
        {enlace.modo === "automatico" ? (
          <div className="mt-4">
            <PedirCodigo token={token} tipo="seguimiento" canales={canalesDelEnlace(enlace)} destino={enmascararTelefono(enlace.telefono)} />
          </div>
        ) : (
          <p className="mt-2 text-sm leading-relaxed text-fg-muted">
            Escriba el código de seis cifras que le dio quien le compartió este enlace.
          </p>
        )}
        <div className="mt-6">
          <VerificarCodigoForm token={token} action={verificarSeguimientoAction} />
        </div>
      </Card>
    );
  }

  const v = vistaSeguimiento(enlace.pedido_id!);
  if (!v) return <EnlaceNoDisponible tipo="seguimiento" />;
  const fechaDe = new Map(v.pasos.map((p) => [p.etapa, p.fecha]));
  const fuera = ["fallido", "reprogramado", "cancelado", "rechazado"].includes(v.etapa);

  return (
    <div className="mx-auto max-w-2xl space-y-6" data-seguimiento>
      <Card className="p-6 sm:p-7">
        <p className="text-xs font-medium uppercase tracking-wider text-fg-subtle">Despacho</p>
        <h1 className="mt-1 font-mono text-2xl font-bold" data-seguimiento-codigo>{v.codigo}</h1>
        <p className="mt-1 text-sm text-fg-muted">
          {formatQuantity(v.cantidad, v.unidad)} de {v.producto}
        </p>
        <div className="mt-6 rounded-xl bg-surface-muted p-4">
          <p className="text-lg font-bold" data-seguimiento-etapa={v.etapa}>{ETAPA_PEDIDO[v.etapa].nombre}</p>
          <p className="mt-1 text-sm text-fg-muted">{ETAPA_PEDIDO[v.etapa].explicacion}</p>
          {v.actualizado && (
            <p className="mt-2 text-xs text-fg-subtle">Último cambio registrado: {formatDateTime(v.actualizado)}</p>
          )}
        </div>

        {!["cancelado", "rechazado"].includes(v.etapa) && (
          <ol className="mt-6 space-y-3" data-progreso>
            {progresoDe(v.etapa).map((p) => (
              <li key={p.etapa} className="flex items-center gap-3 text-sm">
                <span
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${
                    p.hecho ? "bg-brand-600 text-white" : "border border-border-base text-fg-subtle"
                  }`}
                  aria-hidden="true"
                >
                  {p.hecho ? "✓" : ""}
                </span>
                <span className={p.actual ? "font-semibold" : p.hecho ? "" : "text-fg-subtle"}>
                  {ETAPA_PEDIDO[p.etapa].nombre}
                </span>
                {p.hecho && fechaDe.get(p.etapa) && (
                  <span className="ml-auto text-xs text-fg-subtle">{formatDateTime(fechaDe.get(p.etapa)!)}</span>
                )}
              </li>
            ))}
          </ol>
        )}
        {fuera && (
          <p className="mt-4 text-sm text-fg-muted">
            Si tiene dudas sobre la entrega, consúltelas con quien le compartió este enlace.
          </p>
        )}
      </Card>
      <p className="text-center text-xs text-fg-subtle">
        Las etapas las registra el equipo de Distrisel a medida que avanzan. No es una ubicación en
        tiempo real.
      </p>
    </div>
  );
}
