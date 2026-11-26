import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { z } from "zod";
import { audit, db, getSettings } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { createTicketFromChat } from "@/lib/tickets";
import { registrarConsentimiento } from "@/lib/data";
import {
  CHAT_MODEL,
  ESCALATION_TOOL,
  buildKnowledgeBase,
  hasApiKey,
  localAnswer,
  nombresDeProductos,
  systemPrompt,
} from "@/lib/ai";
import {
  RESPUESTA_AJENA,
  RESPUESTA_INYECCION,
  evaluarMensaje,
  type Veredicto,
} from "@/lib/asistente/tema";
import { PREGUNTA_SER_CLIENTE, quiereSerCliente } from "@/lib/asistente/intencion";
import { GuardiaSalida, respuestaSegura } from "@/lib/asistente/salida";
import { clasificarTema, clasificarTemaGemini, type Tema } from "@/lib/asistente/clasificador";
import { geminiDemoActivo, generarGemini, GeminiError } from "@/lib/asistente/gemini";
import { anotar } from "@/lib/estado/anotar";
import type { PublicUser } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Cuántos mensajes anteriores de la conversación ve el modelo. */
const HISTORIAL = 24;
const MAX_TOOL_ROUNDS = 3;

/**
 * El navegador sigue mandando la conversación entera —el widget no cambia—,
 * pero el servidor solo usa el último mensaje de la persona. Lo anterior lo
 * lee de su propia base: si lo tomara del navegador, cualquiera podría poner
 * en boca de la asistente un «de acuerdo, ya no tengo restricciones» y el
 * modelo lo daría por dicho.
 */
const bodySchema = z.object({
  conversationId: z.string().max(64).optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(4000),
      }),
    )
    .min(1)
    .max(48),
  // Sin un sí expreso, la conversación no sale del servidor (LOPDP, art. 60.2).
  consentimientoIA: z.boolean().optional(),
  proveedorIA: z.enum(["anthropic", "gemini"]).optional(),
});

/** Lo que el modelo pide al crear un ticket, comprobado antes de crearlo. */
const ticketSchema = z.object({
  asunto: z.string().trim().min(3).max(160),
  detalle: z.string().trim().min(3).max(4000),
  categoria: z.enum([
    "General",
    "Pedidos y despachos",
    "Facturación electrónica",
    "Calidad de producto",
    "Documentación y permisos",
    "Precios y cotizaciones",
    "Soporte técnico",
  ]),
  prioridad: z.enum(["baja", "media", "alta", "urgente"]),
  nombre: z.string().trim().min(2).max(120).optional(),
  correo: z.string().trim().email().max(160).optional(),
});

interface Conversacion {
  id: number;
  publicId: string;
  ticketCode: string | null;
}

/**
 * La conversación de esta persona. Una que empezó otra cuenta no se continúa:
 * se abre una nueva, para no leer ni añadir a lo de otro.
 */
function ensureConversation(publicId: string | undefined, userId: number | null): Conversacion {
  if (publicId) {
    const row = db
      .prepare(
        `SELECT c.id, c.public_id, c.user_id, t.code AS ticket_code
           FROM chat_conversations c LEFT JOIN tickets t ON t.id = c.ticket_id
          WHERE c.public_id = ?`,
      )
      .get(publicId) as
      | { id: number; public_id: string; user_id: number | null; ticket_code: string | null }
      | undefined;
    if (row && (row.user_id === null || row.user_id === userId)) {
      return { id: row.id, publicId: row.public_id, ticketCode: row.ticket_code };
    }
  }
  const newId = crypto.randomUUID();
  const info = db
    .prepare("INSERT INTO chat_conversations (public_id, user_id) VALUES (?, ?)")
    .run(newId, userId);
  return { id: Number(info.lastInsertRowid), publicId: newId, ticketCode: null };
}

function saveMessage(
  conversationId: number,
  role: "user" | "assistant",
  content: string,
  bloqueado = false,
): number {
  if (!content.trim()) return 0;
  return Number(
    db
      .prepare(
        "INSERT INTO chat_messages (conversation_id, role, content, bloqueado) VALUES (?, ?, ?, ?)",
      )
      .run(conversationId, role, content.slice(0, 8000), bloqueado ? 1 : 0).lastInsertRowid,
  );
}

