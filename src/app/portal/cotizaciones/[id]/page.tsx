import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import {
  aceptacionDe,
  getCotizacion,
  listProducts,
  listStaff,
  mensajesDe,
  proteccionDe,
  retencionesDe,
  versionDe,
  versionesDe,
} from "@/lib/data";
import { ultimoEnlace } from "@/lib/enlaces";
import { canalesConfigurados, enmascararTelefono, normalizarMovil } from "@/lib/avisos/mensajeria";
import { correoConfigurado } from "@/lib/avisos/correo";
import { diasValidezPorDefecto, precioAceptadoVigente } from "@/lib/cotizaciones/operaciones";
import {
  ESTADO_COTIZACION,
  aSqlite,
  fechaEcuador,
  permitido,
  sumarDiasAFecha,
  vigente,
} from "@/lib/cotizaciones/reglas";
import {
  anotarAction,
  asignarCotizacionAction,
  cerrarCotizacionAction,
  crearPedidoAction,
  emitirVersionAction,
  enviarEnlaceAction,
  liberarRetencionAction,
  marcarTrabajoAction,
  reabrirAction,
  registrarAceptacionAction,
  responderCambiosAction,
  retenerAction,
  revalidarAction,
  revocarEnlaceAction,
} from "@/app/actions/cotizaciones";
import { formatDate, formatDateTime, formatQuantity } from "@/lib/format";
import { Alert, Card } from "@/components/ui";
import { FormAccion } from "@/components/cotizaciones/form-accion";
import { Conversacion, DetalleVersion, EstadoCotizacionBadge } from "@/components/cotizaciones/vista";

export const metadata: Metadata = { title: "Cotización" };

/**
 * Una cotización, para el personal: todo el flujo en una página. Cualquiera del
 * personal puede trabajarla, esté asignada a quien esté. Cada formulario llama a
 * una operación que vuelve a comprobar el estado en el servidor: lo que esta
 * página enseña u oculta es comodidad, no la regla.
 */
