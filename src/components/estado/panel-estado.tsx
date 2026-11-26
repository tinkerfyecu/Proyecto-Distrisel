"use client";

import { useEffect, useState } from "react";
import type { VistaEstado } from "@/lib/estado/vista";
import { formatDateTime } from "@/lib/format";
import { Badge, Card } from "@/components/ui";

/**
 * La parte viva de «Estado del sistema»: los servicios, los incidentes y los
 * avisos enviados. Pregunta a /api/estado cada medio minuto mientras la pestaña
 * está a la vista; esa ruta no renueva la sesión, así que dejarla abierta no
 * impide que caduque.
 */

type Estado = VistaEstado["general"];

const COLOR: Record<Estado, string> = {
  operativo: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300",
  degradado: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300",
  no_disponible: "border-red-300 bg-red-50 text-red-800 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300",
  desactivado: "border-border-base bg-surface-muted text-fg-muted",
};
const PUNTO: Record<Estado, string> = {
  operativo: "bg-emerald-500",
  degradado: "bg-amber-500",
  no_disponible: "bg-red-500",
  desactivado: "bg-fg-subtle",
};
const NOMBRE: Record<Estado, string> = {
  operativo: "Operativo",
  degradado: "Degradado",
  no_disponible: "No disponible",
  desactivado: "Desactivado",
};
const AVISO: Record<string, string> = {
  caida: "Caída",
  degradado: "Degradado",
  recuperacion: "Recuperación",
  prueba: "Prueba",
};
const ENVIO: Record<string, { texto: string; clase: string }> = {
  pendiente: { texto: "Pendiente", clase: COLOR.degradado },
  enviando: { texto: "Enviando", clase: COLOR.degradado },
  enviado: { texto: "Enviado", clase: COLOR.operativo },
  error: { texto: "Error", clase: COLOR.no_disponible },
};

