"use client";

import { useState, useTransition } from "react";
import {
  olvidarEquipoAction,
  renovarCodigosAction,
  type EstadoSeguridad,
} from "@/app/actions/seguridad";
import { Alert, Card } from "@/components/ui";
import { CodigosRespaldo } from "./codigos-respaldo";

/**
 * Lo que vale para cualquier método: los códigos de respaldo y el equipo
 * recordado. Antes vivía dentro de la aplicación de autenticación, y quien solo
 * tuviera una llave de acceso no podía renovarlos.
 */
export function PanelRespaldo({ codigosRestantes }: { codigosRestantes: number }) {
  const [estado, setEstado] = useState<EstadoSeguridad>({});
  const [pendiente, empezar] = useTransition();
  const lanzar = (accion: () => Promise<EstadoSeguridad>) => () =>
    empezar(async () => setEstado(await accion()));

  return (
    <div className="space-y-4">
      {estado.error && <Alert tone="danger">{estado.error}</Alert>}
      {estado.aviso && !estado.codigos && <Alert tone="success">{estado.aviso}</Alert>}
      {estado.codigos && <CodigosRespaldo codigos={estado.codigos} aviso={estado.aviso} />}
      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-fg-muted" data-codigos-restantes>
            Quedan <strong className="text-fg">{codigosRestantes}</strong> códigos de respaldo sin usar.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-ghost" disabled={pendiente} onClick={lanzar(olvidarEquipoAction)}>
              Olvidar este equipo
            </button>
            <button type="button" className="btn btn-outline" disabled={pendiente} onClick={lanzar(renovarCodigosAction)}>
              Generar códigos nuevos
            </button>
          </div>
        </div>
      </Card>
    </div>
  );
}
