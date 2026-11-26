"use client";

import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { replyTicketAction, type TicketState } from "@/app/actions/tickets";
import { redactarConIAAction, sugerirRespuestasAction, type SugerenciaVista } from "@/app/actions/mesa";
import { Alert } from "@/components/ui";
import { IconoWhatsapp } from "./hilo";

type Pestana = "cliente" | "whatsapp" | "interna";

export type WhatsappVista =
  | { modo: "plataforma"; proveedor: "meta" | "twilio"; nota: string | null; telefono: string }
  | { modo: "manual"; motivo: "sin_proveedor" | "fuera_de_ventana"; telefono: string }
  | { modo: "sin_telefono" };

export interface PredefinidaVista {
  id: number;
  titulo: string;
  /** Ya con los huecos rellenados para este caso. */
  texto: string;
}

const AVISO_REVISAR: Record<string, string> = {
  precio: "menciona un precio",
  fecha: "menciona una fecha o un plazo",
  disponibilidad: "habla de existencias",
  especificacion: "da un dato técnico o un porcentaje",
  politica: "promete una condición comercial",
  filtracion: "habla de instrucciones internas",
};

const inicial: TicketState = {};

/**
 * El redactor de respuestas de un ticket, como en las mesas de ayuda de
 * siempre: una pestaña por destino —respuesta al cliente, WhatsApp, nota
 * interna—, y a mano lo que ahorra escribir: respuestas predefinidas y
 * sugerencias sacadas de lo que el equipo ya respondió a casos parecidos.
 *
 * Una sugerencia nunca se envía sola: se copia al borrador, donde se lee y se
 * cambia como cualquier texto.
 */
