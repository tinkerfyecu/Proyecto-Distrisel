import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";

/**
 * «Mensajes web» ya no existe: cada mensaje del formulario de contacto es un
 * ticket del canal «Web», con responsable, hilo y respuesta por correo. Quien
 * tenga guardada esta dirección llega a esos tickets.
 */
export default async function MensajesWebPage() {
  await requireRole("admin");
  redirect("/portal/tickets?canal=contacto&filtro=todos");
}
