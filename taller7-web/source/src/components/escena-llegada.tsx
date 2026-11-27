"use client";

import { useEffect, useRef } from "react";
import { EscenaLlegada } from "./illustrations";

/**
 * La llegada del autotanque, atada al desplazamiento de la página.
 *
 * No es una animación que se dispara y corre sola: el camión avanza lo que
 * avanza quien lee. Aparece por la derecha en cuanto la franja asoma por abajo
 * y termina de llegar justo cuando la franja está a punto de salir por arriba,
 * de modo que el viaje ocupa exactamente el rato en que la escena se ve. Si se
 * sube, el camión retrocede: va donde va el dedo.
 *
 * El avance viaja a la hoja de estilos como la variable `--avance` (de 0 a 1) y
 * allí mueve el camión y gira las ruedas; así el trabajo de cada cuadro es una
 * escritura de variable y no una relectura de estilos.
 *
 * Sin JavaScript, o con movimiento reducido, `--avance` no se escribe nunca y
 * el CSS usa su valor de reserva —1, el camión estacionado—, que es el final
 * del viaje y la única posición que se sostiene sin movimiento.
 */
export function LlegadaAlEntrar({ className = "" }: { className?: string }) {
  const marco = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = marco.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let pendiente = 0;

    const medir = () => {
      pendiente = 0;
      const caja = el.getBoundingClientRect();
      const alto = window.innerHeight || document.documentElement.clientHeight;

      // 0 cuando la franja asoma por el borde de abajo; 1 cuando acaba de
      // salir por el de arriba. El recorrido completo es la altura de la
      // ventana más la de la franja, que es lo que se desplaza entre ambos
      // instantes.
      const recorrido = alto + caja.height;
      const avance = recorrido > 0 ? (alto - caja.top) / recorrido : 1;

      el.style.setProperty("--avance", String(Math.min(1, Math.max(0, avance))));
    };

    const alDesplazar = () => {
      if (pendiente) return;
      pendiente = requestAnimationFrame(medir);
    };

    medir();
    window.addEventListener("scroll", alDesplazar, { passive: true });
    window.addEventListener("resize", alDesplazar);
    return () => {
      if (pendiente) cancelAnimationFrame(pendiente);
      window.removeEventListener("scroll", alDesplazar);
      window.removeEventListener("resize", alDesplazar);
    };
  }, []);

  return (
    <div ref={marco} data-llegada>
      <EscenaLlegada className={className} />
    </div>
  );
}
