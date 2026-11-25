import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { createTicketFromChat } from "@/lib/tickets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Derivación manual: el botón «Hablar con un ejecutivo» del widget.
 * Funciona aunque el asistente con IA esté desactivado o sin clave de API.
 */

const bodySchema = z.object({
  conversationId: z.string().max(64).optional(),
  nombre: z.string().trim().min(2).max(120).optional(),
  correo: z.string().trim().email().max(160).optional(),
  mensaje: z.string().trim().max(2000).optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(4000),
      }),
    )
    .max(30)
    .optional(),
});

export async function POST(request: Request) {
  let parsed;
  try {
    parsed = bodySchema.parse(await request.json());
  } catch {
    return NextResponse.json(
      { error: "Revise los datos enviados." },
      { status: 400 },
    );
  }

  const user = await getCurrentUser();

  if (!user && (!parsed.nombre || !parsed.correo)) {
    return NextResponse.json(
      { error: "Necesitamos su nombre y su correo para poder responderle." },
      { status: 400 },
    );
  }

  // La conversación puede no existir todavía si la persona pulsa el botón
  // antes de escribir nada.
  let conversationId: number;
  // Una conversación de otra cuenta no se usa: su transcripción iría al ticket.
  const existing = parsed.conversationId
    ? (db
        .prepare(
          "SELECT id FROM chat_conversations WHERE public_id = ? AND (user_id IS NULL OR user_id = ?)",
        )
        .get(parsed.conversationId, user?.id ?? null) as { id: number } | undefined)
    : undefined;

  if (existing) {
    conversationId = existing.id;
  } else {
    const info = db
      .prepare("INSERT INTO chat_conversations (public_id, user_id) VALUES (?, ?)")
      .run(crypto.randomUUID(), user?.id ?? null);
    conversationId = Number(info.lastInsertRowid);
  }

  // La transcripción que lee el ejecutivo sale de la base, no de lo que manda
  // el navegador: si no, alguien podría poner en boca de la asistente un precio
  // o una promesa que nunca hizo, y el ticket la daría por buena.
  const guardados = db
    .prepare("SELECT role, content FROM chat_messages WHERE conversation_id = ? ORDER BY id")
    .all(conversationId) as { role: "user" | "assistant"; content: string }[];
  const transcript = guardados
    .map((m) => `${m.role === "user" ? "Cliente" : "Asistente"}: ${m.content}`)
    .join("\n");

  const firstQuestion = guardados.find((m) => m.role === "user");
  const subject =
    parsed.mensaje?.slice(0, 90) ||
    firstQuestion?.content.slice(0, 90) ||
    "Solicitud de contacto desde el asistente virtual";

  try {
    const ticket = createTicketFromChat({
      conversationId,
      user,
      asunto: subject,
      detalle:
        parsed.mensaje ||
        "La persona solicitó hablar directamente con un ejecutivo desde el asistente virtual.",
      categoria: "General",
      prioridad: "media",
      nombre: parsed.nombre,
      correo: parsed.correo,
      transcript: transcript || "(Sin conversación previa)",
    });

    return NextResponse.json({ code: ticket.code });
  } catch (error) {
    console.error("No se pudo derivar la conversación:", error);
    return NextResponse.json(
      { error: "No se pudo crear la solicitud. Inténtelo de nuevo." },
      { status: 500 },
    );
  }
}
