import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { contarEventos, listarClientesExternos, listarEventos, MAX_INTENTOS, resumenCorreos } from "@/lib/data";
import { correoConfigurado } from "@/lib/avisos/correo";
import { configuracionMensajeria } from "@/lib/avisos/mensajeria";
import { estadoIntegraciones, proveedorClientes } from "@/lib/integraciones";
import { enviarPendientesAction, traerClientesAction } from "@/app/actions/admin";
import { formatDateTime } from "@/lib/format";
import { Badge, Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Integraciones" };
export const dynamic = "force-dynamic";

const TIPO = { "cliente.enviar": "Cliente", "venta.facturar": "Factura" } as const;
const ESTADO = {
  pendiente: { texto: "Pendiente", clase: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300" },
  enviado: { texto: "Enviado", clase: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300" },
  error: { texto: "Error", clase: "border-red-300 bg-red-50 text-red-800 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300" },
};

/**
 * Lo que la plataforma manda a los sistemas externos —clientes y facturas— y
 * lo que recibe de ellos. Se activa con variables de entorno; mientras no,
 * todo queda en la bandeja esperando.
 */
export default async function IntegracionesPage() {
  await requireRole("admin");
  const estados = estadoIntegraciones();
  const cuentas = contarEventos();
  const eventos = listarEventos();
  const externos = listarClientesExternos();
  const puedeTraer = Boolean(proveedorClientes()?.traerClientes);
  const algunaActiva = estados.some((e) => e.activa);

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        title="Integraciones"
        description="Envío de clientes y facturas a sistemas externos, como Listo Soft, y clientes recibidos de ellos."
      />

      <div className="grid gap-4 md:grid-cols-2">
        {estados.map((e) => (
          <Card key={e.que} className="p-5">
            <div data-integracion={e.que}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-bold">{e.que}</h2>
                <Badge className={e.activa ? ESTADO.enviado.clase : "border-border-base bg-surface-muted text-fg-muted"}>
                  {e.activa ? `Conectada: ${e.nombre}` : e.elegido === "ninguna" ? "Sin conectar" : "Falta configuración"}
                </Badge>
              </div>
              <p className="mt-2 text-sm text-fg-muted">
                {e.activa
                  ? "Lo nuevo se envía al momento; lo que falle se reintenta."
                  : e.elegido === "ninguna"
                    ? `Para conectarla, defina ${e.variable}=listosoft y sus credenciales en el servidor. Mientras tanto, lo que haya que enviar se guarda aquí.`
                    : `Elegido ${e.nombre}, pero falta ${e.falta}.`}
              </p>
            </div>
          </Card>
        ))}
      </div>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold">Bandeja de salida</h2>
          <p className="text-sm text-fg-muted" data-bandeja>
            {cuentas.pendiente} pendientes · {cuentas.error} con error · {cuentas.enviado} enviados
          </p>
        </div>
        {algunaActiva && (
          <form action={enviarPendientesAction} className="mb-3">
            <button type="submit" className="btn btn-outline btn-sm">
              Enviar lo pendiente ahora
            </button>
            <span className="ml-3 text-xs text-fg-subtle">
              Incluye los que se dejaron de reintentar tras {MAX_INTENTOS} fallos.
            </span>
          </form>
        )}
        {eventos.length === 0 ? (
          <p className="text-sm text-fg-subtle">Nada todavía. Se anotan clientes al activarse o cambiar sus datos, y facturas al despachar una solicitud con precio.</p>
        ) : (
          <div className="table-wrap">
            <table className="table" style={{ minWidth: "52rem" }}>
              <thead>
                <tr>
                  <th>Qué</th>
                  <th>Referencia</th>
                  <th>Estado</th>
                  <th>Intentos</th>
                  <th>En el sistema externo / error</th>
                  <th>Actualizado</th>
                </tr>
              </thead>
              <tbody>
                {eventos.map((ev) => (
                  <tr key={ev.id} data-evento={`${ev.tipo}:${ev.referencia}`}>
                    <td className="text-sm">{TIPO[ev.tipo]}</td>
                    <td className="font-mono text-xs">{ev.tipo === "venta.facturar" ? ev.referencia : `cuenta #${ev.referencia}`}</td>
                    <td><Badge className={ESTADO[ev.estado].clase}>{ESTADO[ev.estado].texto}</Badge></td>
                    <td className="text-sm tabular-nums">{ev.intentos}</td>
                    <td className="max-w-xs truncate text-xs text-fg-muted" title={ev.ultimo_error ?? ev.id_externo ?? ""}>
                      {ev.ultimo_error ?? ev.id_externo ?? "—"}
                    </td>
                    <td className="text-xs text-fg-muted">{formatDateTime(ev.actualizado)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold">Clientes recibidos</h2>
          {puedeTraer && (
            <form action={traerClientesAction}>
              <button type="submit" className="btn btn-outline btn-sm">
                Traer la lista ahora
              </button>
            </form>
          )}
        </div>
        <p className="mb-3 text-sm text-fg-muted">
          Llegan por el aviso firmado del sistema externo o con «Traer la lista». No cambian ninguna
          cuenta: si su RUC coincide con una empresa de la plataforma, se indica; vincular sigue
          haciéndose en Empresas.
        </p>
        {externos.length === 0 ? (
          <p className="text-sm text-fg-subtle">No ha llegado ninguno.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Razón social</th>
                  <th>Identificación</th>
                  <th>Contacto</th>
                  <th>Empresa en la plataforma</th>
                  <th>Recibido</th>
                </tr>
              </thead>
              <tbody>
                {externos.map((c) => (
                  <tr key={c.id} data-cliente-externo={c.identificacion}>
                    <td className="text-sm font-medium">{c.razon_social}</td>
                    <td className="font-mono text-xs">{c.identificacion}</td>
                    <td className="text-xs text-fg-muted">{[c.correo, c.telefono].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="text-sm">{c.empresa ?? <span className="text-fg-subtle">Ninguna con ese RUC</span>}</td>
                    <td className="text-xs text-fg-muted">{formatDateTime(c.recibido)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-10" data-correos>
        <h2 className="text-lg font-bold">Correos de aviso</h2>
        <p className="mt-1 text-sm text-fg-muted">
          Los avisos de cotizaciones y pedidos —sin precios— van a la campana de cada cuenta y, si hay
          proveedor de correo, también por correo. Sin proveedor esperan aquí; la plataforma funciona igual.
        </p>
        <CorreosResumen />
      </section>
    </div>
  );
}

function CorreosResumen() {
  const r = resumenCorreos("correo");
  const m = configuracionMensajeria();
  const canales: { canal: "sms" | "whatsapp"; nombre: string; proveedor: string | null; falta: string }[] = [
    { canal: "sms", nombre: "SMS", proveedor: m.sms ? "Twilio" : null, falta: "TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN y TWILIO_SMS_FROM o TWILIO_MESSAGING_SERVICE_SID" },
    {
      canal: "whatsapp",
      nombre: "WhatsApp",
      proveedor: m.whatsapp ? (m.whatsapp.proveedor === "meta" ? "WhatsApp Cloud de Meta" : "Twilio") : null,
      falta: "WHATSAPP_PROVEEDOR (twilio o meta) y sus credenciales",
    },
  ];
  return (
    <Card className="mt-4 space-y-4 p-5">
      <div>
        <p className="text-sm" data-correo-proveedor={correoConfigurado() ? "si" : "no"}>
          Correo: <strong>{correoConfigurado() ? "configurado" : "sin configurar (CORREO_API_URL, CORREO_API_CLAVE, CORREO_REMITENTE)"}</strong>
        </p>
        <p className="mt-1 text-sm text-fg-muted" data-correos-resumen>
          {r.pendientes} pendientes · {r.enviados} enviados · {r.errores} con error
        </p>
      </div>
      {canales.map((c) => {
        const n = resumenCorreos(c.canal);
        return (
          <div key={c.canal} data-canal-codigos={c.canal} data-configurado={c.proveedor ? "si" : "no"}>
            <p className="text-sm">
              Códigos por {c.nombre}: <strong>{c.proveedor ? `configurado (${c.proveedor})` : `sin configurar (${c.falta})`}</strong>
            </p>
            <p className="mt-1 text-sm text-fg-muted">
              {n.enviados} enviados · {n.errores} sin enviar (fallidos o vencidos antes de salir)
            </p>
          </div>
        );
      })}
      <p className="text-xs text-fg-subtle">
        Sin SMS ni WhatsApp, los enlaces privados llevan el código manual que da el ejecutivo por teléfono.
      </p>
    </Card>
  );
}