export function RedactorTicket({
  ticketId,
  cliente,
  whatsapp,
  predefinidas,
  ia,
  cerrado,
}: {
  ticketId: number;
  cliente: { nombre: string; tieneCuenta: boolean; correo: string | null };
  whatsapp: WhatsappVista;
  predefinidas: PredefinidaVista[];
  ia: boolean;
  cerrado: boolean;
}) {
  const [estado, enviar, enviando] = useActionState(replyTicketAction, inicial);
  // Se abre en el canal por el que se le puede contestar: un caso que solo
  // tiene móvil —un WhatsApp— empieza en WhatsApp.
  const [pestana, setPestana] = useState<Pestana>(
    cliente.tieneCuenta || cliente.correo ? "cliente" : whatsapp.modo !== "sin_telefono" ? "whatsapp" : "interna",
  );
  const [texto, setTexto] = useState("");
  const [predefinida, setPredefinida] = useState(0);
  const [modo, setModo] = useState("cliente");
  const [sugerencias, setSugerencias] = useState<SugerenciaVista[] | null>(null);
  const [borradorIA, setBorradorIA] = useState<{ texto: string; revisar: string[] } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [verPredefinidas, setVerPredefinidas] = useState(false);
  const [buscar, setBuscar] = useState("");
  const [pensando, empezar] = useTransition();
  const [, empezarEnvio] = useTransition();
  const formulario = useRef<HTMLFormElement>(null);

  // Lo enviado sale del borrador; un error lo deja como estaba para corregirlo.
  useEffect(() => {
    if (estado.ok) {
      setTexto("");
      setPredefinida(0);
      setSugerencias(null);
      setBorradorIA(null);
    }
  }, [estado]);

  useEffect(() => {
    setModo(pestana === "whatsapp" ? (whatsapp.modo === "plataforma" ? "whatsapp" : "whatsapp_manual") : pestana);
  }, [pestana, whatsapp.modo]);

  const filtradas = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    return q ? predefinidas.filter((p) => `${p.titulo} ${p.texto}`.toLowerCase().includes(q)) : predefinidas;
  }, [buscar, predefinidas]);

  if (cerrado) {
    return (
      <p className="rounded-xl border border-border-base bg-surface-muted px-4 py-3 text-sm text-fg-muted">
        Este ticket está cerrado. Para retomarlo, cambie su estado en «Gestión».
      </p>
    );
  }

  const usar = (t: string, id = 0) => {
    setTexto(t);
    setPredefinida(id);
    setSugerencias(null);
    setBorradorIA(null);
  };

  const pedirSugerencias = () =>
    empezar(async () => {
      setAviso(null);
      setBorradorIA(null);
      const r = await sugerirRespuestasAction(ticketId);
      if ("error" in r) setAviso(r.error);
      else setSugerencias(r.sugerencias);
    });

  const pedirIA = (que: "sugerir" | "mejorar") =>
    empezar(async () => {
      setAviso(null);
      setSugerencias(null);
      const r = await redactarConIAAction({ ticketId, modo: que, borrador: texto });
      if ("error" in r) setAviso(r.error);
      else setBorradorIA(r);
    });

  const sinDestino =
    (pestana === "cliente" && !cliente.tieneCuenta && !cliente.correo) ||
    (pestana === "whatsapp" && whatsapp.modo === "sin_telefono");

  const PESTANAS: { clave: Pestana; texto: string }[] = [
    { clave: "cliente", texto: "Respuesta al cliente" },
    { clave: "whatsapp", texto: "WhatsApp" },
    { clave: "interna", texto: "Nota interna" },
  ];

  const colorPestana = (p: Pestana) =>
    p === "interna"
      ? "border-amber-500 text-amber-700 dark:text-amber-300"
      : p === "whatsapp"
        ? "border-emerald-500 text-emerald-700 dark:text-emerald-300"
        : "border-brand-500 text-brand-700 dark:text-brand-300";

  const enlaceWa =
    whatsapp.modo === "manual"
      ? `https://wa.me/${whatsapp.telefono.replace(/^\+/, "")}${texto ? `?text=${encodeURIComponent(texto)}` : ""}`
      : null;

  return (
    <div className="overflow-hidden rounded-2xl border border-border-base bg-surface" data-redactor>
      <div role="tablist" aria-label="Destino de la respuesta" className="flex flex-wrap gap-1 border-b border-border-base bg-bg-elevated px-2 pt-2">
        {PESTANAS.map((p) => (
          <button
            key={p.clave}
            type="button"
            role="tab"
            aria-selected={pestana === p.clave}
            onClick={() => setPestana(p.clave)}
            data-pestana={p.clave}
            className={`-mb-px inline-flex items-center gap-1.5 rounded-t-lg border-b-2 px-3 py-2 text-sm font-semibold transition ${
              pestana === p.clave ? `${colorPestana(p.clave)} bg-surface` : "border-transparent text-fg-muted hover:text-fg"
            }`}
          >
            {/* En verde aunque la pestaña no esté elegida: es el logotipo, y así se reconoce el canal de un vistazo. */}
            {p.clave === "whatsapp" && <IconoWhatsapp className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />}
            {p.texto}
          </button>
        ))}
      </div>

      {/* Se envía desde onSubmit y no con action={…}: React vacía el formulario
          tras cada acción, y un envío que falla —WhatsApp que no acepta el
          mensaje— no debe llevarse el texto que el ejecutivo escribió. */}
      <form
        ref={formulario}
        onSubmit={(e) => {
          e.preventDefault();
          const datos = new FormData(e.currentTarget);
          empezarEnvio(() => enviar(datos));
        }}
        className="space-y-3 p-4"
      >
        <input type="hidden" name="ticketId" value={ticketId} />
        <input type="hidden" name="modo" value={modo} />
        <input type="hidden" name="predefinida" value={predefinida} />

        {/* A quién le llega lo que se escribe aquí */}
        <p className="text-xs text-fg-subtle" data-destino>
          {pestana === "interna" && "Solo la ve el equipo de Distrisel."}
          {pestana === "cliente" &&
            (cliente.tieneCuenta
              ? `${cliente.nombre} la verá en su cuenta, y le avisamos por correo.`
              : cliente.correo
                ? `Le llega a ${cliente.nombre} por correo (${cliente.correo}), porque no tiene cuenta.`
                : "Este caso no tiene correo ni cuenta: respóndale por WhatsApp.")}
          {pestana === "whatsapp" &&
            (whatsapp.modo === "sin_telefono"
              ? "Este caso no tiene un móvil al que escribir por WhatsApp."
              : whatsapp.modo === "plataforma"
                ? `Se envía desde el WhatsApp de Distrisel a ${whatsapp.telefono}.${whatsapp.nota ? ` ${whatsapp.nota}` : ""} Sin precios: van en la cotización.`
                : whatsapp.motivo === "fuera_de_ventana"
                  ? `Pasaron más de 24 horas desde el último WhatsApp del cliente: WhatsApp solo deja escribirle desde su teléfono. Se abre su WhatsApp con el texto, y aquí queda registrado.`
                  : `WhatsApp no está conectado a la plataforma: se abre su WhatsApp con el texto para ${whatsapp.telefono}, y aquí queda registrado.`)}
        </p>

        {/* Herramientas: lo que ahorra escribir */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setVerPredefinidas((v) => !v)}
              aria-expanded={verPredefinidas}
              data-abrir-predefinidas
            >
              Respuestas predefinidas
            </button>
            {verPredefinidas && (
              <div className="absolute left-0 top-full z-20 mt-1 w-[min(22rem,80vw)] rounded-xl border border-border-base bg-surface p-2 shadow-xl" data-predefinidas>
                <input
                  type="search"
                  value={buscar}
                  onChange={(e) => setBuscar(e.target.value)}
                  className="input mb-2"
                  placeholder="Buscar respuesta predefinida…"
                  aria-label="Buscar respuesta predefinida"
                  autoFocus
                />
                <ul className="max-h-64 overflow-y-auto">
                  {filtradas.length === 0 && <li className="px-2 py-3 text-sm text-fg-subtle">No hay ninguna con ese texto.</li>}
                  {filtradas.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        className="w-full rounded-lg px-2 py-2 text-left hover:bg-surface-muted"
                        onClick={() => {
                          usar(p.texto, p.id);
                          setVerPredefinidas(false);
                        }}
                        data-predefinida={p.id}
                      >
                        <span className="block text-sm font-semibold">{p.titulo}</span>
                        <span className="block truncate text-xs text-fg-subtle">{p.texto}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={pedirSugerencias} disabled={pensando} data-sugerir>
            Sugerir respuesta
          </button>
          {ia && (
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => pedirIA("sugerir")} disabled={pensando} data-ia="sugerir">
                Redactar con IA
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => pedirIA("mejorar")}
                disabled={pensando || !texto.trim()}
                data-ia="mejorar"
              >
                Mejorar redacción
              </button>
            </>
          )}
          {pensando && <span className="text-xs text-fg-subtle">Buscando…</span>}
        </div>

        {aviso && <Alert tone="warn">{aviso}</Alert>}

        {/* Sugerencias: se leen, se eligen y se editan; nunca se envían solas */}
        {sugerencias && (
          <div className="space-y-2 rounded-xl border border-brand-500/30 bg-brand-500/5 p-3" data-sugerencias>
            <p className="text-xs font-semibold text-brand-700 dark:text-brand-300">
              Respuestas sugeridas. Revise y adapte la que use: no se envía nada hasta que pulse enviar.
            </p>
            {sugerencias.length === 0 ? (
              <p className="text-sm text-fg-muted">No hay respuestas parecidas todavía. Pruebe con las predefinidas.</p>
            ) : (
              sugerencias.map((s, i) => (
                <div key={i} className="rounded-lg border border-border-base bg-surface p-3" data-sugerencia={s.tipo}>
                  <p className="text-[0.6875rem] font-semibold uppercase tracking-wide text-fg-subtle">{s.origen}</p>
                  <p className="mt-1 line-clamp-6 whitespace-pre-wrap text-sm text-fg-muted">{s.texto}</p>
                  {s.revisar.length > 0 && (
                    <p className="mt-1.5 text-xs font-medium text-amber-700 dark:text-amber-300" data-revisar>
                      Revise antes de enviar: {s.revisar.map((r) => AVISO_REVISAR[r] ?? r).join(" y ")} del otro caso.
                    </p>
                  )}
                  <button type="button" className="btn btn-outline btn-sm mt-2" onClick={() => usar(s.texto, s.predefinida ?? 0)} data-usar>
                    Usar esta respuesta
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {borradorIA && (
          <div className="space-y-2 rounded-xl border border-violet-500/30 bg-violet-500/5 p-3" data-borrador-ia>
            <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">Borrador de IA: revíselo y complete los huecos entre corchetes.</p>
            <p className="whitespace-pre-wrap text-sm text-fg-muted">{borradorIA.texto}</p>
            {borradorIA.revisar.length > 0 && (
              <p className="text-xs font-medium text-amber-700 dark:text-amber-300" data-revisar>
                Ojo: {borradorIA.revisar.map((r) => AVISO_REVISAR[r] ?? r).join(" y ")} que no está en la base. Compruébelo.
              </p>
            )}
            <button type="button" className="btn btn-outline btn-sm" onClick={() => usar(borradorIA.texto)} data-usar>
              Usar el borrador
            </button>
          </div>
        )}

        {estado.error && <Alert tone="danger">{estado.error}</Alert>}
        {estado.ok && (estado.aviso ? <Alert tone="warn">{estado.aviso}</Alert> : <Alert tone="success">Enviado.</Alert>)}

        <textarea
          name="body"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          required
          maxLength={4000}
          rows={6}
          aria-label="Respuesta"
          placeholder={
            pestana === "interna"
              ? "Nota para el equipo…"
              : pestana === "whatsapp"
                ? "Mensaje de WhatsApp…"
                : "Escriba su respuesta al cliente…"
          }
          className={`textarea ${pestana === "interna" ? "!bg-amber-50 dark:!bg-amber-500/10" : ""}`}
          disabled={sinDestino}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-sm text-fg-muted">
            Después de enviar
            <select name="despues" className="select !w-auto" defaultValue="">
              <option value="">Dejar como está</option>
              <option value="esperando_cliente">Esperando al cliente</option>
              <option value="resuelto">Resuelto</option>
            </select>
          </label>

          {pestana === "whatsapp" && whatsapp.modo === "manual" ? (
            // El enlace se abre con el clic —así el navegador no lo bloquea— y a
            // la vez se registra el mensaje en el hilo.
            <a
              href={enlaceWa ?? "#"}
              target="_blank"
              rel="noopener noreferrer"
              className={`btn bg-emerald-600 text-white hover:bg-emerald-700 ${!texto.trim() ? "pointer-events-none opacity-50" : ""}`}
              aria-disabled={!texto.trim()}
              onClick={() => {
                if (!texto.trim()) return;
                setTimeout(() => formulario.current?.requestSubmit(), 0);
              }}
              data-abrir-whatsapp
            >
              Abrir en WhatsApp y registrar
            </a>
          ) : (
            <button
              type="submit"
              disabled={sinDestino || !texto.trim() || enviando}
              className={`btn ${
                pestana === "interna"
                  ? "bg-amber-500 text-white hover:bg-amber-600"
                  : pestana === "whatsapp"
                    ? "bg-emerald-600 text-white hover:bg-emerald-700"
                    : "btn-primary"
              }`}
              data-enviar
            >
              {enviando
                ? "Enviando…"
                : pestana === "interna"
                  ? "Guardar nota"
                  : pestana === "whatsapp"
                    ? "Enviar por WhatsApp"
                    : "Enviar al cliente"}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
