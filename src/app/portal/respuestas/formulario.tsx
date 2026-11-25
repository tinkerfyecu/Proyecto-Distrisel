"use client";

import { useActionState } from "react";
import { guardarPredefinidaAction } from "@/app/actions/mesa";
import { SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";

/** Crear una respuesta predefinida, o cambiar una que ya existe. */
export function FormularioPredefinida({ predefinida }: { predefinida?: { id: number; titulo: string; cuerpo: string } }) {
  const [estado, accion] = useActionState(guardarPredefinidaAction, {});
  const id = predefinida ? `-${predefinida.id}` : "";
  return (
    <form action={accion} className="mt-4 space-y-3" data-formulario-predefinida={predefinida?.id ?? "nueva"}>
      {predefinida && <input type="hidden" name="id" value={predefinida.id} />}
      {estado.error && <Alert tone="danger">{estado.error}</Alert>}
      {estado.ok && <Alert tone="success">{predefinida ? "Cambios guardados." : "Respuesta guardada."}</Alert>}
      <div>
        <label className="label" htmlFor={`titulo${id}`}>
          Título
        </label>
        <input id={`titulo${id}`} name="titulo" className="input" maxLength={80} required defaultValue={predefinida?.titulo} />
      </div>
      <div>
        <label className="label" htmlFor={`cuerpo${id}`}>
          Texto
        </label>
        <textarea id={`cuerpo${id}`} name="cuerpo" className="textarea" rows={5} maxLength={4000} required defaultValue={predefinida?.cuerpo} />
      </div>
      <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Guardando…">
        {predefinida ? "Guardar cambios" : "Guardar respuesta"}
      </SubmitButton>
    </form>
  );
}
