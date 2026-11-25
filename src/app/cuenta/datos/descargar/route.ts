import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import { exportarDatosDe } from "@/lib/data";

/**
 * Descarga de los datos de quien la pide (LOPDP, arts. 13 y 17): un JSON con
 * todo lo suyo, al momento y sin pasar por nadie. No recibe ningún
 * identificador: lo que se descarga es siempre lo de la sesión, así que no hay
 * número que cambiar para llevarse lo de otro.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Inicie sesión." }, { status: 401 });

  audit({
    actorId: user.id,
    actorName: user.name,
    action: "datos.descargados",
    entity: "user",
    entityId: user.id,
  });
  const fecha = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(exportarDatosDe(user.id), null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="mis-datos-distrisel-${fecha}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
