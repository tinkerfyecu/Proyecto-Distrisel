import { crearSeguimientoAction, revocarSeguimientoAction } from "@/app/actions/seguimiento";
import { FormAccion } from "@/components/cotizaciones/form-accion";
import type { Enlace } from "@/lib/enlaces";
import { formatDateTime } from "@/lib/format";
import { canalesConfigurados, enmascararTelefono } from "@/lib/avisos/mensajeria";
import { correoConfigurado } from "@/lib/avisos/correo";

/**
 * Crear, regenerar y revocar el enlace de seguimiento de un pedido. La
 * dirección y el código se enseñan al crearlo y nunca más: en la base solo
 * queda su huella. Para pasárselo a otra persona más tarde, se crea uno nuevo
 * y el anterior deja de valer.
 */
export function GestionSeguimiento({
  orderId,
  activo,
  disponible,
  sinPinPermitido,
}: {
  orderId: number;
  activo: Enlace | null;
  disponible: boolean;
  sinPinPermitido: boolean;
}) {
  // Con proveedor de SMS o WhatsApp, el enlace y los códigos pueden llegarle
  // solos a quien recibe el despacho.
  const canales = canalesConfigurados();
  // Sin proveedor de correo, el enlace se enseña aquí para pasarlo; los códigos siguen llegando solos.
  const conCorreo = correoConfigurado();
  if (!disponible) {
    return <p className="text-sm text-fg-subtle">El enlace de seguimiento se puede crear cuando el pedido esté confirmado.</p>;
  }
  return (
    <div className="space-y-4" data-gestion-seguimiento>
      <p className="text-sm text-fg-muted" data-estado-enlace={activo ? "activo" : "sin-enlace"}>
        {activo
          ? `Hay un enlace activo, creado el ${formatDateTime(activo.creado)}${activo.modo === "automatico" ? `, con códigos automáticos al ${enmascararTelefono(activo.telefono)}` : activo.pin_hash ? ", con código" : ", sin código"}${
              activo.vence_el ? `; vence el ${formatDateTime(activo.vence_el)}` : "; dura hasta unos días después de la entrega"
            }.`
          : "No hay ningún enlace activo."}
      </p>
      <p className="text-xs text-fg-subtle">
        Quien lo reciba verá solo la etapa del despacho y cuándo cambió: ni precios, ni facturas, ni su cuenta.
      </p>
      <FormAccion
        action={crearSeguimientoAction}
        ocultos={{ orderId }}
        boton={activo ? "Crear un enlace nuevo (anula el actual)" : "Crear enlace de seguimiento"}
        claseBoton="btn btn-outline btn-sm"
        datos="crear-seguimiento"
      >
        {canales.length > 0 && (
          <fieldset className={`grid gap-3 ${conCorreo ? "sm:grid-cols-3" : "sm:grid-cols-2"}`} data-receptor>
            <legend className="mb-2 text-sm font-medium">
              Quién lo recibe <span className="font-normal text-fg-subtle">(opcional: con su móvil, el código le llega solo)</span>
            </legend>
            <div>
              <label className="label" htmlFor={`telefonoReceptor-${orderId}`}>Móvil</label>
              <input id={`telefonoReceptor-${orderId}`} name="telefonoReceptor" inputMode="tel" className="input" placeholder="099 123 4567" />
            </div>
            {conCorreo && (
              <div>
                <label className="label" htmlFor={`correoReceptor-${orderId}`}>Correo</label>
                <input id={`correoReceptor-${orderId}`} name="correoReceptor" type="email" className="input" placeholder="bodega@empresa.com" />
              </div>
            )}
            <div>
              <label className="label" htmlFor={`canalReceptor-${orderId}`}>Código por</label>
              <select id={`canalReceptor-${orderId}`} name="canalReceptor" className="select" defaultValue={canales[0]}>
                {canales.map((c) => (
                  <option key={c} value={c}>{c === "whatsapp" ? "WhatsApp" : "SMS"}</option>
                ))}
              </select>
            </div>
          </fieldset>
        )}
        {sinPinPermitido && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="sinPin" value="1" /> Sin código (cualquiera con el enlace ve el estado)
          </label>
        )}
      </FormAccion>
      {activo && (
        <FormAccion
          action={revocarSeguimientoAction}
          ocultos={{ orderId }}
          boton="Revocar el enlace"
          claseBoton="btn btn-ghost btn-sm text-red-600 dark:text-red-400"
          exito="Enlace revocado: ya no abre nada."
          datos="revocar-seguimiento"
        />
      )}
    </div>
  );
}
