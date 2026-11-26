import "server-only";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { db, DB_PATH, getSetting, setSetting } from "../db";
import { correoConfigurado, enviarCorreosPendientes } from "../avisos/correo";
import { configuracionMensajeria, configuracionWhatsappCasos } from "../avisos/mensajeria";
import { estadoIntegraciones, proveedorClientes, proveedorFacturacion } from "../integraciones";
import { procesarPendientes } from "../integraciones/procesar";
import { notificar } from "../datos/avisos";
import { SITE_URL } from "../site-url";
import { desactualizado, estadoPorLlamadas, GRAVEDAD, type Estado } from "./reglas";
import { aplicarEstado, enviarAvisosPendientes, filaServicio, msDe, podarHistorial } from "./cola-alertas";
import { configuracionAlertas } from "./envio-alertas";
import { configuracionWhatsapp } from "../whatsapp/config";
import { procesarWhatsappPendientes } from "../whatsapp/entrega";
import { resumenWhatsapp } from "../datos/whatsapp";

/**
 * El estado del sistema: qué tal está cada servicio ahora mismo, y la pasada que
 * lo guarda, abre y cierra incidentes, avisa y reintenta lo pendiente.
 *
 * No llama a ningún servicio externo para comprobarlo —eso costaría dinero y
 * cuota—: mira cómo fueron sus últimas llamadas de verdad (`anotarLlamada()`),
 * sus colas y su configuración. La base, el disco, la memoria y las copias sí se
 * miden aquí, que es gratis.
 */

export interface DatoVista {
  etiqueta: string;
  valor: string;
}

export interface ServicioVista {
  clave: string;
  nombre: string;
  grupo: "Plataforma" | "Avisos" | "Integraciones";
  estado: Estado;
  motivo: string;
  avisable: boolean;
  desde: string | null;
  ultimoExito: string | null;
  ultimoFallo: string | null;
  ultimoError: string | null;
  datos: DatoVista[];
  /** Para lo que se guarda de un sistema externo: cuándo se sincronizó bien por última vez. */
  sincronizacion?: { ultima: string | null; desactualizado: boolean };
}

