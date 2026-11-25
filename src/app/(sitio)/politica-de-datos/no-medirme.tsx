"use client";

import { useEffect, useState } from "react";
import { CLAVE_SIN_MEDICION } from "@/lib/privacidad";

/** El interruptor de oposición a la medición de visitas, para este navegador. */
export function NoMedirme() {
  const [activo, setActivo] = useState<boolean | null>(null);
  useEffect(() => {
    try {
      setActivo(localStorage.getItem(CLAVE_SIN_MEDICION) === "1");
    } catch {
      setActivo(false);
    }
  }, []);
  const cambiar = () => {
    const nuevo = !activo;
    try {
      if (nuevo) localStorage.setItem(CLAVE_SIN_MEDICION, "1");
      else localStorage.removeItem(CLAVE_SIN_MEDICION);
    } catch {
      /* sin almacenamiento no se puede recordar */
    }
    setActivo(nuevo);
  };
  if (activo === null) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <button type="button" onClick={cambiar} className="btn btn-outline btn-sm" data-no-medirme>
        {activo ? "Volver a contar mis visitas" : "No contar mis visitas"}
      </button>
      <span className="text-fg-muted" data-estado-medicion>
        {activo ? "Este navegador no envía sus visitas." : "Este navegador cuenta sus visitas, sin identificarle."}
      </span>
    </div>
  );
}
