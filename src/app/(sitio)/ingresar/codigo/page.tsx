import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CodigoForm } from "./codigo-form";
import { LlaveIngreso } from "./llave-ingreso";
import { estadoSegundoFactor } from "@/lib/segundo-factor";
import { Card } from "@/components/ui";
import { SEGUNDO_FACTOR_COOKIE, verificarPendiente } from "@/lib/session";

export const metadata: Metadata = {
  title: "Código de verificación",
  robots: { index: false, follow: false },
  alternates: { canonical: "/ingresar/codigo" },
};

export default async function CodigoPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;

  // Sin el vale a medio camino no hay nada que verificar: quien llegue aquí de
  // frente vuelve al principio en lugar de ver un formulario que no haría nada.
  const store = await cookies();
  const pendiente = await verificarPendiente(store.get(SEGUNDO_FACTOR_COOKIE)?.value);
  if (!pendiente) redirect("/ingresar");

  const metodos = estadoSegundoFactor(pendiente.uid);
  const conLlave = metodos.llaves > 0;

  return (
    <div className="container-page py-16 sm:py-24">
      <Card className="mx-auto max-w-md p-6 sm:p-8">
        <h1 className="text-xl font-bold">Verificación en dos pasos</h1>
        <p className="mb-6 mt-1 text-sm text-fg-muted">
          {conLlave && metodos.totp
            ? "Use su llave de acceso, o escriba el código de seis dígitos de su aplicación de autenticación."
            : conLlave
              ? "Use su llave de acceso: su teléfono o su equipo le pedirá la huella, el rostro o el PIN."
              : "Abra su aplicación de autenticación y escriba el código de seis dígitos que muestra para Distrisel."}
        </p>

        {conLlave && <LlaveIngreso next={next} principal />}

        {conLlave && (
          <p className="my-5 flex items-center gap-3 text-xs uppercase tracking-wider text-fg-subtle">
            <span className="h-px flex-1 bg-[color:var(--border)]" />
            {metodos.totp ? "o con el código" : "o con un código de respaldo"}
            <span className="h-px flex-1 bg-[color:var(--border)]" />
          </p>
        )}

        <CodigoForm next={next} soloRespaldo={!metodos.totp} />

        <p className="mt-6 border-t border-border-base pt-5 text-xs leading-relaxed text-fg-muted">
          ¿Perdió el teléfono o la llave? Escriba en su lugar uno de los códigos de
          respaldo que guardó al activar la verificación. Si tampoco los tiene,
          comuníquese con el administrador de su empresa para que reinicie la
          verificación de su cuenta.
        </p>
      </Card>
    </div>
  );
}
