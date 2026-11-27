import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { getSettings } from "@/lib/db";
import { CHAT_MODEL, hasApiKey } from "@/lib/ai";
import { SettingsForm } from "./settings-form";

const AJUSTES_POR_DEFECTO: Record<string, string> = {
  cotizacion_dias_validez: "3",
  cotizacion_horas_respuesta: "24",
  enlace_cotizacion_dias: "30",
  seguimiento_dias_tras_entrega: "7",
  seguimiento_pin_obligatorio: "1",
  codigo_minutos: "10",
};
import { Alert, Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Ajustes" };

export default async function AjustesPage() {
  await requireRole("admin");
  // Los ajustes de cotizaciones tienen valor por defecto aunque nadie los haya
  // guardado todavía: se enseñan con él, para no guardar un campo vacío.
  const settings = { ...AJUSTES_POR_DEFECTO, ...getSettings() };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Ajustes de la plataforma"
        description="Datos de la empresa, contacto y comportamiento del asistente virtual."
      />

      <div className="mb-6">
        <Alert tone={hasApiKey() ? "info" : "warn"} title="Asistente con IA">
          {hasApiKey() ? (
            <>
              Conectado a Gemini, de Google, con el modelo{" "}
              <code className="font-mono">{CHAT_MODEL}</code>. Cámbielo con la
              variable de entorno <code className="font-mono">GEMINI_MODEL</code>.
            </>
          ) : (
            <>
              No hay clave de API configurada. Defina{" "}
              <code className="font-mono">GEMINI_API_KEY</code> (Google AI
              Studio, de un proyecto con facturación activa) en el{" "}
              <code className="font-mono">.env</code> del servidor para habilitar
              las respuestas generadas con IA. Mientras tanto, el asistente
              responde con las preguntas frecuentes.
            </>
          )}
        </Alert>
      </div>

      <Card className="p-6 sm:p-8">
        <SettingsForm settings={settings} />
      </Card>
    </div>
  );
}
