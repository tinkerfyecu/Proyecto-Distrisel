"use server";

import { z } from "zod";
import { crearTicketContacto } from "@/lib/tickets";
import { registrarConsentimiento } from "@/lib/data";
import { cuotaPorRed, direccionCliente } from "@/lib/intentos";

export interface ContactState {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
}

const schema = z.object({
  name: z.string().trim().min(3, "Escriba su nombre.").max(120),
  email: z.string().trim().email("Ingrese un correo válido.").max(160),
  phone: z.string().trim().max(40).optional(),
  company: z.string().trim().max(160).optional(),
  message: z
    .string()
    .trim()
    .min(15, "Cuéntenos un poco más, al menos 15 caracteres.")
    .max(1000, "El mensaje no puede superar los 1000 caracteres."),
  // Campo trampa: los formularios legítimos lo dejan vacío.
  website: z.string().max(0).optional(),
  // Consentimiento expreso para responder (LOPDP, art. 8).
  aceptaPolitica: z.literal("1", {
    error: "Para responderle necesitamos su autorización para usar estos datos.",
  }),
});

export async function contactAction(
  _prev: ContactState,
  formData: FormData,
): Promise<ContactState> {
  const parsed = schema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    phone: formData.get("phone") ?? undefined,
    company: formData.get("company") ?? undefined,
    message: formData.get("message"),
    website: formData.get("website") ?? undefined,
    aceptaPolitica: formData.get("aceptaPolitica") ?? undefined,
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]);
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    // El campo trampa no se muestra, así que se responde como éxito.
    if (fieldErrors.website) return { ok: true };
    return { fieldErrors };
  }

  const cuota = cuotaPorRed("contacto", await direccionCliente(), 20);
  if (cuota) return { error: cuota };

  const data = parsed.data;

  try {
    // Un mensaje de la web es un ticket más, en la misma cola que los demás
    // canales: antes iba a una bandeja aparte que nadie respondía desde aquí.
    crearTicketContacto({
      nombre: data.name,
      correo: data.email,
      telefono: data.phone || null,
      empresa: data.company || null,
      mensaje: data.message,
    });

    registrarConsentimiento({ correo: data.email, finalidad: "contacto", otorgado: true });


    return { ok: true };
  } catch (error) {
    console.error("No se pudo guardar el mensaje de contacto:", error);
    return {
      error:
        "No pudimos registrar su mensaje. Inténtelo nuevamente o llámenos al (04) 244 0380.",
    };
  }
}
