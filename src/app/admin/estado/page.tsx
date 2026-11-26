import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { guardarEsperaAction } from "@/app/actions/admin";
import { vistaEstado } from "@/lib/estado/vista";
import { TOPE_AVISOS_HORA } from "@/lib/estado/reglas";
import { PanelEstado } from "@/components/estado/panel-estado";
import { EnviarPrueba, FilaDestinatario, NuevoDestinatario } from "@/components/estado/destinatarios";
import { ProbarWhatsapp } from "@/components/estado/probar-whatsapp";
import { Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Estado del sistema" };
export const dynamic = "force-dynamic";

/**
 * El estado de la plataforma y de lo que usa: base de datos, servidor, copias,
 * avisos e integraciones; los incidentes, y a quién se avisa cuando algo cae.
 */
export default async function EstadoPage() {
  await requireRole("admin");
  const vista = await vistaEstado();
  const { canales } = vista;

  return (
    <div className="mx-auto max-w-6xl space-y-10">
      <PageHeader
        title="Estado del sistema"
        description="Cómo están la plataforma, los avisos y las integraciones, sus incidentes y a quién se avisa cuando algo falla."
      />

      <PanelEstado inicial={vista} />

      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-bold">Avisos de caídas y recuperaciones</h2>
          <p className="mt-1 text-sm text-fg-muted">
            Cuando un servicio deja de funcionar, y cuando vuelve, se avisa a estas personas por correo y por WhatsApp,
            además de en la campana de cada administrador. Un mismo incidente se avisa una vez; si un servicio cae otra vez
            dentro de la espera, no se repite; y nadie recibe más de {TOPE_AVISOS_HORA} avisos por hora.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Card className="p-5" data-canal-alertas="correo">
            <h3 className="font-bold">Correo</h3>
            <p className="mt-1 text-sm text-fg-muted">
              {canales.correo ? "Configurado: sale por el proveedor de correo de los avisos." : `Sin configurar: falta ${canales.faltaCorreo} en el servidor.`}
            </p>
          </Card>
          <Card className="p-5" data-canal-alertas="whatsapp">
            <h3 className="font-bold">WhatsApp Business</h3>
            <p className="mt-1 text-sm text-fg-muted">
              {canales.whatsapp
                ? `Configurado con ${canales.proveedorWhatsapp === "meta" ? "Meta" : "Twilio"} y la plantilla de alertas.`
                : `Sin configurar: falta ${canales.faltaWhatsapp}. WhatsApp exige una plantilla aprobada para escribir primero.`}
              {" "}Si WhatsApp falla, el aviso sale por correo a quien tenga uno.
            </p>
            {canales.metaListo && <ProbarWhatsapp />}
          </Card>
        </div>

        <Card className="p-5">
          <h3 className="font-bold">Destinatarios</h3>
          {vista.destinatarios.length === 0 ? (
            <p className="mt-2 text-sm text-fg-subtle" data-sin-destinatarios>
              Nadie todavía: los incidentes solo se ven aquí y en la campana.
            </p>
          ) : (
            <ul className="mt-2">
              {vista.destinatarios.map((d) => <FilaDestinatario key={d.id} d={d} />)}
            </ul>
          )}
          <div className="mt-5 border-t border-border-base pt-5">
            <h4 className="mb-3 text-sm font-semibold">Añadir</h4>
            <NuevoDestinatario />
          </div>
        </Card>

        <div className="grid gap-4 md:grid-cols-2">
          <Card className="p-5">
            <h3 className="font-bold">Espera entre avisos</h3>
            <p className="mt-1 text-sm text-fg-muted">
              Minutos sin volver a avisar de un servicio que cae, se recupera y vuelve a caer. Pasar de degradado a caído sí avisa.
            </p>
            <form action={guardarEsperaAction} className="mt-3 flex flex-wrap items-end gap-2" key={vista.esperaMinutos}>
              <label className="sr-only" htmlFor="espera">Minutos</label>
              <input id="espera" name="espera" type="number" min={5} max={1440} defaultValue={vista.esperaMinutos} className="input !w-28" />
              <button type="submit" className="btn btn-outline btn-sm">Guardar</button>
            </form>
          </Card>
          <Card className="p-5">
            <h3 className="font-bold">Probar los avisos</h3>
            <p className="mt-1 mb-3 text-sm text-fg-muted">Manda un aviso de prueba a cada destinatario activo, por cada canal configurado.</p>
            <EnviarPrueba hayCanal={canales.correo || canales.whatsapp} />
          </Card>
        </div>
      </section>
    </div>
  );
}
