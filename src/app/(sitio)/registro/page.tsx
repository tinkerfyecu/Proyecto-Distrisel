import type { Metadata } from "next";
import Link from "next/link";
import { RegisterForm } from "./register-form";
import { Alert, Card } from "@/components/ui";
import { accesoVerificado } from "@/lib/enlaces";
import { getCotizacion } from "@/lib/data";

export const metadata: Metadata = {
  title: "Solicitar cuenta",
  description:
    "Cree su cuenta de cliente en Distrisel para solicitar cotizaciones de combustible y dar seguimiento a sus despachos.",
  alternates: { canonical: "/registro" },
};

const PASOS = [
  {
    title: "Cree su cuenta",
    text: "Registre los datos de su empresa. La cuenta queda en revisión mientras verificamos la documentación.",
  },
  {
    title: "Envíe la documentación",
    text: "RUC, nombramiento del representante legal, escrituras de constitución e información técnica de su maquinaria y almacenamiento.",
  },
  {
    title: "Permisos habilitantes",
    text: "Incluya los permisos vigentes de su segmento: catastro industrial, permiso de pesca o de tráfico, matrícula de armador.",
  },
  {
    title: "Código de consumo",
    text: "Cumplidos los requisitos, Distrisel solicita a EP PETROECUADOR la asignación de su código de consumo.",
  },
];

export default async function RegistroPage() {
  // Quien viene de su cotización con el código ya verificado se la lleva a la
  // cuenta nueva (registerAction). Se le dice aquí, antes de rellenar nada.
  const enlace = await accesoVerificado("cotizacion");
  const cotizacion = enlace?.cotizacion_id ? getCotizacion(enlace.cotizacion_id) : null;
  return (
    <div className="container-page py-16 sm:py-24">
      <div className="mx-auto grid max-w-5xl gap-10 lg:grid-cols-[1fr_1.15fr]">
        <div>
          <h1 className="text-3xl font-bold sm:text-4xl">
            Solicite su cuenta de cliente
          </h1>
          <p className="mt-3 text-pretty leading-relaxed text-fg-muted">
            Ser cliente de una comercializadora de combustibles requiere un
            proceso de habilitación ante los entes de control. Estos son los
            pasos.
          </p>

          <ol className="mt-8 space-y-5">
            {PASOS.map((p, i) => (
              <li key={p.title} className="flex gap-4">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-600 text-sm font-bold text-white">
                  {i + 1}
                </span>
                <div>
                  <p className="font-semibold">{p.title}</p>
                  <p className="mt-0.5 text-sm leading-relaxed text-fg-muted">
                    {p.text}
                  </p>
                </div>
              </li>
            ))}
          </ol>

          <p className="mt-8 text-sm text-fg-muted">
            ¿Dudas sobre el proceso?{" "}
            <Link
              href="/contacto"
              className="font-semibold text-brand-600 hover:underline dark:text-brand-400"
            >
              Escríbanos
            </Link>{" "}
            o pregunte a nuestro asistente virtual.
          </p>
        </div>

        <Card className="h-fit p-6 sm:p-8">
          <h2 className="text-xl font-bold">Datos de su empresa</h2>
          <p className="mb-6 mt-1 text-sm text-fg-muted">
            Todos los campos son obligatorios salvo el sector.
          </p>

          {cotizacion && !cotizacion.user_id && (
            <div className="mb-6" data-registro-con-cotizacion>
              <Alert tone="info" title={`Su cotización ${cotizacion.code} pasará a esta cuenta`}>
                Con su historial y, si la aceptó, su aceptación. Se completa cuando Distrisel apruebe
                la cuenta; mientras tanto puede seguir usando el enlace privado.
              </Alert>
            </div>
          )}
          <RegisterForm />

          <p className="mt-6 border-t border-border-base pt-5 text-sm text-fg-muted">
            ¿Ya tiene cuenta?{" "}
            <Link
              href="/ingresar"
              className="font-semibold text-brand-600 hover:underline dark:text-brand-400"
            >
              Ingrese aquí
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
}
