import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "./auth";
import { ahoraEnSegundos } from "./session";

/**
 * Confirmar la identidad antes de lo que no tiene vuelta atrás.
 *
 * Una sesión de administración abierta en un equipo que alguien dejó sin
 * bloquear —o un vale robado— bastaba para darse rol de administrador, quitar
 * el segundo factor a otro o restablecerle la contraseña. Ahora esas acciones
 * piden haber escrito la contraseña hace poco: al entrar, o en /confirmar.
 * Quien lo hizo hace menos de un cuarto de hora no nota nada.
 */
export const MINUTOS_IDENTIDAD = 15;

export async function identidadReciente(): Promise<boolean> {
  const s = await getSession();
  if (!s) return false;
  const ultima = Math.max(s.ini ?? 0, s.conf ?? 0);
  return ahoraEnSegundos() - ultima <= MINUTOS_IDENTIDAD * 60;
}

/**
 * La llaman las acciones delicadas justo después de comprobar el rol. Si hace
 * falta confirmar, lleva a /confirmar y de vuelta a la página desde la que se
 * pulsó; la acción no se ejecuta.
 */
export async function exigirIdentidadReciente(): Promise<void> {
  if (await identidadReciente()) return;
  const h = await headers();
  let volver = "/";
  try {
    // Solo una ruta de este mismo sitio: la cabecera la manda el navegador,
    // pero si viniera de otro dominio no se sigue.
    const ref = new URL(h.get("referer") ?? "");
    if (ref.host === h.get("host")) volver = ref.pathname + ref.search;
  } catch {
    /* sin cabecera, se vuelve al inicio */
  }
  redirect(`/confirmar?next=${encodeURIComponent(volver)}`);
}
