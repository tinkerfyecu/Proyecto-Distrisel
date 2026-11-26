import type { Metadata } from "next";
import Link from "next/link";
import { getSettings } from "@/lib/db";
import { hasApiKey } from "@/lib/ai";
import { geminiDemoActivo } from "@/lib/asistente/gemini";
import { estadoIntegraciones } from "@/lib/integraciones";
import { configuracionMensajeria, configuracionWhatsappCasos } from "@/lib/avisos/mensajeria";
import { SectionHeading } from "@/components/ui";
import {
  CONSERVACION, diasConservacionWhatsapp,
  DERECHOS,
  DIAS_RESPUESTA,
  VERSION_POLITICA,
  type TipoDerecho,
} from "@/lib/privacidad";
import { formatDate } from "@/lib/format";
import { NoMedirme } from "./no-medirme";

export const metadata: Metadata = {
  title: "Políticas de protección de datos personales",
  description:
    "Cómo Distrisel S.A. trata los datos personales de sus clientes y visitantes conforme a la Ley Orgánica de Protección de Datos Personales del Ecuador.",
  alternates: { canonical: "/politica-de-datos" },
};

/** Se lee de la base en cada petición: los datos de contacto se editan en Ajustes. */
export const dynamic = "force-dynamic";

/**
 * La política, ordenada por lo que el artículo 12 de la LOPDP dice que hay que
 * informar —el número entre corchetes de cada sección es el del numeral—. Los
 * plazos y la versión salen de `src/lib/privacidad.ts`, que es lo mismo que usa
 * el código que borra y registra: la página no puede decir una cosa y la
 * plataforma hacer otra.
 */
