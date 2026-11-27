"use client";

import { useActionState, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  borrarImagenSitioAction,
  datosImagenSitioAction,
  guardarImagenSitioAction,
  type ImagenState,
} from "@/app/actions/admin";
import type { ImagenSitio } from "@/lib/datos/fotos";
import type { CarpetaImagenes, HuecoImagen } from "@/lib/imagenes";

const inicial: ImagenState = {};

export interface HuecoConFoto extends HuecoImagen {
  medida: { ancho: number; alto: number };
  foto: ImagenSitio | null;
}

type Filtro = "todas" | "con-foto" | "con-dibujo";

const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Las imágenes del sitio, por carpetas.
 *
 * Cada tarjeta enseña lo que el público ve hoy en ese sitio —la fotografía o el
 * dibujo que la sustituye— a su medida real, dónde se ve y un enlace para ir a
 * verla. Es lo que hace falta para saber cuál es cuál sin abrir el sitio al lado.
 *
 * El recorte y la compresión ocurren aquí, en el navegador, antes de subir nada:
 * así el servidor no necesita una biblioteca de imágenes y no viaja por la red
 * una fotografía de ocho megas para acabar pesando doscientos kilos. Es el mismo
 * recorte que hace `scripts/fotos-equipos.mjs` —cubrir el marco y recortar lo
 * que sobra, centrado—, de modo que da igual por dónde entren.
 */
export function GestorImagenes({
  carpetas,
  huecos,
  ilustraciones,
  carpetaInicial,
}: {
  carpetas: CarpetaImagenes[];
  huecos: HuecoConFoto[];
  ilustraciones: Record<string, ReactNode>;
  carpetaInicial: string;
}) {
  const [carpeta, setCarpeta] = useState(carpetaInicial);
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todas");

  const visibles = useMemo(() => {
    const q = sinTildes(busqueda.trim());
    return huecos.filter((h) => {
      if (filtro === "con-foto" && !h.foto) return false;
      if (filtro === "con-dibujo" && h.foto) return false;
      if (!q) return true;
      return sinTildes([h.nombre, h.donde, h.foto?.etiqueta ?? "", h.foto?.descripcion ?? ""].join(" ")).includes(q);
    });
  }, [huecos, busqueda, filtro]);

  const conFoto = huecos.filter((h) => h.foto).length;
  const mostradas = carpetas.filter((c) => carpeta === "todas" || c.clave === carpeta);

  return (
    <div className="space-y-6">
      <div className="card space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Carpetas">
          <BotonCarpeta activa={carpeta === "todas"} onClick={() => setCarpeta("todas")} clave="todas">
            Todas <Cuenta n={conFoto} total={huecos.length} />
          </BotonCarpeta>
          {carpetas.map((c) => {
            const suyas = huecos.filter((h) => h.carpeta === c.clave);
            return (
              <BotonCarpeta key={c.clave} activa={carpeta === c.clave} onClick={() => setCarpeta(c.clave)} clave={c.clave}>
                <IconoCarpeta />
                {c.nombre} <Cuenta n={suyas.filter((h) => h.foto).length} total={suyas.length} />
              </BotonCarpeta>
            );
          })}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="flex-1">
            <span className="sr-only">Buscar una imagen</span>
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por nombre, producto o descripción…"
              className="input w-full"
              data-buscar-imagen
            />
          </label>
          <div className="flex gap-1 rounded-lg bg-surface-muted p-1 text-sm" role="group" aria-label="Mostrar">
            {(
              [
                ["todas", "Todas"],
                ["con-foto", "Con fotografía"],
                ["con-dibujo", "Con dibujo"],
              ] as const
            ).map(([valor, texto]) => (
              <button
                key={valor}
                type="button"
                onClick={() => setFiltro(valor)}
                aria-pressed={filtro === valor}
                className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                  filtro === valor ? "bg-bg-elevated text-fg shadow-sm" : "text-fg-muted hover:text-fg"
                }`}
              >
                {texto}
              </button>
            ))}
          </div>
        </div>
      </div>

      {mostradas.map((c) => {
        const suyas = visibles.filter((h) => h.carpeta === c.clave);
        if (!suyas.length) return null;
        return (
          <section key={c.clave} data-carpeta={c.clave} aria-labelledby={`carpeta-${c.clave}`}>
            <div className="mb-3 flex items-start gap-3">
              <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-500/10 text-brand-600 dark:text-brand-300">
                <IconoCarpeta />
              </span>
              <div>
                <h2 id={`carpeta-${c.clave}`} className="text-lg font-bold">
                  {c.nombre}
                </h2>
                <p className="text-sm text-fg-muted">{c.descripcion}</p>
              </div>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {suyas.map((h) => (
                <Tarjeta key={h.clave} hueco={h} ilustracion={ilustraciones[h.clave]} />
              ))}
            </div>
          </section>
        );
      })}

      {visibles.length === 0 && (
        <p className="card px-6 py-10 text-center text-sm text-fg-muted">
          Ninguna imagen coincide con la búsqueda.
        </p>
      )}
    </div>
  );
}

function BotonCarpeta({
  activa,
  onClick,
  clave,
  children,
}: {
  activa: boolean;
  onClick: () => void;
  clave: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={activa}
      onClick={onClick}
      data-boton-carpeta={clave}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
        activa
          ? "border-brand-600 bg-brand-600 text-white"
          : "border-border-base text-fg-muted hover:bg-surface-muted hover:text-fg"
      }`}
    >
      {children}
    </button>
  );
}

function Cuenta({ n, total }: { n: number; total: number }) {
  return (
    <span className="tabular-nums opacity-75" title={`${n} con fotografía de ${total}`}>
      {n}/{total}
    </span>
  );
}

function IconoCarpeta() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2.2h8.4A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5v-12Z" />
    </svg>
  );
}

