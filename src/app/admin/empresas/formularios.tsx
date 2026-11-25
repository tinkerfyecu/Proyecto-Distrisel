"use client";

import { useActionState } from "react";
import {
  crearEmpresaAction,
  vincularEmpresaAction,
  type AdminState,
} from "@/app/actions/admin";
import { FieldError, SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";

const inicial: AdminState = {};

export interface OpcionEmpresa {
  id: number;
  nombre: string;
  ruc: string | null;
}

/** Elegir la empresa de una cuenta que todavía no tiene. */
export function VincularCuenta({
  userId,
  nombre,
  empresaDeclarada,
  sugerida,
  empresas,
}: {
  userId: number;
  nombre: string;
  /** Lo que la persona escribió al registrarse: con eso se puede crear la empresa. */
  empresaDeclarada: string | null;
  /** La empresa con el mismo RUC, si existe. Se propone, no se aplica sola. */
  sugerida: number | null;
  empresas: OpcionEmpresa[];
}) {
  const [estado, accion] = useActionState(vincularEmpresaAction, inicial);

  return (
    <form action={accion} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="userId" value={userId} />
      <select
        name="empresa"
        defaultValue={sugerida ?? (empresaDeclarada ? "nueva" : "")}
        className="select !w-auto !pr-8"
        aria-label={`Empresa de ${nombre}`}
        required
      >
        <option value="" disabled>
          Elija una empresa…
        </option>
        {empresaDeclarada && sugerida === null && (
          <option value="nueva">Nueva: {empresaDeclarada}</option>
        )}
        {empresas.map((e) => (
          <option key={e.id} value={e.id}>
            {e.nombre}
            {e.id === sugerida ? " (mismo RUC)" : ""}
          </option>
        ))}
      </select>
      <SubmitButton className="btn btn-outline btn-sm" pendingLabel="…">
        Vincular
      </SubmitButton>
      {estado.error && (
        <p className="w-full text-xs font-medium text-red-600 dark:text-red-400">
          {estado.error}
        </p>
      )}
    </form>
  );
}

export function NuevaEmpresa() {
  const [estado, accion] = useActionState(crearEmpresaAction, inicial);
  const err = estado.fieldErrors ?? {};

  return (
    <form action={accion} className="card space-y-4 p-6">
      <div>
        <h2 className="text-lg font-bold">Nueva empresa</h2>
        <p className="mt-1 text-sm text-fg-muted">
          Para una empresa cuyas cuentas aún no han escrito sus datos. Si la cuenta ya los
          tiene, basta con «Nueva» al vincularla.
        </p>
      </div>
      {estado.ok && <Alert tone="success">Empresa creada.</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="empresa-nombre">
            Razón social
          </label>
          <input id="empresa-nombre" name="nombre" className="input" required />
          <FieldError message={err.nombre} />
        </div>
        <div>
          <label className="label" htmlFor="empresa-ruc">
            RUC <span className="font-normal text-fg-subtle">(opcional)</span>
          </label>
          <input
            id="empresa-ruc"
            name="ruc"
            className="input font-mono"
            inputMode="numeric"
            placeholder="0990000000001"
          />
          <FieldError message={err.ruc} />
        </div>
      </div>
      <SubmitButton pendingLabel="Creando…">Crear empresa</SubmitButton>
    </form>
  );
}
