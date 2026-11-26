import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { vigilarSiToca } from "@/lib/estado/vigilancia";

/**
 * La comprobación de salud: la piden Docker cada medio minuto y el vigía cada
 * minuto. Contesta solo si la plataforma está viva y su base responde —nada
 * más: la ve cualquiera— y, de paso, lanza la pasada del estado del sistema,
 * que como mucho corre una vez por minuto pregunte quien pregunte.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  let ok = true;
  try {
    db.prepare("SELECT 1").get();
  } catch {
    ok = false;
  }
  // Sin esperarla: la comprobación tiene que contestar enseguida.
  if (ok) void vigilarSiToca().catch(() => {});
  return NextResponse.json({ ok }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