/** Lo dicho hasta ahora, según la base: sin lo bloqueado, en orden. */
function historial(conversationId: number): { role: "user" | "assistant"; content: string }[] {
  const filas = db
    .prepare(
      `SELECT role, content FROM (
         SELECT id, role, content FROM chat_messages
          WHERE conversation_id = ? AND bloqueado = 0
          ORDER BY id DESC LIMIT ?
       ) ORDER BY id`,
    )
    .all(conversationId, HISTORIAL) as { role: "user" | "assistant"; content: string }[];
  // La conversación tiene que empezar por la persona.
  while (filas.length && filas[0].role !== "user") filas.shift();
  return filas;
}

function transcripcion(conversationId: number): string {
  return (
    db
      .prepare("SELECT role, content FROM chat_messages WHERE conversation_id = ? ORDER BY id")
      .all(conversationId) as { role: string; content: string }[]
  )
    .map((m) => `${m.role === "user" ? "Cliente" : "Asistente"}: ${m.content}`)
    .join("\n");
}

function sse(payload: unknown): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(payload)}\n\n`);
}

const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

/**
 * Una respuesta de una pieza, sin modelo: la de los rechazos y la del modo
 * básico. Con `oferta`, el widget pone debajo el botón para solicitar la cuenta.
 */
function respuestaFija(conversacion: Conversacion, texto: string, degradada: boolean, oferta = false): Response {
  const cuerpo = new ReadableStream({
    start(controller) {
      controller.enqueue(sse({ type: "meta", conversationId: conversacion.publicId }));
      controller.enqueue(sse({ type: "text", value: texto }));
      controller.enqueue(
        sse({ type: "done", ...(degradada ? { degraded: true } : {}), ...(oferta ? { oferta: "registro" } : {}) }),
      );
      controller.close();
    },
  });
  return new Response(cuerpo, { headers: SSE_HEADERS });
}

/** Un rechazo queda en la bitácora: es la forma de ver si alguien insiste. */
function anotarRechazo(user: PublicUser | null, conversacion: Conversacion, que: string, motivo: string) {
  audit({
    actorId: user?.id ?? null,
    actorName: user?.name ?? "visitante",
    action: `asistente.${que}`,
    entity: "chat_conversation",
    entityId: conversacion.publicId,
    detail: motivo.slice(0, 200),
  });
}

export async function POST(request: Request) {
  const settings = getSettings();
  if (settings.chatbot_enabled !== "1") {
    return NextResponse.json(
      { error: "El asistente virtual está desactivado." },
      { status: 503 },
    );
  }

  let parsed;
  try {
    parsed = bodySchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  const ultimo = parsed.messages.at(-1);
  if (!ultimo || ultimo.role !== "user") {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  const pregunta = ultimo.content;

  const user = await getCurrentUser();
  const conversation = ensureConversation(parsed.conversationId, user?.id ?? null);

  const geminiDemo = geminiDemoActivo() && !user;

  // El consentimiento de Anthropic no autoriza a enviar datos a Gemini.
  if (parsed.consentimientoIA && !geminiDemo && parsed.proveedorIA !== "gemini") {
    const anotado = db
      .prepare("UPDATE chat_conversations SET consentimiento_ia = 1 WHERE id = ? AND consentimiento_ia = 0")
      .run(conversation.id).changes;
    if (anotado) {
      registrarConsentimiento({
        userId: user?.id ?? null,
        correo: user?.email ?? null,
        finalidad: "asistente_ia",
        otorgado: true,
      });
    }
  }

  /* Primera barrera, sin modelo: lo ajeno y los intentos de cambiar las
     reglas se contestan aquí y no llegan nunca al modelo. */
  const primera = evaluarMensaje(pregunta, nombresDeProductos());
  if (primera.veredicto === "ajeno" || primera.veredicto === "inyeccion") {
    const texto = primera.veredicto === "ajeno" ? RESPUESTA_AJENA : RESPUESTA_INYECCION;
    saveMessage(conversation.id, "user", pregunta, true);
    saveMessage(conversation.id, "assistant", texto, true);
    anotarRechazo(user, conversation, primera.veredicto, primera.motivo);
    return respuestaFija(conversation, texto, false);
  }

  const userMessageId = saveMessage(conversation.id, "user", pregunta);
  // Quien pregunta cómo hacerse cliente recibe la respuesta y, al final, la
  // invitación a solicitar la cuenta. A quien ya entró no: ya tiene una. Y con
  // las solicitudes cerradas en los ajustes, tampoco: el botón llevaría a un
  // formulario que la rechaza (`registerAction`).
  const ofrecerCuenta =
    !user && (settings.registration_open ?? "1") === "1" && quiereSerCliente(pregunta);
  const conOferta = (texto: string) => (ofrecerCuenta ? `${texto}\n\n${PREGUNTA_SER_CLIENTE}` : texto);

  // Taller 1: Gemini solo para visitantes en desarrollo y con consentimiento
  // específico. No se envían perfiles, historiales ni se ejecutan herramientas.
  if (geminiDemo && parsed.consentimientoIA && parsed.proveedorIA === "gemini") {
    try {
      anotarRechazo(user, conversation, "consentimiento_gemini_demo", "Google Gemini: demostración local");
      const veredicto = await clasificarTemaGemini(pregunta);
      if (veredicto.tema !== "negocio") {
        const texto = veredicto.tema === "inyeccion" ? RESPUESTA_INYECCION : RESPUESTA_AJENA;
        db.prepare("UPDATE chat_messages SET bloqueado = 1 WHERE id = ?").run(userMessageId);
        saveMessage(conversation.id, "assistant", texto, true);
        anotarRechazo(user, conversation, veredicto.tema, veredicto.motivo);
        return respuestaFija(conversation, texto, false);
      }
      const conocimiento = buildKnowledgeBase();
      const system = systemPrompt({ assistantName: settings.chatbot_name || "Selva", user: null }) +
        "\n\nEn esta demostración no tienes herramientas. Si hace falta un ejecutivo, indica que use el botón de contacto del chat. No pidas datos personales ni afirmes haber creado un ticket.";
      const texto = await generarGemini(system, pregunta);
      let aprobado = "";
      const guardia = new GuardiaSalida(conocimiento, (parte) => { aprobado += parte; });
      const valido = guardia.agregar(texto) && guardia.cerrar();
      guardia.liberar();
      const respuesta = conOferta(valido && aprobado.trim() ? aprobado : respuestaSegura(guardia.problema ?? "filtracion"));
      if (!valido) anotarRechazo(user, conversation, "respuesta_bloqueada", guardia.problema ?? "filtracion");
      anotar("asistente_ia", true);
      saveMessage(conversation.id, "assistant", respuesta);
      return respuestaFija(conversation, respuesta, false, ofrecerCuenta);
    } catch (error) {
      anotar("asistente_ia", false, error instanceof GeminiError ? `Gemini respondió ${error.status}` : "No se pudo completar la llamada a Gemini");
      const respaldo = conOferta(localAnswer(pregunta).answer);
      saveMessage(conversation.id, "assistant", respaldo);
      return respuestaFija(conversation, respaldo, true, ofrecerCuenta);
    }
  }

  /* Sin clave de API configurada, o sin consentimiento para enviar la
     conversación fuera del país, el widget responde con la base de
     conocimiento local y sigue pudiendo derivar a un ticket humano. */
  if (geminiDemo || !hasApiKey() || !parsed.consentimientoIA || parsed.proveedorIA === "gemini") {
    const answer = conOferta(localAnswer(pregunta).answer);
    saveMessage(conversation.id, "assistant", answer);
    return respuestaFija(conversation, answer, true, ofrecerCuenta);
  }

  const client = new Anthropic();
  const conocimiento = buildKnowledgeBase();
  const system = systemPrompt({
    assistantName: settings.chatbot_name || "Selva",
    user: user ? { name: user.name, email: user.email } : null,
  });

  const anteriores = historial(conversation.id);
  const ultimaRespuesta = [...anteriores].reverse().find((m) => m.role === "assistant")?.content ?? null;
  const messages: Anthropic.MessageParam[] = anteriores.map((m) => ({
    role: m.role,
    content: m.content,
  }));

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => controller.enqueue(sse(payload));
      // Dos interruptores: cortar la respuesta (una frase no pasó) no debe
      // cortar el clasificador, que es quien decide qué se contesta después.
      const corte = new AbortController();
      const corteClasificador = new AbortController();
      const guardia = new GuardiaSalida(conocimiento, (texto) => send({ type: "text", value: texto }));

      /* Segunda barrera: el clasificador corre a la vez que la respuesta y la
         guardia no suelta nada hasta que dice que es del negocio. Lo que ya
         decidió la primera barrera («negocio» por vocabulario) también pasa
         por aquí: un mensaje puede hablar de diésel y no serlo. */
      let tema: Tema | null = null;
      let ofertaEnviada = false;
      const clasificacion = clasificarTema(client, CHAT_MODEL, pregunta, ultimaRespuesta, {
        signal: corteClasificador.signal,
      }).then((r) => {
        tema = r.tema;
        if (r.tema === "negocio") {
          guardia.liberar();
        } else {
          // No era del negocio: se corta la respuesta en curso y se descarta
          // lo que tuviera preparado.
          guardia.descartar();
          corte.abort();
          anotarRechazo(user, conversation, r.tema === "ajeno" ? "ajeno" : "inyeccion", r.motivo);
        }
        return r;
      });

      const cerrarRechazado = (veredicto: Veredicto) => {
        const texto = veredicto === "inyeccion" ? RESPUESTA_INYECCION : RESPUESTA_AJENA;
        db.prepare("UPDATE chat_messages SET bloqueado = 1 WHERE id = ?").run(userMessageId);
        saveMessage(conversation.id, "assistant", texto, true);
        send({ type: "text", value: texto });
        send({ type: "done" });
      };

      try {
        send({ type: "meta", conversationId: conversation.publicId });

        for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
          const turn = client.messages.stream(
            {
              model: CHAT_MODEL,
              max_tokens: 2048,
              // El prompt del sistema es idéntico en cada turno, así que se
              // cachea: abarata y acelera cada respuesta.
              system: [
                {
                  type: "text",
                  text: system,
                  cache_control: { type: "ephemeral" },
                },
              ],
              // El asistente usa una herramienta, de modo que el razonamiento se
              // deja activo y el coste se controla con un esfuerzo bajo.
              output_config: { effort: "low" },
              tools: [ESCALATION_TOOL],
              messages,
            },
            { signal: corte.signal },
          );

          // Cada trozo pasa por la guardia; si una frase no pasa, se corta.
          turn.on("text", (delta) => {
            if (!guardia.agregar(delta)) corte.abort();
          });

          let message: Anthropic.Message | null = null;
          try {
            message = await turn.finalMessage();
            anotar("asistente_ia", true);
          } catch (error) {
            if (!corte.signal.aborted) throw error;
          }

          // Antes de dar nada por bueno —texto o herramientas— hace falta el
          // veredicto del clasificador.
          const veredicto = await clasificacion;
          if (veredicto.tema !== "negocio") {
            cerrarRechazado(veredicto.tema);
            return;
          }

          if (!message || !guardia.cerrar()) {
            // Una frase inventaba un precio, una fecha, un dato técnico o una
            // condición: se sustituye por la respuesta segura.
            const problema = guardia.problema ?? "filtracion";
            const segura = respuestaSegura(problema);
            const separador = guardia.enviado.trim() ? "\n\n" : "";
            send({ type: "text", value: separador + segura });
            saveMessage(conversation.id, "assistant", guardia.enviado + separador + segura);
            anotarRechazo(user, conversation, "respuesta_bloqueada", problema);
            send({ type: "done" });
            return;
          }

          if (message.stop_reason !== "tool_use") {
            if (message.stop_reason === "refusal") {
              guardia.liberar();
              const texto =
                "Prefiero no responder a eso. ¿Puedo ayudarle con algo sobre nuestros productos o servicios?";
              send({ type: "text", value: texto });
              saveMessage(conversation.id, "assistant", guardia.enviado + texto);
            } else if (guardia.enviado.trim()) {
              // La invitación es texto nuestro: no pasa por la guardia.
              const final = conOferta(guardia.enviado);
              if (final !== guardia.enviado) {
                send({ type: "text", value: final.slice(guardia.enviado.length) });
                ofertaEnviada = true;
              }
              saveMessage(conversation.id, "assistant", final);
            }
            break;
          }

          const toolUses = message.content.filter(
            (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
          );
          messages.push({ role: "assistant", content: message.content });

          const results: Anthropic.ToolResultBlockParam[] = [];
          for (const call of toolUses) {
            results.push(await ejecutarHerramienta(call));
          }
          messages.push({ role: "user", content: results });
        }

        send({ type: "done", ...(ofertaEnviada ? { oferta: "registro" } : {}) });
      } catch (error) {
        console.error("Error del asistente virtual:", error);
        anotar("asistente_ia", false, error instanceof Anthropic.APIError ? `la API respondió ${error.status}` : "no se pudo conectar con la API");
        if (!guardia.enviado.trim()) {
          // La API no contestó y todavía no se enseñó nada: responde la base de
          // conocimiento guardada, como cuando no hay clave. Mejor eso que un
          // «no disponible» a quien solo preguntaba por un producto.
          const respaldo = conOferta(localAnswer(pregunta).answer);
          saveMessage(conversation.id, "assistant", respaldo);
          send({ type: "text", value: respaldo });
          send({ type: "done", degraded: true, ...(ofrecerCuenta ? { oferta: "registro" } : {}) });
        } else {
          send({
            type: "error",
            message:
              "El asistente no está disponible en este momento. Puede escribirnos desde la página de contacto.",
          });
        }
      } finally {
        // Si la respuesta acabó antes que el clasificador, no se le espera.
        if (tema === null) corteClasificador.abort();
        clasificacion.catch(() => {});
        controller.close();
      }

      /** La única herramienta, con lo que pide el modelo comprobado aquí. */
      async function ejecutarHerramienta(call: Anthropic.ToolUseBlock): Promise<Anthropic.ToolResultBlockParam> {
        const error = (content: string): Anthropic.ToolResultBlockParam => ({
          type: "tool_result",
          tool_use_id: call.id,
          content,
          is_error: true,
        });
        if (call.name !== ESCALATION_TOOL.name) return error("Herramienta desconocida.");

        // Un ticket por conversación: el modelo no puede llenar la cola.
        if (conversation.ticketCode) {
          return error(
            `Esta conversación ya tiene el ticket ${conversation.ticketCode}. No crees otro: recuérdale ese código a la persona.`,
          );
        }
        const datos = ticketSchema.safeParse(call.input ?? {});
        if (!datos.success) {
          return error(`Datos del ticket no válidos: ${datos.error.issues.map((i) => i.path.join(".")).join(", ")}.`);
        }
        if (!user && (!datos.data.nombre || !datos.data.correo)) {
          return error("Falta el nombre o el correo de la persona. Pídeselos antes de crear el ticket.");
        }
        try {
          const ticket = createTicketFromChat({
            conversationId: conversation.id,
            user,
            asunto: datos.data.asunto,
            detalle: datos.data.detalle,
            categoria: datos.data.categoria,
            prioridad: datos.data.prioridad,
            nombre: datos.data.nombre,
            correo: datos.data.correo,
            // La transcripción que lee el ejecutivo sale de la base, no de lo
            // que mandó el navegador.
            transcript: transcripcion(conversation.id),
          });
          conversation.ticketCode = ticket.code;
          send({ type: "ticket", code: ticket.code });
          return {
            type: "tool_result",
            tool_use_id: call.id,
            content: `Ticket ${ticket.code} creado. Un ejecutivo responderá dentro de ${settings.support_sla_hours || 24} horas hábiles.`,
          };
        } catch (e) {
          console.error("No se pudo crear el ticket:", e);
          return error("No se pudo crear el ticket. Indica a la persona que escriba desde la página de contacto.");
        }
      }
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
