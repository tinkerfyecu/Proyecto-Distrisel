import { Card } from "@/components/ui";

/**
 * Los códigos de respaldo recién generados. Solo existen en la respuesta que
 * los trajo: en cuanto se recargue la página no hay forma de volver a verlos.
 */
export function CodigosRespaldo({ codigos, aviso }: { codigos: string[]; aviso?: string }) {
  return (
    <Card className="border-2 border-amber-400 p-6 dark:border-amber-500" data-codigos-respaldo>
      <h3 className="text-base font-bold">Códigos de respaldo</h3>
      <p className="mt-1 text-sm text-fg-muted">
        {aviso} Cada uno sirve una sola vez, para entrar cuando no tenga a mano el teléfono ni la
        llave. Imprímalos o guárdelos donde guarda las llaves de la oficina, no en el mismo
        teléfono.
      </p>
      <ul className="mt-4 grid gap-2 font-mono text-sm sm:grid-cols-2">
        {codigos.map((c) => (
          <li key={c} className="rounded-lg border border-border-base bg-bg-elevated px-3 py-2 tracking-widest">
            {c}
          </li>
        ))}
      </ul>
    </Card>
  );
}
