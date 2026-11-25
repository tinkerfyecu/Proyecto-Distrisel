"use client";

import { useActionState } from "react";
import { cambiarUsuarioAction, type EstadoUsuario } from "@/app/actions/seguridad";
import { FieldError, SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";

/**
 * El nombre de usuario: otra forma de escribir quién se es al entrar, con la
 * misma contraseña. Vacío, se quita.
 */
export function UsuarioForm({ actual }: { actual: string | null }) {
  const [state, action] = useActionState<EstadoUsuario, FormData>(cambiarUsuarioAction, {});
  const valor = state.valor ?? actual ?? "";

  return (
    // Se vuelve a montar con lo enviado: React vacía el formulario tras cada
    // envío, y si vuelve con un error se perdería lo escrito.
    <form key={valor + (state.error ?? "") + (state.ok ?? "")} action={action} className="space-y-4" data-usuario-form>
      {state.ok && <Alert tone="success">{state.ok}</Alert>}
      <div>
        <label className="label" htmlFor="usuario">
          Nombre de usuario
        </label>
        <input
          id="usuario"
          name="usuario"
          type="text"
          defaultValue={valor}
          maxLength={30}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          pattern="[A-Za-z0-9][A-Za-z0-9._\-]{1,28}[A-Za-z0-9]"
          className="input sm:max-w-sm"
          placeholder="por ejemplo, maria.vera"
          aria-invalid={Boolean(state.error)}
          aria-describedby="usuario-ayuda"
        />
        <p id="usuario-ayuda" className="mt-1.5 text-xs text-fg-subtle">
          De 3 a 30 caracteres: letras sin tildes, números, punto, guion y guion bajo. Déjelo
          vacío para entrar solo con el correo.
        </p>
        <FieldError message={state.error} />
      </div>
      <SubmitButton pendingLabel="Guardando…">Guardar usuario</SubmitButton>
    </form>
  );
}