/**
 * Las tres cosas que se hacen con una imagen van por un solo estado, para que el
 * mensaje que se ve sea siempre el de lo último que se hizo: con uno por acción,
 * «se guardó» seguía a la vista después de quitarla. Qué hacer lo dice un campo
 * oculto, no el botón pulsado (React no siempre manda su name y value).
 */
async function despachar(prev: ImagenState, formData: FormData): Promise<ImagenState> {
  const que = formData.get("_que");
  if (que === "subir") return guardarImagenSitioAction(prev, formData);
  if (que === "datos") return datosImagenSitioAction(prev, formData);
  if (que === "quitar") return borrarImagenSitioAction(prev, formData);
  return prev;
}

function Tarjeta({ hueco, ilustracion }: { hueco: HuecoConFoto; ilustracion: ReactNode }) {
  const [estado, accion, enCurso] = useActionState(despachar, inicial);
  const formulario = useRef<HTMLFormElement>(null);
  const campoImagen = useRef<HTMLInputElement>(null);
  const campoNombreArchivo = useRef<HTMLInputElement>(null);
  const [vistaPrevia, setVistaPrevia] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [confirmarQuitar, setConfirmarQuitar] = useState(false);
  const { foto, medida } = hueco;

  // Cuando cambia lo que hay (se subió, se quitó), la confirmación pendiente ya
  // no tiene sentido.
  const actual = foto?.src ?? null;
  useEffect(() => setConfirmarQuitar(false), [actual]);

  async function alElegir(evento: React.ChangeEvent<HTMLInputElement>) {
    const archivo = evento.target.files?.[0];
    evento.target.value = ""; // permite volver a elegir el mismo archivo
    if (!archivo) return;

    setAviso(null);
    setTrabajando(true);
    try {
      const recortada = await recortar(archivo, medida.ancho, medida.alto);
      setVistaPrevia(recortada);
      if (campoImagen.current) campoImagen.current.value = recortada;
      // El nombre del archivo es la primera pista de cuál es cuál: si la imagen
      // aún no tiene nombre propio, se queda con ese. Si ya lo tiene, se conserva.
      if (campoNombreArchivo.current) {
        campoNombreArchivo.current.value = archivo.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 80);
      }
      formulario.current?.requestSubmit();
    } catch {
      setAviso("No se pudo leer esa imagen. Pruebe con un JPG o un PNG.");
    } finally {
      setTrabajando(false);
    }
  }

  // Tras guardar, la página se vuelve a pintar con la imagen ya servida; la vista
  // previa solo cubre el rato entre elegirla y que llegue.
  const imagen = (enCurso || trabajando) && vistaPrevia ? vistaPrevia : actual;

  return (
    <article className="card overflow-hidden" data-hueco={hueco.clave}>
      <div
        className="relative overflow-hidden bg-surface-muted"
        style={{ aspectRatio: `${medida.ancho} / ${medida.alto}` }}
      >
        {imagen ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imagen} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="h-full w-full bg-brand-500/8">{ilustracion}</div>
        )}
        <span
          className={`absolute left-2 top-2 rounded-md px-2 py-0.5 text-[0.6875rem] font-bold uppercase tracking-wide ${
            imagen ? "bg-emerald-600 text-white" : "bg-bg-elevated/90 text-fg-muted"
          }`}
          data-tipo-imagen={imagen ? "foto" : "dibujo"}
        >
          {imagen ? "Fotografía" : "Dibujo"}
        </span>
        {trabajando && (
          <p className="absolute inset-0 grid place-items-center bg-surface/80 text-sm font-semibold">
            Preparando la imagen…
          </p>
        )}
      </div>

      <div className="space-y-3 p-4">
        <div>
          <h3 className="font-bold">{hueco.nombre}</h3>
          {foto?.etiqueta && (
            <p className="truncate text-sm text-fg" data-etiqueta-imagen title={foto.etiqueta}>
              «{foto.etiqueta}»
            </p>
          )}
          <p className="mt-1 text-xs text-fg-subtle">
            {hueco.donde} ·{" "}
            <a href={hueco.enlace} target="_blank" rel="noopener" className="font-medium text-brand-600 hover:underline dark:text-brand-400">
              Ver en el sitio
            </a>
          </p>
          <p className="mt-1 text-xs text-fg-subtle">
            {foto
              ? `Cambiada el ${foto.cambiada.slice(0, 10)} por ${foto.cambiadaPor}`
              : "Sin fotografía: se ve el dibujo"}{" "}
            · se recorta a {medida.ancho} × {medida.alto}
          </p>
          {hueco.nota && (
            <p className="mt-2 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
              {hueco.nota}
            </p>
          )}
        </div>

        {aviso && <p className="text-xs font-medium text-red-600 dark:text-red-400">{aviso}</p>}
        {estado.error && (
          <p className="text-xs font-medium text-red-600 dark:text-red-400" role="alert">{estado.error}</p>
        )}
        {estado.ok && (
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400" role="status">{estado.mensaje}</p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <form ref={formulario} action={accion}>
            <input type="hidden" name="_que" value="subir" />
            <input type="hidden" name="clave" value={hueco.clave} />
            <input type="hidden" name="imagen" ref={campoImagen} />
            <input type="hidden" name="nombre_archivo" ref={campoNombreArchivo} />
            <label className="btn btn-outline cursor-pointer text-sm">
              {foto ? "Cambiar" : "Subir fotografía"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={alElegir}
                data-imagen={hueco.clave}
              />
            </label>
          </form>

          {foto && !confirmarQuitar && (
            <button type="button" className="btn btn-ghost text-sm" onClick={() => setConfirmarQuitar(true)}>
              Quitar
            </button>
          )}
          {foto && confirmarQuitar && (
            <form action={accion} className="flex items-center gap-2 text-sm">
              <input type="hidden" name="_que" value="quitar" />
              <input type="hidden" name="clave" value={hueco.clave} />
              <span className="text-fg-muted">¿Volver al dibujo?</span>
              <button type="submit" className="btn btn-ghost text-sm text-red-600 dark:text-red-400">
                Sí, quitarla
              </button>
              <button type="button" className="btn btn-ghost text-sm" onClick={() => setConfirmarQuitar(false)}>
                No
              </button>
            </form>
          )}

          {foto && !confirmarQuitar && (
            <button
              type="button"
              className="btn btn-ghost text-sm"
              onClick={() => setEditando((v) => !v)}
              aria-expanded={editando}
              data-editar-imagen
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4" />
              </svg>
              Nombre y descripción
            </button>
          )}
        </div>

        {foto && editando && (
          <form action={accion} className="space-y-3 border-t border-border-base pt-3" data-datos-imagen={hueco.clave}>
            <input type="hidden" name="_que" value="datos" />
            <input type="hidden" name="clave" value={hueco.clave} />
            <label className="block text-sm">
              <span className="font-medium">Nombre para reconocerla</span>
              <span className="block text-xs text-fg-subtle">Solo se ve aquí, en administración.</span>
              <input name="etiqueta" defaultValue={foto.etiqueta ?? ""} maxLength={80} className="input mt-1 w-full" />
            </label>
            <label className="block text-sm">
              <span className="font-medium">Descripción</span>
              <span className="block text-xs text-fg-subtle">
                Lo que oye quien usa lector de pantalla. Vacía, la imagen se trata como decorativa.
              </span>
              <textarea name="descripcion" defaultValue={foto.descripcion ?? ""} maxLength={200} rows={2} className="input mt-1 w-full" />
            </label>
            <button type="submit" className="btn btn-primary text-sm">
              Guardar
            </button>
          </form>
        )}
      </div>
    </article>
  );
}

/** Recorta «cubriendo» el marco y devuelve un JPEG como `data:`. */
async function recortar(archivo: File, ancho: number, alto: number): Promise<string> {
  const imagen = new Image();
  imagen.src = URL.createObjectURL(archivo);
  try {
    await imagen.decode();
    const lienzo = document.createElement("canvas");
    lienzo.width = ancho;
    lienzo.height = alto;
    const ctx = lienzo.getContext("2d");
    if (!ctx) throw new Error("sin lienzo");
    // Cubrir: manda el lado que se queda corto, y lo que sobra se recorta.
    const escala = Math.max(ancho / imagen.naturalWidth, alto / imagen.naturalHeight);
    const w = imagen.naturalWidth * escala;
    const h = imagen.naturalHeight * escala;
    ctx.drawImage(imagen, (ancho - w) / 2, (alto - h) / 2, w, h);
    return lienzo.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(imagen.src);
  }
}
