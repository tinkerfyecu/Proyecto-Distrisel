"use client";

import { useActionState } from "react";
import { probarConexionWhatsappAction } from "@/app/actions/whatsapp";
import type { AdminState } from "@/app/actions/admin";
import { SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";

const inicial: AdminState = {};

/** Pregunta a Meta por el número y las plantillas, una vez, cuando se pulsa. */
export function ProbarWhatsapp() {
  const [estado, accion] = useActionState(probarConexionWhatsappAction, inicial);
  return (
    <form action={accion} className="mt-3 space-y-2" data-probar-whatsapp>
      <SubmitButton className="btn btn-outline btn-sm" pendingLabel="Preguntando a Meta…">Probar la conexión con Meta</SubmitButton>
      {estado.ok && <Alert tone="success">Meta contesta. El número y las plantillas están arriba, en «WhatsApp».</Alert>}
      {estado.error && <Alert tone="danger">{estado.error}</Alert>}
    </form>
  );
}
