import { Badge } from "@/components/ui";
import { ReiniciarSegundoFactor } from "./user-forms";
import { estadoSegundoFactor } from "@/lib/segundo-factor";

/**
 * Estado del segundo factor de una cuenta, con el botón para reiniciarlo.
 *
 * Reiniciar es la salida cuando alguien pierde el teléfono y tampoco tiene los
 * códigos de respaldo. Administración nunca ve el secreto: solo puede borrarlo
 * para que la persona vuelva a enrolarse.
 */
export function SegundoFactorCelda({
  userId,
  nombre,
  esUnoMismo,
}: {
  userId: number;
  nombre: string;
  esUnoMismo: boolean;
}) {
  const estado = estadoSegundoFactor(userId);

  if (!estado.activo) {
    return (
      <Badge className="border-border-base bg-surface-muted text-fg-muted">
        Sin activar
      </Badge>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <Badge className="border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
        Activa
      </Badge>
      <span className="text-xs text-fg-subtle">
        {[
          estado.totp ? "aplicación" : null,
          estado.llaves ? `${estado.llaves} llave${estado.llaves === 1 ? "" : "s"}` : null,
        ]
          .filter(Boolean)
          .join(" + ")}{" "}
        · {estado.codigosRestantes} códigos de respaldo
      </span>
      {!esUnoMismo && <ReiniciarSegundoFactor userId={userId} nombre={nombre} />}
    </div>
  );
}
