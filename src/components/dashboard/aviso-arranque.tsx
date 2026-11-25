import Link from "next/link";
import { eliminarCuentaArranqueAction } from "@/app/actions/admin";

/**
 * La banda que recuerda que la cuenta «admin» de la primera vez sigue ahí.
 *
 * Es la credencial que prueba cualquier ataque automático. Aunque ya se le
 * cambiara la contraseña al entrar, una cuenta llamada «admin» es un blanco, y
 * el lugar natural para borrarla es donde se ve que existe.
 */
export function AvisoArranque({
  puedeBorrar,
  esUnoMismo,
}: {
  puedeBorrar: boolean;
  esUnoMismo: boolean;
}) {
  return (
    <div
      data-aviso-arranque
      className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
    >
      <p className="font-semibold">La cuenta de arranque «admin» sigue activa.</p>
      {puedeBorrar ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <p>
            Ya hay otro administrador. Bórrela para que nadie pueda intentar entrar con ella.
            {esUnoMismo && " Está usando esta cuenta: al borrarla se cerrará la sesión."}
          </p>
          <form action={eliminarCuentaArranqueAction}>
            <button type="submit" className="btn btn-sm border-amber-400 bg-amber-600 text-white hover:bg-amber-700">
              Eliminar la cuenta de arranque
            </button>
          </form>
        </div>
      ) : (
        <p className="mt-1">
          Cree primero su propio administrador en{" "}
          <Link href="/admin/usuarios" className="font-semibold underline">
            Usuarios
          </Link>{" "}
          («Crear cuenta interna», rol administrador). Después podrá borrar esta desde aquí.
        </p>
      )}
    </div>
  );
}
