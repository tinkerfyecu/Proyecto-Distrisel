import "server-only";
import { db, getSetting } from "../db";
import { destinatarios, filaServicio, incidentesRecientes, type Destinatario, type Incidente } from "./cola-alertas";
import { configuracionAlertas } from "./envio-alertas";
import { configuracionWhatsapp } from "../whatsapp/config";
import { NOMBRE_ESTADO, type Estado } from "./reglas";
import { esperaMinutos, estadoGeneral, evaluarSistema, vigilarSiToca, type ServicioVista } from "./vigilancia";

/**
 * Lo que enseña «Estado del sistema»: lo comparten la página y su ruta de
 * refresco, para que lo primero que se pinta y lo que llega después sean lo
 * mismo. Ningún secreto: de cada canal, solo si está configurado y qué falta.
 */

export interface EnvioVista {
  id: number;
  destinatario: string;
  canal: "correo" | "whatsapp";
  aviso: string;
  servicio: string;
  estado: "pendiente" | "enviando" | "enviado" | "error";
  intentos: number;
  error: string | null;
  creado: string;
  enviado: string | null;
}

export interface VistaEstado {
  general: Estado;
  nombreGeneral: string;
  servicios: ServicioVista[];
  incidentes: Incidente[];
  destinatarios: Destinatario[];
  envios: EnvioVista[];
  canales: {
    correo: boolean;
    whatsapp: boolean;
    faltaCorreo: string | null;
    faltaWhatsapp: string | null;
    proveedorWhatsapp: string | null;
    /** WhatsApp activado con Meta: se puede probar la conexión. */
    metaListo: boolean;
  };
  esperaMinutos: number;
  ultimaPasada: string | null;
  generado: string;
}

export async function vistaEstado(): Promise<VistaEstado> {
  // La pantalla misma lanza la pasada (una por minuto como mucho), para que en
  // local, sin el contenedor que pregunta por la salud, también se mueva.
  await vigilarSiToca().catch(() => {});
  const servicios = evaluarSistema().map((s) => {
    // «Desde» es de lo guardado: vale si lo guardado dice lo mismo que lo medido.
    const f = filaServicio(db, s.clave);
    return { ...s, desde: f && f.estado === s.estado ? f.desde : s.desde };
  });
  const general = estadoGeneral(servicios);
  const config = configuracionAlertas();
  return {
    general,
    nombreGeneral: NOMBRE_ESTADO[general],
    servicios,
    incidentes: incidentesRecientes(db, 30),
    destinatarios: destinatarios(db),
    envios: db
      .prepare(
        `SELECT e.id, d.nombre AS destinatario, e.canal, e.aviso, e.servicio, e.estado, e.intentos, e.error, e.creado, e.enviado
           FROM alertas_envios e JOIN alertas_destinatarios d ON d.id = e.destinatario_id
          ORDER BY e.id DESC LIMIT 20`,
      )
      .all() as EnvioVista[],
    canales: {
      correo: Boolean(config.correo),
      whatsapp: Boolean(config.whatsapp),
      faltaCorreo: config.faltaCorreo,
      faltaWhatsapp: config.faltaWhatsapp,
      proveedorWhatsapp: config.whatsapp?.proveedor ?? null,
      metaListo: Boolean(configuracionWhatsapp().meta),
    },
    esperaMinutos: esperaMinutos(),
    ultimaPasada: getSetting("estado_ultima_pasada", "") || null,
    generado: new Date().toISOString().slice(0, 19).replace("T", " "),
  };
}

/** Para la cifra del menú: cuántos servicios están ahora mal, según lo guardado. Barato. */
export function serviciosConProblemas(): number {
  try {
    return (
      db.prepare("SELECT COUNT(*) AS n FROM servicios_estado WHERE estado IN ('degradado','no_disponible') AND servicio NOT IN ('servidor','plataforma')")
        .get() as { n: number }
    ).n;
  } catch {
    return 0;
  }
}