export function EstadoBadge({ estado }: { estado: Estado }) {
  return (
    <Badge className={COLOR[estado]}>
      <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${PUNTO[estado]}`} aria-hidden="true" />
      {NOMBRE[estado]}
    </Badge>
  );
}

export function PanelEstado({ inicial }: { inicial: VistaEstado }) {
  const [vista, setVista] = useState(inicial);
  const [sinConexion, setSinConexion] = useState(false);

  useEffect(() => {
    let parar = false;
    const refrescar = async () => {
      try {
        const r = await fetch("/api/estado", { cache: "no-store" });
        const datos = await r.json();
        if (datos.sesion === false || !r.ok) {
          parar = true; // caducó la sesión: se deja de preguntar
          return;
        }
        setVista(datos as VistaEstado);
        setSinConexion(false);
      } catch {
        // La plataforma no contesta: es justo lo que hay que ver.
        setSinConexion(true);
      }
    };
    const vuelta = setInterval(() => {
      if (!parar && document.visibilityState === "visible") void refrescar();
    }, 30_000);
    const alVolver = () => {
      if (!parar && document.visibilityState === "visible") void refrescar();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      clearInterval(vuelta);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, []);

  const grupos = ["Plataforma", "Avisos", "Integraciones"] as const;
  const abiertos = vista.incidentes.filter((i) => !i.fin);

  return (
    <div className="space-y-8">
      <Card className="p-5" data-estado-general={vista.general}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-fg-muted">Estado general</p>
            <p className="mt-1 text-xl font-bold">
              {vista.general === "operativo" ? "Todo funciona" : vista.general === "degradado" ? "Algo no va del todo bien" : "Hay servicios caídos"}
            </p>
          </div>
          <EstadoBadge estado={vista.general} />
        </div>
        <p className="mt-3 text-xs text-fg-subtle">
          Comprobado {formatDateTime(vista.generado)}
          {vista.ultimaPasada ? ` · última pasada de vigilancia ${formatDateTime(vista.ultimaPasada)}` : ""} · se actualiza solo cada 30 segundos.
          {abiertos.length > 0 && ` ${abiertos.length} incidente${abiertos.length === 1 ? "" : "s"} abierto${abiertos.length === 1 ? "" : "s"}.`}
        </p>
        {sinConexion && (
          <p className="mt-2 text-sm font-medium text-red-700 dark:text-red-300" role="status" data-sin-conexion>
            La plataforma no contesta: lo de abajo puede estar desactualizado.
          </p>
        )}
      </Card>

      {grupos.map((g) => (
        <section key={g}>
          <h2 className="mb-3 text-lg font-bold">{g}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {vista.servicios.filter((s) => s.grupo === g).map((s) => (
              <Card key={s.clave} className="p-5" data-servicio={s.clave} data-estado={s.estado}>
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-bold">{s.nombre}</h3>
                  <EstadoBadge estado={s.estado} />
                </div>
                <p className="mt-2 text-sm text-fg-muted" data-motivo>{s.motivo}</p>
                {s.sincronizacion && (
                  <p
                    className={`mt-2 text-sm ${s.sincronizacion.desactualizado ? "font-semibold text-amber-800 dark:text-amber-300" : "text-fg-muted"}`}
                    data-sincronizacion={s.sincronizacion.desactualizado ? "desactualizado" : "al-dia"}
                  >
                    Última sincronización: {s.sincronizacion.ultima ? formatDateTime(s.sincronizacion.ultima) : "nunca"}
                    {s.sincronizacion.desactualizado && " · lo guardado puede estar desactualizado"}
                  </p>
                )}
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                  {s.desde && s.estado !== "desactivado" && (
                    <>
                      <dt className="text-fg-subtle">Así desde</dt>
                      <dd>{formatDateTime(s.desde)}</dd>
                    </>
                  )}
                  {s.ultimoExito && (
                    <>
                      <dt className="text-fg-subtle">Último envío bueno</dt>
                      <dd>{formatDateTime(s.ultimoExito)}</dd>
                    </>
                  )}
                  {s.ultimoFallo && (
                    <>
                      <dt className="text-fg-subtle">Último fallo</dt>
                      <dd className="break-words" title={s.ultimoError ?? ""}>{formatDateTime(s.ultimoFallo)}</dd>
                    </>
                  )}
                  {s.datos.map((d) => (
                    <div key={d.etiqueta} className="contents">
                      <dt className="text-fg-subtle">{d.etiqueta}</dt>
                      <dd className="break-words">{d.valor}</dd>
                    </div>
                  ))}
                </dl>
              </Card>
            ))}
          </div>
        </section>
      ))}

      <section>
        <h2 className="mb-3 text-lg font-bold">Historial de incidentes</h2>
        {vista.incidentes.length === 0 ? (
          <p className="text-sm text-fg-subtle" data-sin-incidentes>Ningún incidente. Se abre uno cuando un servicio empeora y se cierra al volver a funcionar.</p>
        ) : (
          <div className="table-wrap">
            <table className="table" style={{ minWidth: "46rem" }}>
              <thead>
                <tr>
                  <th>Servicio</th>
                  <th>Peor estado</th>
                  <th>Empezó</th>
                  <th>Terminó</th>
                  <th>Detalle</th>
                </tr>
              </thead>
              <tbody>
                {vista.incidentes.map((i) => (
                  <tr key={i.id} data-incidente={i.servicio} data-abierto={i.fin ? "0" : "1"}>
                    <td className="text-sm font-medium">{i.nombre}</td>
                    <td><EstadoBadge estado={i.estado} /></td>
                    <td className="text-xs text-fg-muted">{formatDateTime(i.inicio)}</td>
                    <td className="text-xs text-fg-muted">{i.fin ? formatDateTime(i.fin) : <strong className="text-fg">Abierto</strong>}</td>
                    <td className="max-w-xs truncate text-xs text-fg-muted" title={i.detalle ?? ""}>{i.detalle ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-bold">Avisos enviados</h2>
        {vista.envios.length === 0 ? (
          <p className="text-sm text-fg-subtle">Ninguno todavía.</p>
        ) : (
          <div className="table-wrap">
            <table className="table" style={{ minWidth: "46rem" }}>
              <thead>
                <tr>
                  <th>Para</th>
                  <th>Canal</th>
                  <th>Aviso</th>
                  <th>Estado</th>
                  <th>Creado</th>
                  <th>Error</th>
                </tr>
              </thead>
              <tbody>
                {vista.envios.map((e) => (
                  <tr key={e.id} data-envio={`${e.aviso}:${e.canal}`} data-envio-estado={e.estado}>
                    <td className="text-sm">{e.destinatario}</td>
                    <td className="text-sm">{e.canal === "correo" ? "Correo" : "WhatsApp"}</td>
                    <td className="text-sm">{AVISO[e.aviso] ?? e.aviso} · {e.servicio}</td>
                    <td><Badge className={ENVIO[e.estado].clase}>{ENVIO[e.estado].texto}{e.intentos > 1 ? ` (${e.intentos})` : ""}</Badge></td>
                    <td className="text-xs text-fg-muted">{formatDateTime(e.creado)}</td>
                    <td className="max-w-xs truncate text-xs text-fg-muted" title={e.error ?? ""}>{e.error ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