export default async function CotizacionPersonalPage({ params }: { params: Promise<{ id: string }> }) {
  const [, { id }] = await Promise.all([requireStaff(), params]);
  const c = getCotizacion(Number(id));
  if (!c) notFound();
  const actual = versionDe(c.id, c.version_actual);
  const versiones = versionesDe(c.id);
  const aceptacion = aceptacionDe(c.id, c.version_actual);
  const retenciones = retencionesDe(c.id);
  const staff = listStaff().filter((s) => s.status === "active");
  const productos = listProducts();
  const proteccion = proteccionDe(c);
  const enlace = c.user_id ? null : ultimoEnlace("cotizacion", c.id);
  // Se puede mandar solo si hay un móvil al que mandar el código y un proveedor.
  // El enlace va por correo y el código por SMS o WhatsApp: hacen falta los dos.
  const sinAutomatico = !normalizarMovil(c.contacto_telefono)
    ? "No hay un móvil válido para enviarlo solo."
    : !canalesConfigurados().length
      ? "No hay proveedor de SMS ni de WhatsApp configurado para enviarlo solo."
      : !correoConfigurado()
        ? "No hay proveedor de correo configurado para enviar el enlace solo."
        : null;
  const automatizable = !c.user_id && !sinAutomatico;
  const ahora = aSqlite(new Date());
  const critica = c.respuesta_debida_el != null && c.respuesta_debida_el <= ahora;
  const ocultos = { cotizacionId: c.id };
  const recuperable = permitido("reabrir", { ...c, protegida: c.retenciones_activas > 0 });
  const base = actual ?? null;
  const hoy = fechaEcuador(new Date());

  return (
    <div className="mx-auto max-w-5xl space-y-6" data-cotizacion-personal={c.code}>
      <Link href="/portal/cotizaciones" className="text-sm text-fg-muted hover:text-fg">← Cotizaciones</Link>

      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-mono text-xl font-bold">{c.code}</h1>
          <EstadoCotizacionBadge estado={c.estado} />
          {critica && (
            <span className="rounded-md bg-red-600 px-2 py-0.5 text-xs font-bold text-white" data-critica>
              CRÍTICA — RESPUESTA DE DISTRISEL VENCIDA
            </span>
          )}
        </div>
        <p className="mt-2 text-sm text-fg-muted">{ESTADO_COTIZACION[c.estado].explicacion}</p>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-fg-subtle">Distrisel debe responder</dt>
            <dd data-respuesta-debida>{c.respuesta_debida_el ? formatDateTime(c.respuesta_debida_el) : "No debe nada"}</dd>
          </div>
          <div>
            <dt className="text-xs text-fg-subtle">Borrado</dt>
            <dd data-borrar-desde>
              {proteccion.length
                ? "Protegida"
                : c.borrar_desde
                  ? `A partir del ${formatDateTime(c.borrar_desde)}`
                  : "Sin plazo"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-fg-subtle">Origen</dt>
            <dd>{c.origen === "publico" ? "Sitio web, sin cuenta" : c.origen === "cuenta" ? "Cuenta de cliente" : "Registrada por el personal"} · {formatDateTime(c.creada)}</dd>
          </div>
        </dl>
        {proteccion.length > 0 && (
          <ul className="mt-3 list-inside list-disc text-xs text-fg-muted" data-proteccion>
            {proteccion.map((m) => <li key={m}>{m}</li>)}
          </ul>
        )}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <FormAccion action={asignarCotizacionAction} ocultos={ocultos} boton="Asignar" exito="Asignada." className="flex items-end gap-2" claseBoton="btn btn-outline btn-sm">
            <div className="flex-1">
              <label className="label" htmlFor="asignadaA">Responsable</label>
              <select id="asignadaA" name="asignadaA" className="select" defaultValue={c.asignada_a ?? 0}>
                <option value={0}>Sin asignar</option>
                {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          </FormAccion>
          {["recibida", "en_revision"].includes(c.estado) && (
            <FormAccion action={marcarTrabajoAction} ocultos={{ ...ocultos, estado: c.estado === "recibida" ? "en_revision" : "preparando" }} boton={c.estado === "recibida" ? "Marcar en revisión" : "Marcar preparando oferta"} className="flex items-end" claseBoton="btn btn-outline btn-sm" />
          )}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5 sm:p-6">
          <h2 className="text-base font-bold">Solicitud</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div><dt className="text-xs text-fg-subtle">Pidió</dt><dd>{formatQuantity(c.cantidad, c.unidad)} de {c.product_name}</dd></div>
            <div><dt className="text-xs text-fg-subtle">Entrega</dt><dd>{c.direccion_entrega}{c.fecha_deseada ? ` · ${formatDate(c.fecha_deseada)}` : ""}</dd></div>
            {c.contacto_sitio && <div><dt className="text-xs text-fg-subtle">Recibe</dt><dd>{c.contacto_sitio}</dd></div>}
            {c.instrucciones && <div><dt className="text-xs text-fg-subtle">Indicaciones</dt><dd className="whitespace-pre-line">{c.instrucciones}</dd></div>}
          </dl>
        </Card>
        <Card className="p-5 sm:p-6">
          <h2 className="text-base font-bold">Cliente</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div><dt className="text-xs text-fg-subtle">Contacto</dt><dd>{c.contacto_nombre} · {c.contacto_correo}{c.contacto_telefono ? ` · ${c.contacto_telefono}` : ""}</dd></div>
            {(c.contacto_empresa || c.contacto_ruc) && <div><dt className="text-xs text-fg-subtle">Empresa que escribió</dt><dd>{c.contacto_empresa}{c.contacto_ruc ? ` · RUC ${c.contacto_ruc}` : ""}</dd></div>}
            {c.canal_preferido && <div><dt className="text-xs text-fg-subtle">Prefiere</dt><dd>{c.canal_preferido}</dd></div>}
            <div>
              <dt className="text-xs text-fg-subtle">Cuenta</dt>
              <dd data-cuenta-estado={c.user_id ? c.cliente_estado : c.vinculo_pendiente ? "vinculo-pendiente" : "sin-cuenta"}>
                {c.user_id
                  ? `${c.cliente_nombre}${c.empresa_nombre ? ` · ${c.empresa_nombre}` : ""} · ${c.cliente_estado === "active" ? "aprobada" : c.cliente_estado === "pending" ? "en revisión" : "suspendida"}`
                  : c.vinculo_pendiente
                    ? `${c.vinculo_nombre} creó su cuenta desde el enlace; se vincula al aprobarla.`
                    : "Sin cuenta: la ve por su enlace privado."}
              </dd>
            </div>
          </dl>
          {!c.user_id && (
            <div className="mt-4 border-t border-border-base pt-4" data-enlace-privado>
              <h3 className="text-sm font-bold">Enlace privado</h3>
              <p className="mt-1 text-xs text-fg-muted" data-estado-enlace={enlace ? (enlace.revocado_el ? "revocado" : enlace.vence_el && enlace.vence_el <= ahora ? "vencido" : "activo") : "sin-enlace"}>
                {enlace
                  ? enlace.revocado_el
                    ? `Revocado el ${formatDateTime(enlace.revocado_el)}.`
                    : enlace.vence_el && enlace.vence_el <= ahora
                      ? `Venció el ${formatDateTime(enlace.vence_el)}.`
                      : `Activo desde ${formatDateTime(enlace.creado)}, vence ${formatDateTime(enlace.vence_el)}.${enlace.ultimo_uso ? ` Usado por última vez ${formatDateTime(enlace.ultimo_uso)}.` : " Aún no se abrió."}`
                  : "Todavía no se envió."}
              </p>
              {enlace && (
                <p className="mt-1 text-xs text-fg-muted" data-modo-enlace={enlace.modo}>
                  {enlace.modo === "automatico"
                    ? `Códigos automáticos por ${enlace.canal === "whatsapp" ? "WhatsApp" : "SMS"} al ${enmascararTelefono(enlace.telefono)}${enlace.verificado_el ? `; verificado el ${formatDateTime(enlace.verificado_el)}` : ""}.`
                    : "Código manual: lo da el ejecutivo por teléfono."}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {automatizable ? (
                  <FormAccion action={enviarEnlaceAction} ocultos={{ ...ocultos, modo: "automatico" }} boton={enlace ? "Enviar un enlace nuevo" : "Enviar el enlace"} claseBoton="btn btn-primary btn-sm" datos="enviar-enlace-automatico" />
                ) : null}
                <FormAccion action={enviarEnlaceAction} ocultos={ocultos} boton="Enlace con código manual" claseBoton={automatizable ? "btn btn-outline btn-sm" : "btn btn-primary btn-sm"} datos="enviar-enlace" />
                {enlace && !enlace.revocado_el && (
                  <FormAccion action={revocarEnlaceAction} ocultos={ocultos} boton="Revocar" exito="Revocado." claseBoton="btn btn-ghost btn-sm text-red-600 dark:text-red-400" datos="revocar-enlace" />
                )}
              </div>
              <p className="mt-2 text-xs text-fg-subtle" data-envio-automatico={automatizable ? "si" : "no"}>
                {automatizable
                  ? "Al emitir la oferta el enlace sale solo, por correo y sin precio, y el código le llega al cliente por SMS o WhatsApp cuando lo pide. El código manual es para quien no puede recibirlos: lo da usted por teléfono."
                  : `El código lo da usted por teléfono: no lo ponga en el correo. ${sinAutomatico}`}
              </p>
            </div>
          )}
        </Card>
      </div>

      {actual && (
        <Card className="p-5 sm:p-6">
          <DetalleVersion v={actual} />
          {aceptacion && (
            <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200" data-aceptacion={aceptacion.tipo}>
              Aceptada el {formatDateTime(aceptacion.creada)} por {aceptacion.por === "personal" ? `Distrisel en nombre del cliente (${aceptacion.canal})` : aceptacion.por}
              {aceptacion.tipo !== "aprobada" && " — con condiciones"}
              {aceptacion.revalidada_hasta && ` · precio revalidado hasta el ${formatDateTime(aceptacion.revalidada_hasta)}`}.
            </p>
          )}
        </Card>
      )}

      {c.cambios_abiertos > 0 && (
        <Card className="border-amber-300 p-5 sm:p-6 dark:border-amber-500/40" data-responder-cambios>
          <h2 className="text-base font-bold">El cliente pidió cambios</h2>
          <p className="mt-1 text-sm text-fg-muted">
            Respóndale con una versión nueva (abajo), o sin ella: no aceptando los cambios o pidiéndole
            que aclare algo. Abrir esta página no cuenta como respuesta.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <FormAccion action={responderCambiosAction} ocultos={{ ...ocultos, decision: "rechazar" }} boton="No aceptar los cambios" claseBoton="btn btn-outline btn-sm" datos="rechazar-cambios">
              <label className="label" htmlFor="cuerpoRechazo">Motivo, para el cliente</label>
              <textarea id="cuerpoRechazo" name="cuerpo" required minLength={10} className="textarea" />
            </FormAccion>
            <FormAccion action={responderCambiosAction} ocultos={{ ...ocultos, decision: "aclaracion" }} boton="Pedir una aclaración" claseBoton="btn btn-outline btn-sm" datos="pedir-aclaracion">
              <label className="label" htmlFor="cuerpoAclaracion">Qué necesita saber</label>
              <textarea id="cuerpoAclaracion" name="cuerpo" required minLength={10} className="textarea" />
            </FormAccion>
          </div>
        </Card>
      )}

      {permitido("emitir", c) && (
        <Card className="p-5 sm:p-6">
          <h2 className="text-base font-bold">{actual ? `Emitir la versión ${actual.numero + 1}` : "Emitir la oferta"}</h2>
          <p className="mt-1 text-sm text-fg-muted">
            El precio lo pone usted; la plataforma solo calcula subtotal, impuestos y total, al centavo.
            {actual && " La versión vigente queda como historia y deja de poder aceptarse."}
          </p>
          <FormAccion action={emitirVersionAction} ocultos={ocultos} boton="Emitir y avisar al cliente" exito="Versión emitida y cliente avisado." className="mt-4 space-y-4" datos="emitir-version">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="label" htmlFor="productId">Combustible</label>
                <select id="productId" name="productId" className="select" defaultValue={base?.product_id ?? c.product_id}>
                  {productos.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="cantidad">Volumen ({c.unidad}es)</label>
                <input id="cantidad" name="cantidad" type="number" step="any" min="0" required className="input" defaultValue={base?.cantidad ?? c.cantidad} />
              </div>
              <div>
                <label className="label" htmlFor="precioUnitario">Precio por {c.unidad} (USD)</label>
                <input id="precioUnitario" name="precioUnitario" type="number" step="0.0001" min="0" required className="input" placeholder="0.0000" />
              </div>
              <div>
                <label className="label" htmlFor="cargoEntrega">Cargo de entrega (USD)</label>
                <input id="cargoEntrega" name="cargoEntrega" type="number" step="0.01" min="0" className="input" defaultValue={base?.cargo_entrega ?? 0} />
              </div>
              <div>
                <label className="label" htmlFor="impuestoPorcentaje">Impuestos (%)</label>
                <input id="impuestoPorcentaje" name="impuestoPorcentaje" type="number" step="0.01" min="0" max="100" className="input" defaultValue={base?.impuesto_porcentaje ?? 15} />
              </div>
              <div>
                <label className="label" htmlFor="diasValidez">Validez (días)</label>
                <input id="diasValidez" name="diasValidez" type="number" min="1" max="30" required className="input" defaultValue={diasValidezPorDefecto()} />
                <p className="mt-1 text-xs text-fg-subtle">Sin contar hoy; vence al final del último día, hora de Guayaquil.</p>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="condicionesPago">Condiciones de pago</label>
                <input id="condicionesPago" name="condicionesPago" className="input" defaultValue={base?.condiciones_pago} />
              </div>
              <div>
                <label className="label" htmlFor="condicionesEntrega">Condiciones de entrega</label>
                <input id="condicionesEntrega" name="condicionesEntrega" className="input" defaultValue={base?.condiciones_entrega} />
              </div>
              <div className="sm:col-span-2">
                <label className="label" htmlFor="otrasCondiciones">Otras condiciones</label>
                <input id="otrasCondiciones" name="otrasCondiciones" className="input" defaultValue={base?.otras_condiciones} />
              </div>
              <div className="sm:col-span-2">
                <label className="label" htmlFor="motivo">Mensaje para el cliente</label>
                <textarea id="motivo" name="motivo" className="textarea" placeholder={actual ? "Qué cambió y por qué" : "Opcional"} />
              </div>
            </div>
          </FormAccion>
        </Card>
      )}

      {actual && permitido("aceptar", c) && vigente(actual) && (
        <Card className="p-5 sm:p-6">
          <h2 className="text-base font-bold">Registrar una aceptación del cliente</h2>
          <p className="mt-1 text-sm text-fg-muted">Si el cliente la aceptó por teléfono o en persona. No crea el pedido.</p>
          <FormAccion action={registrarAceptacionAction} ocultos={{ ...ocultos, version: actual.numero }} boton={`Registrar aceptación de la versión ${actual.numero}`} exito="Aceptación registrada." className="mt-4 space-y-3" claseBoton="btn btn-outline btn-sm" datos="registrar-aceptacion">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="label" htmlFor="canal">Por</label>
                <select id="canal" name="canal" className="select" defaultValue="telefono">
                  <option value="telefono">Teléfono</option><option value="whatsapp">WhatsApp</option><option value="correo">Correo</option><option value="visita">Visita</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="label" htmlFor="notaAceptacion">Quién aceptó y cómo</label>
                <input id="notaAceptacion" name="nota" required minLength={5} className="input" />
              </div>
            </div>
            {c.cambios_abiertos > 0 && (
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="cerrarCambios" value="1" required /> El cliente sabe que su pedido de cambios se cierra.</label>
            )}
          </FormAccion>
        </Card>
      )}

      {(c.estado === "aceptada" || c.estado === "aceptada_aprobacion") && aceptacion && actual && !vigente(actual) && (
        <Card className="p-5 sm:p-6">
          <h2 className="text-base font-bold">El precio aceptado venció</h2>
          <p className="mt-1 text-sm text-fg-muted">
            No se respeta solo. Si se mantiene, revalídelo hasta una fecha; si cambió, emita una versión
            nueva (arriba) y el cliente tendrá que aceptarla.
          </p>
          <FormAccion action={revalidarAction} ocultos={ocultos} boton="Revalidar el precio" exito="Precio revalidado." className="mt-4 flex flex-wrap items-end gap-3" claseBoton="btn btn-outline btn-sm" datos="revalidar">
            <div>
              <label className="label" htmlFor="hasta">Se mantiene hasta</label>
              <input id="hasta" name="hasta" type="date" required min={sumarDiasAFecha(hoy, 1)} className="input" />
            </div>
            <div className="flex-1">
              <label className="label" htmlFor="notaRevalidar">Nota</label>
              <input id="notaRevalidar" name="nota" className="input" />
            </div>
          </FormAccion>
        </Card>
      )}

      {c.estado === "aceptada" && !c.pedido_id && (
        <Card className="border-emerald-300 p-5 sm:p-6 dark:border-emerald-500/40" data-crear-pedido>
          <h2 className="text-base font-bold">Crear el pedido</h2>
          <ul className="mt-2 space-y-1 text-sm">
            <li>{c.cliente_estado === "active" ? "✓" : "✗"} Cuenta del cliente aprobada</li>
            <li>{aceptacion ? "✓" : "✗"} Versión vigente aceptada</li>
            <li>{precioAceptadoVigente(c) ? "✓" : "✗"} Precio vigente o revalidado</li>
          </ul>
          <p className="mt-2 text-xs text-fg-subtle">El pedido nace pendiente de confirmación; se confirma desde Solicitudes tras revisar la viabilidad.</p>
          <FormAccion action={crearPedidoAction} ocultos={ocultos} boton="Crear el pedido" exito="Pedido creado." className="mt-4" datos="crear-pedido" />
        </Card>
      )}
      {c.pedido_id && (
        <Alert tone="success" title={`Pedido ${c.pedido_code}`}>
          <Link href={`/portal/pedidos/${c.pedido_id}`} className="font-semibold underline">Ir al pedido</Link>
        </Alert>
      )}

      {recuperable && (
        <Card className="p-5 sm:p-6" data-reabrir>
          <h2 className="text-base font-bold">Recuperar esta cotización</h2>
          <p className="mt-1 text-sm text-fg-muted">
            Reabrirla no revive el precio: queda a la espera de una versión nueva con el precio revalidado.
            {c.borrar_desde && ` Se puede hasta el ${formatDateTime(c.borrar_desde)}.`}
          </p>
          <FormAccion action={reabrirAction} ocultos={ocultos} boton="Reabrir" exito="Reabierta: emita la versión nueva." className="mt-4 space-y-3" claseBoton="btn btn-outline btn-sm">
            <label className="label" htmlFor="motivoReabrir">Por qué se recupera</label>
            <input id="motivoReabrir" name="motivo" required minLength={5} className="input" />
          </FormAccion>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5 sm:p-6">
          <h2 className="text-base font-bold">Retenciones</h2>
          <p className="mt-1 text-xs text-fg-muted">Impiden el borrado mientras duren. No alargan el precio.</p>
          <ul className="mt-3 space-y-2" data-retenciones>
            {retenciones.map((r) => (
              <li key={r.id} className="rounded-lg border border-border-base p-3 text-sm" data-retencion={r.estado}>
                <p className="font-medium">{r.motivo}</p>
                <p className="text-xs text-fg-subtle">
                  {r.responsable_nombre} · desde {formatDate(r.inicio)} · revisar el {formatDate(r.revisar_el)} · {r.estado}
                  {r.resolucion && ` · ${r.resolucion}`}
                </p>
                {r.estado === "activa" && (
                  <FormAccion action={liberarRetencionAction} ocultos={{ ...ocultos, retencionId: r.id }} boton="Liberar" className="mt-2 flex items-end gap-2" claseBoton="btn btn-ghost btn-sm">
                    <input name="resolucion" required minLength={5} className="input" placeholder="Cómo se resolvió" aria-label="Cómo se resolvió" />
                  </FormAccion>
                )}
              </li>
            ))}
          </ul>
          {c.estado !== "convertida" && (
            <FormAccion action={retenerAction} ocultos={ocultos} boton="Retener" exito="Retenida." className="mt-4 space-y-3" claseBoton="btn btn-outline btn-sm" datos="retener">
              <div>
                <label className="label" htmlFor="motivoRetencion">Motivo</label>
                <input id="motivoRetencion" name="motivo" required minLength={5} className="input" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="responsableId">Responsable</label>
                  <select id="responsableId" name="responsableId" className="select">
                    {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="revisarEl">Revisar el</label>
                  <input id="revisarEl" name="revisarEl" type="date" required min={hoy} className="input" />
                </div>
              </div>
            </FormAccion>
          )}
        </Card>

        <Card className="p-5 sm:p-6">
          <h2 className="text-base font-bold">Nota o llamada</h2>
          <p className="mt-1 text-xs text-fg-muted">Internas: el cliente no las ve. No cuentan como respuesta.</p>
          <FormAccion action={anotarAction} ocultos={{ ...ocultos, tipo: "llamada" }} boton="Registrar llamada" exito="Anotada." className="mt-3 space-y-2" claseBoton="btn btn-outline btn-sm">
            <textarea name="cuerpo" required className="textarea" aria-label="Qué se habló" placeholder="Qué se habló" />
          </FormAccion>
          {permitido("cerrar", c) && (
            <div className="mt-6 border-t border-border-base pt-4">
              <h3 className="text-sm font-bold">Cerrar sin venta</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <FormAccion action={cerrarCotizacionAction} ocultos={{ ...ocultos, como: "cerrada" }} boton="Cerrar sin venta" className="space-y-2" claseBoton="btn btn-ghost btn-sm" datos="cerrar">
                  <input name="motivo" required minLength={5} className="input" aria-label="Motivo del cierre" placeholder="Motivo" />
                </FormAccion>
                <FormAccion action={cerrarCotizacionAction} ocultos={{ ...ocultos, como: "rechazada" }} boton="Rechazar la solicitud" className="space-y-2" claseBoton="btn btn-ghost btn-sm text-red-600 dark:text-red-400">
                  <input name="motivo" required minLength={5} className="input" aria-label="Motivo del rechazo" placeholder="Motivo" />
                </FormAccion>
              </div>
            </div>
          )}
        </Card>
      </div>

      <Card className="p-5 sm:p-6">
        <h2 className="mb-4 text-base font-bold">Conversación e historial</h2>
        <Conversacion mensajes={mensajesDe(c.id)} internos />
        {versiones.length > 1 && (
          <details className="mt-6">
            <summary className="cursor-pointer text-sm font-medium">Todas las versiones ({versiones.length})</summary>
            <div className="mt-4 space-y-6">
              {versiones.map((v) => (
                <div key={v.id} className="rounded-lg border border-border-base p-4">
                  <DetalleVersion v={v} />
                  <p className="mt-2 text-xs text-fg-subtle">Emitida por {v.emisor_nombre ?? "—"}{v.reemplazada_el ? ` · reemplazada el ${formatDateTime(v.reemplazada_el)}` : " · vigente"}</p>
                </div>
              ))}
            </div>
          </details>
        )}
      </Card>
    </div>
  );
}