export default function PoliticaDatosPage() {
  const s = getSettings();
  const conIA = hasApiKey();
  // Un sistema externo de clientes o facturación es un encargado del
  // tratamiento: se nombra en cuanto está conectado, no antes.
  const encargados = [...new Set(estadoIntegraciones().filter((e) => e.activa).map((e) => e.nombre))];
  // Lo mismo con quien entrega los códigos por SMS o WhatsApp: se nombra cuando
  // está configurado, y es una transferencia fuera del país.
  const mensajeria = configuracionMensajeria();
  const proveedoresCodigos = [
    ...new Set([
      ...(mensajeria.sms ? ["Twilio Inc."] : []),
      ...(mensajeria.whatsapp ? [mensajeria.whatsapp.proveedor === "meta" ? "Meta Platforms, Inc. (WhatsApp)" : "Twilio Inc."] : []),
    ]),
  ];
  const alojamiento = s.alojamiento_datos?.trim() || "un proveedor de servidores en la nube";
  // Atender por WhatsApp desde la plataforma pasa los mensajes por el proveedor;
  // los borradores con IA de la mesa de ayuda, por Anthropic. Se dicen solo
  // mientras están conectados o activados.
  const whatsappCasos = configuracionWhatsappCasos();
  const proveedorWhatsapp = whatsappCasos
    ? whatsappCasos.proveedor === "meta"
      ? "Meta Platforms, Inc. (WhatsApp)"
      : "Twilio Inc."
    : null;
  const borradoresIA = conIA && s.mesa_ia === "1";

  const secciones: { titulo: string; cuerpo: React.ReactNode }[] = [
    {
      titulo: "Quién trata sus datos",
      cuerpo: (
        <>
          <p>
            El responsable del tratamiento es <strong>{s.company_legal}</strong>, con domicilio en{" "}
            {s.address}, {s.city}; teléfono {s.phone_pbx}; correo{" "}
            <a href={`mailto:${s.email}`} className="underline">{s.email}</a>.
          </p>
          <p>
            {s.delegado_datos?.trim()
              ? `Delegado de protección de datos: ${s.delegado_datos}.`
              : "Distrisel no ha designado un delegado de protección de datos; cualquier consulta sobre sus datos la atiende la empresa en los datos de contacto de arriba."}
          </p>
        </>
      ),
    },
    {
      titulo: "Qué datos tratamos y de dónde vienen",
      cuerpo: (
        <p>
          Los que usted nos da al crear una cuenta, pedir una cotización, abrir un ticket,
          escribirnos por el formulario o conversar con el asistente virtual: nombre, correo,
          teléfono, empresa, RUC, cargo, direcciones de consumo, información técnica de su
          operación y el contenido de sus mensajes. No obtenemos datos suyos de otras fuentes. No
          tratamos datos sensibles ni de salud. El sitio no está dirigido a menores de edad.
        </p>
      ),
    },
    {
      titulo: "Para qué los usamos y con qué base legal",
      cuerpo: (
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Atenderle como cliente</strong> —su cuenta, sus solicitudes de combustible, la
            coordinación de despachos y su soporte—: por la ejecución del contrato y de las medidas
            precontractuales que usted pide (art. 7, núm. 5), y por su consentimiento al crear la
            cuenta (núm. 1).
          </li>
          <li>
            <strong>Cumplir obligaciones legales</strong>: facturación electrónica ante el SRI y lo
            que exigen los organismos de control del sector hidrocarburífero para asignar y
            mantener su código de consumo (núm. 2).
          </li>
          <li>
            <strong>Responder a su mensaje</strong> del formulario de contacto o del asistente: por
            su consentimiento o su petición (núm. 1 y 5).
          </li>
          <li>
            <strong>Enviarle comunicaciones comerciales y avisos de precios</strong>: solo si lo
            acepta, en una casilla aparte que puede desmarcar cuando quiera (núm. 1).
          </li>
          <li>
            <strong>Medir qué páginas se visitan</strong>, de forma agregada, para mejorar el sitio:
            por interés legítimo (núm. 8 y art. 9). No guardamos su dirección IP ni nada que le
            identifique, y puede oponerse abajo.
          </li>
          <li>
            <strong>Proteger las cuentas</strong>: registramos los intentos de acceso fallidos y las
            acciones sensibles en una bitácora, por interés legítimo y por la obligación de
            seguridad (art. 37).
          </li>
        </ul>
      ),
    },
    {
      titulo: "Qué hacemos con ellos",
      cuerpo: (
        <p>
          Los recogemos, registramos, organizamos, conservamos, consultamos, usamos para las
          finalidades de arriba, comunicamos a quienes se indica abajo, y los suprimimos o
          anonimizamos cuando ya no hacen falta. Están en una base de datos de la plataforma de
          Distrisel. No los vendemos ni los cedemos con fines comerciales.
        </p>
      ),
    },
    {
      titulo: "Cuánto tiempo los conservamos",
      cuerpo: (
        <ul className="list-disc space-y-1 pl-5">
          <li>Su cuenta y sus preferencias: mientras la cuenta exista.</li>
          <li>
            Sus solicitudes de combustible y su facturación: los plazos que exige la normativa
            tributaria y del sector, aunque cierre la cuenta. Si pide la eliminación, se conservan
            sin su nombre ni sus datos de contacto.
          </li>
          <li>Los tickets de soporte: mientras pueda haber un reclamo sobre lo atendido.</li>
          <li>
            Las conversaciones con el asistente que no acabaron en un ticket:{" "}
            {CONSERVACION.conversacionesMeses} meses.
          </li>
          <li>
            Los mensajes del formulario de contacto, que atendemos como tickets de soporte, una vez
            resueltos: {CONSERVACION.contactoMeses} meses.
          </li>
          <li>
            Las cotizaciones que no terminan en venta: {CONSERVACION.cotizacionSinVentaDias} días
            naturales después de vencer, salvo que tengamos pendiente responderle o una retención
            documentada. Las que terminan en pedido se conservan con él.
          </li>
          <li>
            Las conversaciones por WhatsApp de quien no tiene cuenta, una vez resueltas:{" "}
            {diasConservacionWhatsapp()} días. Si nos pidió no recibir WhatsApp, guardamos solo su número y
            la fecha, para no volver a escribirle.
          </li>
          <li>Las páginas vistas del sitio: {CONSERVACION.visitasMeses} meses.</li>
        </ul>
      ),
    },
    {
      titulo: "A quién se los comunicamos",
      cuerpo: (
        <>
          <p>
            <strong>En el Ecuador</strong>: a EP PETROECUADOR y a los organismos de control del
            sector, lo necesario para su código de consumo; y al Servicio de Rentas Internas, lo
            necesario para los comprobantes electrónicos. Lo hacemos por obligación legal.
            {encargados.length > 0 &&
              ` Para la gestión de clientes y la facturación electrónica usamos ${encargados.join(" y ")}, que trata sus datos por cuenta de Distrisel y solo para eso.`}
            {proveedoresCodigos.length > 0 &&
              ` Para enviarle por SMS o WhatsApp el código que abre un enlace privado usamos ${proveedoresCodigos.join(" y ")}: les pasamos solo su número de móvil y el mensaje con el código.`}
          </p>
          <p>
            <strong>Fuera del Ecuador</strong>: la plataforma funciona en {alojamiento}, que guarda
            los datos por cuenta de Distrisel y no puede usarlos para nada más; es necesario para
            prestarle el servicio que pide (art. 60, núm. 4).
            {proveedoresCodigos.length > 0 &&
              ` Los códigos por SMS o WhatsApp los entrega ${proveedoresCodigos.join(" y ")}, en Estados Unidos: es necesario para darle el acceso que pide a su cotización o a un seguimiento, y solo reciben su número y el código (art. 60, núm. 4).`}
            {proveedorWhatsapp &&
              ` Si nos escribe por WhatsApp, su número, su nombre de perfil y sus mensajes nos llegan a través de ${proveedorWhatsapp}, en Estados Unidos, y los atendemos como un ticket de soporte; nuestras respuestas viajan por el mismo camino. Es necesario para atenderle por el canal que usted eligió (art. 60, núm. 4).`}
            {borradoresIA &&
              " Para ayudar al equipo de soporte a redactar, una persona de Distrisel puede pedir a la inteligencia artificial de Anthropic PBC, en Estados Unidos, un borrador de respuesta a su ticket. Se le envía el texto del caso sin su nombre, su empresa, su correo, sus teléfonos ni sus números de identificación, y lo que devuelve lo revisa esa persona antes de responderle. Si usted escribió esos datos de otra forma dentro del mensaje, pueden ir en el texto."}
            {geminiDemoActivo() &&
              " En la demostración académica local, los visitantes pueden optar por enviar su consulta a Google Gemini. El nivel gratuito puede utilizar el contenido para mejorar sus productos. No se deben introducir datos personales, comerciales ni confidenciales. Si no se acepta, se emplean respuestas locales."}
            {conIA &&
              " El asistente virtual puede usar inteligencia artificial de Anthropic PBC, en Estados Unidos, país que no tiene declaración de nivel adecuado de protección: solo le enviamos la conversación si usted lo acepta expresamente en el propio asistente, cada vez, después de explicárselo (art. 60, núm. 2). Si no lo acepta, el asistente le responde con nuestras preguntas frecuentes sin enviar nada fuera."}
          </p>
        </>
      ),
    },
    {
      titulo: "Si no nos da sus datos, o nos los da mal",
      cuerpo: (
        <p>
          Los datos del registro son necesarios para habilitarle como cliente: sin ellos no podemos
          atender solicitudes de combustible ni cumplir lo que piden los organismos de control. Si
          son inexactos, puede que un despacho o un comprobante salga mal, o que no podamos
          verificar su documentación; puede corregirlos en cualquier momento.
        </p>
      ),
    },
    {
      titulo: "Su consentimiento, y cómo retirarlo",
      cuerpo: (
        <p>
          Cada consentimiento se pide por separado, con una casilla que nadie marca por usted, y
          queda registrado con la fecha y la versión de esta política. Puede retirarlo cuando
          quiera, sin dar razones y gratis: las comunicaciones comerciales, en Preferencias; el uso
          de IA del asistente, en el propio asistente; lo demás, escribiéndonos. Lo hecho antes de
          retirarlo sigue siendo válido (art. 8).
        </p>
      ),
    },
    {
      titulo: "Sus derechos, y cómo ejercerlos",
      cuerpo: (
        <>
          <ul className="list-disc space-y-1 pl-5">
            {(Object.entries(DERECHOS) as [TipoDerecho, (typeof DERECHOS)[TipoDerecho]][]).map(([k, d]) => (
              <li key={k}>
                <strong>{d.nombre}</strong> (art. {d.articulo}). {d.texto}
              </li>
            ))}
          </ul>
          <p>
            Si tiene cuenta, entre en <Link href="/cuenta/datos" className="underline">Mis datos</Link>:
            puede descargar todos sus datos al momento y pedir lo demás desde allí. Si no la tiene,
            escriba a <a href={`mailto:${s.email}`} className="underline">{s.email}</a>. Es
            gratuito y le respondemos en un plazo máximo de {DIAS_RESPUESTA} días. Podemos pedirle
            que acredite su identidad, para no entregar sus datos a otra persona.
          </p>
        </>
      ),
    },
    {
      titulo: "Dónde reclamar",
      cuerpo: (
        <p>
          Primero ante Distrisel, en los datos de contacto de arriba. Si no le respondemos o no
          está conforme, ante la Superintendencia de Protección de Datos Personales, que es la
          autoridad de control en el Ecuador.
        </p>
      ),
    },
    {
      titulo: "Decisiones automatizadas",
      cuerpo: (
        <p>
          No tomamos ninguna decisión sobre usted de forma automatizada ni elaboramos perfiles. El
          asistente virtual solo responde preguntas y deriva su caso a una persona; la habilitación
          como cliente, las cotizaciones y los despachos los decide siempre el equipo de Distrisel.
        </p>
      ),
    },
    {
      titulo: "Seguridad",
      cuerpo: (
        <p>
          Las contraseñas se guardan cifradas con un algoritmo de un solo sentido; el personal
          entra con verificación en dos pasos; las sesiones caducan por inactividad; el acceso está
          separado por perfil, de modo que un cliente solo ve lo suyo y lo de su empresa; la
          conexión va cifrada; y las acciones sensibles quedan en una bitácora. Si ocurriera una
          vulneración de seguridad que le afecte, se lo notificaremos en los plazos de la ley
          (arts. 43 y 46).
        </p>
      ),
    },
  ];

  return (
    <>
      <header className="border-b border-border-base bg-bg-elevated">
        <div className="container-page py-16 sm:py-20">
          <SectionHeading
            eyebrow="Legal"
            title="Políticas de protección de datos personales"
            description="Cómo tratamos la información personal que nos confía, conforme a la Ley Orgánica de Protección de Datos Personales del Ecuador."
          />
        </div>
      </header>

      <div className="container-page py-16 sm:py-20">
        <article className="mx-auto max-w-3xl space-y-10" data-politica>
          {secciones.map((sec, i) => (
            <section key={sec.titulo}>
              <h2 className="text-xl font-bold sm:text-2xl">
                <span className="mr-2 text-fg-subtle">{i + 1}.</span>
                {sec.titulo}
              </h2>
              <div className="mt-3 space-y-3 text-pretty leading-relaxed text-fg-muted">{sec.cuerpo}</div>
            </section>
          ))}

          <section className="card p-6" id="medicion">
            <h2 className="text-lg font-bold">No medir mis visitas</h2>
            <p className="mt-2 text-sm leading-relaxed text-fg-muted">
              Si se opone a que contemos sus visitas (art. 16), actívelo aquí y este navegador
              dejará de enviarlas. También lo respetamos si su navegador envía la señal Do Not
              Track o Global Privacy Control.
            </p>
            <div className="mt-4">
              <NoMedirme />
            </div>
          </section>

          <p className="text-sm text-fg-subtle" data-version-politica>
            Versión vigente desde el {formatDate(`${VERSION_POLITICA} 12:00:00`)}. Si cambia, la publicaremos aquí
            con su nueva fecha, y le pediremos de nuevo su consentimiento cuando el cambio lo
            requiera.
          </p>
        </article>
      </div>
    </>
  );
}
