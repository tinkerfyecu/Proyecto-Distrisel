import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { vistaEstado } from "@/lib/estado/vista";

/**
 * Lo que enseña «Estado del sistema», para refrescarlo sin recargar la página.
 * Solo para administración. Está bajo /api, que el middleware no toca: preguntar
 * no renueva la sesión, igual que la campana.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  // Sin sesión, 200 y lo dice el cuerpo, como la campana: un 401 sería un error
  // de consola en cada pestaña que caducó con la pantalla abierta.
  if (!user) return NextResponse.json({ sesion: false }, { headers: { "cache-control": "no-store" } });
  if (user.role !== "admin") return NextResponse.json({ error: "Sin permiso." }, { status: 403 });
  return NextResponse.json(await vistaEstado(), { headers: { "cache-control": "no-store" } });
}
