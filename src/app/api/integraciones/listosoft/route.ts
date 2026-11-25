import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { audit, db } from "@/lib/db";
import { guardarClientesExternos } from "@/lib/data";
import { leerClientesListoSoft } from "@/lib/integraciones/listosoft";

/**
 * Por donde Listo Soft avisa de clientes nuevos o cambiados.
 *
 * No hay sesión: quien llama es otro sistema. Lo que demuestra que es Listo
 * Soft es la firma: un HMAC-SHA256 con el secreto compartido
 * LISTOSOFT_WEBHOOK_SECRET de «<marca de tiempo>.<cuerpo>», en la cabecera
 * «x-firma», con la marca —segundos desde 1970— en «x-marca-tiempo». (POR
 * CONFIRMAR con su documentación: los nombres de las cabeceras y el algoritmo
 * pueden ser otros.)
 *
 * La hora va dentro de lo firmado para que un aviso capturado no sirva para
 * siempre: pasados cinco minutos se rechaza. Y cada firma aceptada se recuerda,
 * así que repetir el mismo aviso dentro de esos cinco minutos tampoco sirve.
 * Sin secreto configurado, la ruta no existe.
 *
 * Lo recibido no toca ninguna cuenta: se guarda aparte para que administración
 * lo revise en Integraciones.
 */
export const dynamic = "force-dynamic";

const TOPE_BYTES = 1_000_000;
/** Cuánto puede tardar un aviso en llegar, o desfasarse los relojes. */
const VENTANA_SEGUNDOS = 300;

function firmaValida(marca: string, cuerpo: string, firma: string | null, secreto: string): boolean {
  if (!firma) return false;
  const esperada = createHmac("sha256", secreto).update(`${marca}.${cuerpo}`).digest("hex");
  const a = Buffer.from(esperada);
  const b = Buffer.from(firma.trim().toLowerCase().replace(/^sha256=/, ""));
  // Comparación de tiempo constante: si no, se podría adivinar la firma letra a letra.
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const secreto = process.env.LISTOSOFT_WEBHOOK_SECRET?.trim();
  if (!secreto) return NextResponse.json({ error: "No encontrado." }, { status: 404 });

  const cuerpo = await request.text();
  if (cuerpo.length > TOPE_BYTES) return NextResponse.json({ error: "Demasiado grande." }, { status: 413 });

  const marca = request.headers.get("x-marca-tiempo") ?? "";
  const firma = request.headers.get("x-firma");
  if (!/^\d{9,11}$/.test(marca) || !firmaValida(marca, cuerpo, firma, secreto)) {
    return NextResponse.json({ error: "Firma inválida." }, { status: 401 });
  }
  if (Math.abs(Date.now() / 1000 - Number(marca)) > VENTANA_SEGUNDOS) {
    return NextResponse.json({ error: "Aviso caducado." }, { status: 401 });
  }
  // Un aviso ya aceptado no se acepta otra vez: quien lo haya capturado por el
  // camino no puede repetirlo.
  db.prepare("DELETE FROM avisos_recibidos WHERE recibido < datetime('now', '-1 day')").run();
  const nuevo = db
    .prepare("INSERT OR IGNORE INTO avisos_recibidos (firma) VALUES (?)")
    .run(String(firma).trim().toLowerCase().replace(/^sha256=/, "")).changes;
  if (!nuevo) return NextResponse.json({ error: "Aviso repetido." }, { status: 409 });

  let datos: unknown;
  try {
    datos = JSON.parse(cuerpo);
  } catch {
    return NextResponse.json({ error: "El cuerpo no es JSON." }, { status: 400 });
  }
  const clientes = leerClientesListoSoft(datos);
  const n = guardarClientesExternos("listosoft", clientes);
  audit({
    actorName: "Listo Soft",
    action: "integracion.clientes_recibidos",
    entity: "integracion",
    detail: `${n} clientes`,
  });
  return NextResponse.json({ recibidos: n });
}
