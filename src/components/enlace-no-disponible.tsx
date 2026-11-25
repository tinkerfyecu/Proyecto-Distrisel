import Link from "next/link";
import { getSettings } from "@/lib/db";
import { telHref } from "@/lib/format";
import { Card } from "@/components/ui";
import { RenovarEnlace } from "@/components/renovar-enlace";

/**
 * Lo que se ve con un enlace que no existe, se revocó, venció o cuya
 * cotización ya se borró. Es la misma página en los cuatro casos: no dice cuál
 * es, y por tanto no confirma que un token haya existido.
 */
export function EnlaceNoDisponible({ tipo, token }: { tipo: "cotizacion" | "seguimiento"; token?: string }) {
  const s = getSettings();
  return (
    <Card className="mx-auto max-w-lg p-7 text-center" data-enlace-no-disponible>
      <h1 className="text-xl font-bold">Este enlace no está disponible</h1>
      <p className="mt-3 text-sm leading-relaxed text-fg-muted">
        Puede haber vencido o haberse sustituido por uno nuevo.{" "}
        {tipo === "cotizacion"
          ? "Si necesita su cotización, llámenos o haga una solicitud nueva."
          : "Pídale un enlace nuevo a quien se lo compartió."}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <a href={telHref(s.phone_pbx)} className="btn btn-outline btn-sm">
          Llamar a Distrisel
        </a>
        {tipo === "cotizacion" && (
          <Link href="/solicitar-cotizacion" className="btn btn-primary btn-sm">
            Nueva solicitud
          </Link>
        )}
      </div>
      {/* Un enlace de cotización que venció se puede renovar: el nuevo va al
          correo con el que se pidió, no a quien lo pide aquí. */}
      {tipo === "cotizacion" && token && <RenovarEnlace token={token} />}
    </Card>
  );
}
