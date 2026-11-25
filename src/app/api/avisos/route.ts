import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { contarCola, notificacionesDe, pendientesMesa, sinLeer } from "@/lib/data";

/**
 * Lo que enseña la campana, para que se actualice sin recargar la página.
 *
 * La campana lo pide cada medio minuto. Esta ruta está bajo /api, que el
 * middleware no toca, así que preguntar no renueva la sesión: una pestaña
 * abierta sin nadie delante caduca igual a los minutos de inactividad. Si la
 * campana contara como actividad, la sesión no caducaría nunca.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  // Sin sesión se contesta 200 y lo dice el cuerpo: un 401 lo apunta el
  // navegador como error de consola en cada pestaña que caducó con la campana
  // abierta. La campana, al leerlo, deja de preguntar.
  if (!user) return NextResponse.json({ sesion: false }, { headers: { "cache-control": "no-store" } });

  const personal = user.role === "employee" || user.role === "admin";
  const recientes = notificacionesDe(user.id, 8).map((n) => ({
    id: n.id,
    evento: n.evento,
    titulo: n.titulo,
    cuerpo: n.cuerpo,
    enlace: n.enlace,
    leida: Boolean(n.leida_el),
    creada: n.creada,
  }));
  const m = personal ? pendientesMesa(user.id) : null;
  const pendientes = m
    ? [
        { clave: "whatsapp", texto: "WhatsApp sin atender", cuenta: m.whatsappSinAtender, enlace: "/portal/tickets?filtro=whatsapp" },
        { clave: "esperan", texto: "Clientes esperando respuesta", cuenta: m.clientesEsperan, enlace: "/portal/tickets?filtro=esperan" },
        { clave: "sin-asignar", texto: "Tickets sin asignar", cuenta: m.sinAsignar, enlace: "/portal/tickets?filtro=sin-asignar" },
        {
          clave: "cotizaciones",
          texto: "Cotizaciones por responder",
          cuenta: contarCola("esperando_distrisel"),
          enlace: "/portal/cotizaciones?cola=esperando_distrisel",
        },
      ]
    : [];
  return NextResponse.json(
    { sinLeer: sinLeer(user.id), recientes, pendientes },
    { headers: { "cache-control": "no-store" } },
  );
}
