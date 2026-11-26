"use client";

import { useActionState, useRef, useState } from "react";
import {
  borrarFotoEquipoAction,
  guardarFotoEquipoAction,
  type AdminState,
} from "@/app/actions/admin";
import { Alert } from "@/components/ui";

const inicial: AdminState = {};

/** Lo que espera la tarjeta de la portada. */
const ANCHO = 1200;
const ALTO = 675;

export interface EquipoConFoto {
  clave: string;
  nombre: string;
  producto: string;
  cambiada: string | null;
}

/**
 * Cambiar las fotografías de los equipos.
 *
 * El recorte a 16:9 y la compresión ocurren aquí, en el navegador, antes de
 * subir nada: así el servidor no necesita una biblioteca de imágenes y no viaja
 * por la red una fotografía de ocho megas para acabar pesando doscientos kilos.
 * Es el mismo recorte que hace `scripts/fotos-equipos.mjs` —cubrir el marco y
 * recortar lo que sobra, centrado—, de modo que da igual por dónde entren.
 */
export function FotosEquipos({ equipos }: { equipos: EquipoConFoto[] }) {
  const [estado, accion] = useActionState(guardarFotoEquipoAction, inicial);

  return (
    <div className="space-y-5">
      {estado.ok && <Alert tone="success">La fotografía se guardó y ya está en la portada.</Alert>}
      {estado.error && <Alert tone="danger">{estado.error}</Alert>}

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {equipos.map((eq) => (
          <Tarjeta key={eq.clave} equipo={eq} accion={accion} />
        ))}
      </div>
    </div>
  );
}

function Tarjeta({
  equipo,
  accion,
}: {
  equipo: EquipoConFoto;
  accion: (formData: FormData) => void;
}) {
  const formulario = useRef<HTMLFormElement>(null);
  const campoImagen = useRef<HTMLInputElement>(null);
  const [vistaPrevia, setVistaPrevia] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  async function alElegir(evento: React.ChangeEvent<HTMLInputElement>) {
    const archivo = evento.target.files?.[0];
    evento.target.value = ""; // permite volver a elegir el mismo archivo
    if (!archivo) return;

    setAviso(null);
    setTrabajando(true);
    try {
      const recortada = await recortar(archivo);
      setVistaPrevia(recortada);
      if (campoImagen.current) campoImagen.current.value = recortada;
      formulario.current?.requestSubmit();
    } catch {
      setAviso("No se pudo leer esa imagen. Pruebe con un JPG o un PNG.");
    } finally {
      setTrabajando(false);
    }
  }

  const imagen =
    vistaPrevia ??
    (equipo.cambiada
      ? `/equipos/${equipo.clave}?v=${encodeURIComponent(equipo.cambiada)}`
      : null);

  return (
    <div className="card overflow-hidden">
      <div className="relative aspect-[16/9] bg-surface-muted">
        {imagen ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imagen} alt="" className="h-full w-full object-cover" />
        ) : (
          <p className="grid h-full place-items-center px-4 text-center text-xs text-fg-subtle">
            Sin fotografía: la portada muestra la ilustración de {equipo.producto}
          </p>
        )}
        {trabajando && (
          <p className="absolute inset-0 grid place-items-center bg-surface/80 text-sm font-semibold">
            Preparando la imagen…
          </p>
        )}
      </div>

      <div className="space-y-3 p-4">
        <div>
          <h2 className="font-bold">{equipo.nombre}</h2>
          <p className="text-xs text-fg-subtle">
            {equipo.cambiada ? `Cambiada el ${equipo.cambiada.slice(0, 10)}` : "Sin fotografía"}
          </p>
        </div>

        {aviso && <p className="text-xs font-medium text-red-600 dark:text-red-400">{aviso}</p>}

        <div className="flex flex-wrap gap-2">
          <form ref={formulario} action={accion}>
            <input type="hidden" name="clave" value={equipo.clave} />
            <input type="hidden" name="imagen" ref={campoImagen} />
            <label className="btn btn-outline cursor-pointer text-sm">
              {equipo.cambiada ? "Cambiar" : "Subir"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={alElegir}
                data-equipo={equipo.clave}
              />
            </label>
          </form>

          {equipo.cambiada && (
            <form action={borrarFotoEquipoAction}>
              <input type="hidden" name="clave" value={equipo.clave} />
              <button type="submit" className="btn btn-ghost text-sm">
                Quitar
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

/** Recorta «cubriendo» el marco y devuelve un JPEG como `data:`. */
async function recortar(archivo: File): Promise<string> {
  const imagen = new Image();
  imagen.src = URL.createObjectURL(archivo);
  try {
    await imagen.decode();
    const lienzo = document.createElement("canvas");
    lienzo.width = ANCHO;
    lienzo.height = ALTO;
    const ctx = lienzo.getContext("2d");
    if (!ctx) throw new Error("sin lienzo");
    // Cubrir: manda el lado que se queda corto, y lo que sobra se recorta.
    const escala = Math.max(ANCHO / imagen.naturalWidth, ALTO / imagen.naturalHeight);
    const ancho = imagen.naturalWidth * escala;
    const alto = imagen.naturalHeight * escala;
    ctx.drawImage(imagen, (ANCHO - ancho) / 2, (ALTO - alto) / 2, ancho, alto);
    return lienzo.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(imagen.src);
  }
}