const MB = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`;
const GB = (b: number) => `${(b / 1024 ** 3).toFixed(1)} GB`;
const numero = (sql: string, ...p: unknown[]) => (db.prepare(sql).get(...p) as { n: number | null }).n ?? 0;
const texto = (sql: string, ...p: unknown[]) =>
  ((db.prepare(sql).get(...p) as { t: string | null } | undefined)?.t ?? null);

function minutosDesde(t: string | null): number | null {
  const m = msDe(t);
  return m === null ? null : Math.max(0, Math.round((Date.now() - m) / 60000));
}

/** Un servicio externo: su configuración, sus llamadas y su cola. */
function externo(
  clave: string,
  nombre: string,
  grupo: ServicioVista["grupo"],
  configurado: boolean,
  motivoApagado: string,
  cola: { pendientes: number; errores: number; masVieja: string | null },
  datos: DatoVista[],
): ServicioVista {
  const f = filaServicio(db, clave);
  const estado = estadoPorLlamadas({
    configurado,
    ultimoExito: msDe(f?.ultimo_exito),
    ultimoFallo: msDe(f?.ultimo_fallo),
    fallosSeguidos: f?.fallos_seguidos ?? 0,
    errores: cola.errores,
    esperaMasVieja: minutosDesde(cola.masVieja),
  });
  const motivo =
    estado === "desactivado" ? motivoApagado
      : estado === "no_disponible" ? `${f?.fallos_seguidos} fallos seguidos: ${f?.ultimo_error ?? "sin detalle"}`
        : estado === "degradado"
          ? f?.fallos_seguidos
            ? `Falló la última vez: ${f.ultimo_error ?? "sin detalle"}`
            : cola.errores
              ? `${cola.errores} sin poder enviarse tras todos los intentos`
              : "Hay envíos esperando más de lo normal"
          : "Responde con normalidad";
  return {
    clave, nombre, grupo, estado, motivo, avisable: true,
    desde: f?.desde ?? null,
    ultimoExito: f?.ultimo_exito ?? null,
    ultimoFallo: f?.ultimo_fallo ?? null,
    ultimoError: f?.ultimo_error ?? null,
    datos: [{ etiqueta: "Pendientes", valor: String(cola.pendientes) }, ...datos],
  };
}

function colaCorreos(canal: string) {
  return {
    pendientes: numero(
      "SELECT COUNT(*) AS n FROM correos_salientes WHERE canal = ? AND estado IN ('pendiente','enviando','error') AND intentos < 8", canal),
    errores: numero("SELECT COUNT(*) AS n FROM correos_salientes WHERE canal = ? AND estado = 'error' AND intentos >= 8", canal),
    masVieja: texto(
      "SELECT MIN(creado) AS t FROM correos_salientes WHERE canal = ? AND estado IN ('pendiente','enviando','error') AND intentos < 8", canal),
  };
}

function memoriaDisponible(): number {
  // MemAvailable cuenta la memoria que el sistema puede liberar; os.freemem() no,
  // y en Linux da cifras bajísimas que no significan nada.
  try {
    const m = fs.readFileSync("/proc/meminfo", "utf8").match(/^MemAvailable:\s+(\d+) kB/m);
    if (m) return Number(m[1]) * 1024;
  } catch { /* fuera de Linux */ }
  return os.freemem();
}

function integridad(): { resultado: string; en: string } {
  // quick_check recorre la base: una vez cada cuarto de hora como mucho.
  try {
    const guardada = JSON.parse(getSetting("estado_integridad", "null")) as { resultado: string; en: string } | null;
    if (guardada && (minutosDesde(guardada.en) ?? 99) < 15) return guardada;
  } catch { /* se vuelve a mirar */ }
  let resultado: string;
  try {
    resultado = String(db.pragma("quick_check", { simple: true }));
  } catch (e) {
    resultado = (e as Error).message;
  }
  const nueva = { resultado, en: new Date().toISOString().slice(0, 19).replace("T", " ") };
  try { setSetting("estado_integridad", JSON.stringify(nueva)); } catch { /* base de solo lectura */ }
  return nueva;
}

/** El estado de cada servicio, medido ahora. */
export function evaluarSistema(): ServicioVista[] {
  const servicios: ServicioVista[] = [];
  const vacio = { desde: null, ultimoExito: null, ultimoFallo: null, ultimoError: null };

  /* --- la plataforma, vista desde fuera por el vigía --- */
  {
    const f = filaServicio(db, "plataforma");
    const hace = minutosDesde(f?.comprobado ?? null);
    const vivo = f && hace !== null && hace <= 5;
    // Nunca comprobada: no hay vigía (en local), y eso es a propósito. Comprobada
    // y luego nada: el vigía estaba y se paró, y entonces nadie avisaría si la
    // plataforma cae.
    servicios.push({
      clave: "plataforma", nombre: "Plataforma web", grupo: "Plataforma", avisable: false,
      estado: vivo ? f.estado : hace !== null ? "degradado" : "desactivado",
      motivo: vivo
        ? f.estado === "operativo" ? "El vigía la comprueba cada minuto desde fuera" : (f.detalle ?? "")
        : hace !== null
          ? `El vigía dejó de comprobarla hace ${hace} min: si la plataforma cae, nadie avisará (docker compose ps)`
          : "El vigía no está en marcha (va con docker-compose.produccion.yml)",
      desde: f?.desde ?? null, ultimoExito: f?.ultimo_exito ?? null, ultimoFallo: f?.ultimo_fallo ?? null,
      ultimoError: f?.ultimo_error ?? null,
      datos: f?.comprobado ? [{ etiqueta: "Última comprobación", valor: f.comprobado }] : [],
    });
  }

  /* --- la base de datos y el disco --- */
  {
    let estado: Estado = "operativo";
    let motivo = "Responde y está íntegra";
    const datos: DatoVista[] = [];
    try {
      db.prepare("SELECT 1").get();
      const i = integridad();
      if (i.resultado !== "ok") { estado = "no_disponible"; motivo = `La comprobación de integridad falló: ${i.resultado}`; }
      datos.push({ etiqueta: "Integridad", valor: `${i.resultado} (${i.en})` });
      const tam = (f: string) => (fs.existsSync(f) ? fs.statSync(f).size : 0);
      datos.push({ etiqueta: "Tamaño", valor: `${MB(tam(DB_PATH))} + ${MB(tam(`${DB_PATH}-wal`))} de WAL` });
      const disco = fs.statfsSync(path.dirname(DB_PATH));
      const libre = disco.bavail * disco.bsize;
      const total = disco.blocks * disco.bsize;
      datos.push({ etiqueta: "Disco libre", valor: `${GB(libre)} de ${GB(total)}` });
      if (estado === "operativo" && libre / total < 0.05) { estado = "no_disponible"; motivo = "El disco está casi lleno"; }
      else if (estado === "operativo" && libre / total < 0.15) { estado = "degradado"; motivo = "Queda poco disco libre"; }
    } catch (e) {
      estado = "no_disponible";
      motivo = `No responde: ${(e as Error).message}`;
    }
    servicios.push({ clave: "base_datos", nombre: "Base de datos", grupo: "Plataforma", estado, motivo, avisable: true, ...vacio, datos });
  }

  /* --- el servidor: informativo, no avisa --- */
  {
    const disponible = memoriaDisponible();
    const total = os.totalmem();
    const carga = os.loadavg()[0];
    const cpus = os.cpus().length || 1;
    const estado: Estado = disponible / total < 0.1 || carga > cpus * 3 ? "degradado" : "operativo";
    servicios.push({
      clave: "servidor", nombre: "Servidor", grupo: "Plataforma", estado, avisable: false, ...vacio,
      motivo: estado === "operativo" ? "Memoria y carga normales" : "Poca memoria libre o mucha carga",
      datos: [
        { etiqueta: "En marcha desde hace", valor: `${Math.round(process.uptime() / 3600)} h` },
        { etiqueta: "Memoria disponible", valor: `${GB(disponible)} de ${GB(total)}` },
        { etiqueta: "Memoria de la plataforma", valor: MB(process.memoryUsage().rss) },
        { etiqueta: "Carga (1 min)", valor: `${carga.toFixed(2)} con ${cpus} CPU` },
        { etiqueta: "Node", valor: process.version },
      ],
    });
  }

  /* --- las copias de seguridad --- */
  {
    const dir = process.env.RESPALDOS_DIR;
    let estado: Estado = "desactivado";
    let motivo = "La carpeta de copias no está a la vista de la plataforma (en producción la monta docker-compose)";
    const datos: DatoVista[] = [];
    if (dir && fs.existsSync(dir)) {
      const copias = fs.readdirSync(dir).filter((f) => f.endsWith(".db.gz"))
        .map((f) => ({ f, s: fs.statSync(path.join(dir, f)) }))
        .sort((a, b) => b.s.mtimeMs - a.s.mtimeMs);
      datos.push({ etiqueta: "Copias guardadas", valor: String(copias.length) });
      if (copias.length) {
        const horas = (Date.now() - copias[0].s.mtimeMs) / 3600e3;
        datos.push({ etiqueta: "Última", valor: `${copias[0].f} (${MB(copias[0].s.size)})` });
        estado = horas > 50 ? "no_disponible" : horas > 26 ? "degradado" : "operativo";
        motivo = estado === "operativo" ? `La última es de hace ${Math.round(horas)} h` : `La última es de hace ${Math.round(horas)} h: el servicio de copias no está haciendo la diaria`;
      } else {
        // Recién desplegado, la primera copia aún no toca: no es una avería.
        estado = process.uptime() < 26 * 3600 ? "operativo" : "degradado";
        motivo = estado === "operativo" ? "Todavía no hay ninguna copia: la primera, a la hora fijada" : "No hay ninguna copia";
      }
    }
    servicios.push({ clave: "copias", nombre: "Copias de seguridad", grupo: "Plataforma", estado, motivo, avisable: true, ...vacio, datos });
  }

  /* --- los avisos que salen --- */
  const m = configuracionMensajeria();
  const correoOk = correoConfigurado();
  servicios.push(
    externo("correo", "Correo de avisos", "Avisos", correoOk,
      "Sin proveedor (CORREO_API_CLAVE, CORREO_REMITENTE): los correos esperan en la bandeja",
      colaCorreos("correo"), []),
    externo("sms", "SMS", "Avisos", Boolean(m.sms),
      "Sin Twilio configurado: los códigos los da el ejecutivo", colaCorreos("sms"), []),
  );

  /* --- WhatsApp: la API de WhatsApp Cloud de Meta (o Twilio) --- */
  {
    const cfg = configuracionWhatsapp();
    const r = resumenWhatsapp();
    const configurado = Boolean(m.whatsapp || configuracionWhatsappCasos() || configuracionAlertas().whatsapp);
    let conexion: { en: string; ok: boolean; numero: string | null; nombre: string | null; calidad: string | null;
      plantillas: { nombre: string; estado: string; categoria: string }[] | null; error: string | null } | null = null;
    try { conexion = JSON.parse(getSetting("whatsapp_conexion", "null")); } catch { conexion = null; }
    const plantilla = (nombre: string | null) => {
      if (!nombre) return "no configurada";
      const p = conexion?.plantillas?.find((x) => x.nombre === nombre);
      return p ? `${nombre} (${p.estado.toLowerCase()}, ${p.categoria.toLowerCase()})` : nombre;
    };
    const s = externo("whatsapp", "WhatsApp", "Avisos", configurado,
      !cfg.habilitado ? "Desactivado a propósito (WHATSAPP_ENABLED=false): la plataforma funciona sin él"
        : `Activado, pero falta ${cfg.falta ?? "la configuración del proveedor"}`,
      { pendientes: r.pendientes, errores: r.fallidos24h, masVieja: r.masViejo },
      [
        { etiqueta: "Modo", valor: !cfg.habilitado ? "apagado" : cfg.modo === "produccion" ? "producción" : `prueba: solo ${cfg.pruebas.length} número${cfg.pruebas.length === 1 ? "" : "s"}` },
        { etiqueta: "Proveedor", valor: cfg.proveedor === "twilio" ? "Twilio" : cfg.meta ? `Meta, Graph ${cfg.meta.version}, número …${cfg.meta.numero.slice(-4)}` : "—" },
        { etiqueta: "Sin confirmar", valor: String(r.inciertos) },
        { etiqueta: "No entregados (24 h)", valor: String(r.fallidos24h) },
        { etiqueta: "Último recibido", valor: r.ultimoEntrante ?? "ninguno" },
        { etiqueta: "Contactos", valor: `${r.contactos}${r.bajas ? ` (${r.bajas} pidieron la baja)` : ""}` },
        { etiqueta: "Plantilla de códigos", valor: plantilla(cfg.plantillas.codigo) },
        { etiqueta: "Plantilla de avisos", valor: plantilla(cfg.plantillas.alerta) },
        ...(conexion ? [{ etiqueta: "Última prueba de conexión", valor: `${conexion.en}: ${conexion.ok ? `bien${conexion.numero ? `, ${conexion.numero}` : ""}${conexion.nombre ? ` (${conexion.nombre})` : ""}${conexion.calidad ? `, calidad ${conexion.calidad.toLowerCase()}` : ""}` : conexion.error ?? "falló"}` }] : []),
      ]);
    // Lo que no se sabe si llegó merece atención aunque WhatsApp responda.
    if (s.estado === "operativo" && r.inciertos > 0) {
      s.estado = "degradado";
      s.motivo = `${r.inciertos} mensaje${r.inciertos === 1 ? "" : "s"} sin confirmar: WhatsApp no dijo si llegaron`;
    }
    // Una plantilla de marketing no tiene sitio aquí: el combustible no se promociona por WhatsApp.
    const marketing = conexion?.plantillas?.filter((p) => p.categoria.toUpperCase() === "MARKETING") ?? [];
    if (marketing.length) s.datos.push({ etiqueta: "Ojo", valor: `${marketing.length} plantilla(s) de marketing en la cuenta: no se usan, y WhatsApp no deja promocionar combustible` });
    servicios.push(s);
  }

  /* --- WhatsApp entrante: informativo --- */
  {
    const cfg = configuracionWhatsapp();
    const configurado = cfg.habilitado && ((cfg.proveedor === "meta" && Boolean(cfg.secretoApp)) ||
      (cfg.proveedor === "twilio" && Boolean(process.env.TWILIO_AUTH_TOKEN)));
    const ultimo = texto("SELECT MAX(created_at) AS t FROM ticket_messages WHERE via = 'whatsapp' AND author_role IN ('customer','visitor')");
    servicios.push({
      clave: "whatsapp_entrada", nombre: "WhatsApp entrante", grupo: "Avisos", avisable: false, ...vacio,
      estado: configurado ? "operativo" : "desactivado",
      motivo: configurado ? "Recibe en /api/whatsapp los mensajes y los estados, firmados"
        : !cfg.habilitado ? "Desactivado a propósito (WHATSAPP_ENABLED=false)" : "Sin META_APP_SECRET, que comprueba la firma de cada aviso",
      ultimoExito: filaServicio(db, "whatsapp_entrada")?.ultimo_exito ?? null,
      datos: [{ etiqueta: "Último mensaje de un cliente", valor: ultimo ?? "ninguno" }],
    });
  }

  /* --- Listo Soft --- */
  {
    const integraciones = estadoIntegraciones();
    const configurado = Boolean(proveedorClientes() || proveedorFacturacion());
    const encendidaSinDatos = integraciones.find((i) => i.elegido !== "ninguna" && i.falta);
    const cola = {
      pendientes: numero("SELECT COUNT(*) AS n FROM integracion_eventos WHERE estado != 'enviado' AND intentos < 5"),
      errores: numero("SELECT COUNT(*) AS n FROM integracion_eventos WHERE estado = 'error' AND intentos >= 5"),
      masVieja: texto("SELECT MIN(creado) AS t FROM integracion_eventos WHERE estado != 'enviado' AND intentos < 5"),
    };
    const recibido = texto("SELECT MAX(recibido) AS t FROM clientes_externos");
    const s = externo("listosoft", "Listo Soft", "Integraciones", configurado,
      encendidaSinDatos ? `Encendida pero falta ${encendidaSinDatos.falta}` : "Apagada a propósito (INTEGRACION_CLIENTES e INTEGRACION_FACTURACION en «ninguna»)",
      cola,
      [{ etiqueta: "Último cliente recibido", valor: recibido ?? "ninguno" }]);
    if (encendidaSinDatos) { s.estado = "degradado"; s.motivo = `Encendida pero falta ${encendidaSinDatos.falta}`; }
    if (configurado) {
      const ultima = texto("SELECT MAX(actualizado) AS t FROM integracion_eventos WHERE estado = 'enviado'") ?? s.ultimoExito;
      s.sincronizacion = { ultima, desactualizado: desactualizado(msDe(ultima), cola.pendientes, Date.now()) };
    }
    servicios.push(s);
  }

  /* --- el asistente con IA --- */
  {
    const clave = Boolean(process.env.ANTHROPIC_API_KEY || (process.env.NODE_ENV === "development" && process.env.GEMINI_API_KEY));
    const encendido = getSetting("chatbot_enabled", "1") !== "0";
    servicios.push(
      externo("asistente_ia", "Asistente con IA", "Integraciones", clave && encendido,
        !encendido ? "El asistente está apagado en Ajustes"
          : "Sin clave de IA: responde con las preguntas frecuentes guardadas",
        { pendientes: 0, errores: 0, masVieja: null },
        [{ etiqueta: "Si falla", valor: "responde con las preguntas frecuentes guardadas" }]),
    );
  }

  return servicios;
}

/** El peor estado de todos: lo que resume la cabecera. */
export function estadoGeneral(servicios: ServicioVista[]): Estado {
  return servicios.reduce<Estado>((peor, s) => (GRAVEDAD[s.estado] > GRAVEDAD[peor] ? s.estado : peor), "operativo");
}

export function esperaMinutos(): number {
  const n = Number(getSetting("alertas_espera_minutos", "30"));
  return Number.isInteger(n) && n >= 5 && n <= 1440 ? n : 30;
}

/* ------------------------------------------------------------- la pasada --- */

let enCurso: Promise<void> | null = null;

const ahoraSqlite = () => new Date().toISOString().slice(0, 19).replace("T", " ");

/**
 * Guarda el estado de todo, abre y cierra incidentes, avisa y reintenta lo
 * pendiente. Una vez por minuto como mucho: la llaman la comprobación de salud
 * (cada medio minuto en el contenedor, y el vigía), las plantillas del portal y
 * la propia pantalla del estado.
 */
export function vigilarSiToca(forzar = false): Promise<void> {
  if (enCurso) return enCurso;
  // El minuto se cuenta en la base y no en memoria: así un recorrido puede
  // forzar la pasada poniendo el ajuste en el pasado, como con las cotizaciones.
  // Nunca lanza: con el disco lleno, la comprobación de salud tiene que seguir
  // contestando y la pantalla, pintándose.
  try {
    if (!forzar && Date.now() - (msDe(getSetting("estado_ultima_pasada", "")) ?? 0) < 60_000) return Promise.resolve();
    setSetting("estado_ultima_pasada", ahoraSqlite());
  } catch {
    return Promise.resolve();
  }
  enCurso = (async () => {
    const config = configuracionAlertas();
    const espera = esperaMinutos();
    for (const s of evaluarSistema()) {
      if (s.clave === "plataforma") continue; // la lleva el vigía, desde fuera
      const aviso = aplicarEstado(db, { servicio: s.clave, nombre: s.nombre, estado: s.estado, detalle: s.motivo, avisable: s.avisable },
        { esperaMinutos: espera }, config);
      if (aviso) {
        // Y en la campana de cada administrador, haya o no destinatarios.
        const admins = db.prepare("SELECT id FROM users WHERE role = 'admin' AND status = 'active'").all() as { id: number }[];
        const titulo = aviso === "recuperacion" ? `${s.nombre} se recuperó` : `${s.nombre}: ${s.estado === "no_disponible" ? "no disponible" : "degradado"}`;
        for (const a of admins) notificar(a.id, { evento: `estado_${aviso}`, titulo, cuerpo: s.motivo, enlace: "/admin/estado" });
      }
    }
    // Reintentos: lo que espera en las colas, sin esperar a que pase otra cosa.
    if (proveedorClientes() || proveedorFacturacion()) void procesarPendientes().catch(() => {});
    void enviarCorreosPendientes().catch(() => {});
    // Los WhatsApp que Meta rechazó «por ahora» y ya toca reintentar.
    void procesarWhatsappPendientes().catch(() => 0);
    await enviarAvisosPendientes(db, config, SITE_URL).catch(() => 0);
    if (getSetting("estado_poda", "") !== new Date().toISOString().slice(0, 10)) {
      podarHistorial(db);
      setSetting("estado_poda", new Date().toISOString().slice(0, 10));
    }
  })().finally(() => {
    enCurso = null;
  });
  return enCurso;
}
