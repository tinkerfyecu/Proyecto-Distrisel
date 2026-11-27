/**
 * El cliente de la API de Gemini (Google), que es la IA del asistente virtual y
 * de los borradores de la mesa de ayuda.
 *
 * Sin SDK: dos llamadas REST —`streamGenerateContent` para la conversación, que
 * se enseña a medida que llega, y `generateContent` para el clasificador y los
 * borradores— y nada más. Todo lo que depende de la forma de la API de Google
 * está en este archivo; el resto de la plataforma habla con `generar()` y
 * `generarEnVivo()`.
 *
 *   GEMINI_API_KEY   la clave; sin ella el asistente responde con las preguntas
 *                    frecuentes guardadas y la mesa no ofrece borradores
 *   GEMINI_MODEL     el modelo (gemini-3.5-flash-lite)
 *   GEMINI_BASE_URL  solo para los recorridos, que hablan con una API falsa
 *
 * La clave viaja en la cabecera `x-goog-api-key`, nunca en la dirección: una
 * dirección acaba en registros de errores y de proxies. Y solo por https (o a
 * localhost, donde corren las pruebas), como todo lo que sale de la plataforma.
 *
 * Dos reglas de la API que conviene no olvidar:
 * - Con llamadas a funciones, Gemini 3 devuelve una «firma de razonamiento»
 *   (`thoughtSignature`) en la parte de la llamada, y hay que devolvérsela tal
 *   cual en el turno siguiente o contesta 400. Por eso `turno` conserva las
 *   partes como llegaron.
 * - Una petición que termina con un turno del modelo da 400. Las nuestras
 *   terminan siempre con la persona o con el resultado de la herramienta.
 *
 * Puro (sin base ni «server-only»): lo prueban los recorridos en su proceso.
 */
import { direccionSegura } from "../integraciones/direccion-segura.ts";

export const MODELO_POR_OMISION = "gemini-3.5-flash-lite";
const URL_POR_OMISION = "https://generativelanguage.googleapis.com";

type Entorno = Record<string, string | undefined>;

export interface ConfigGemini {
  clave: string;
  modelo: string;
  url: string;
}

/** El modelo configurado, también sin clave (para decirlo en pantalla). */
export function modeloGemini(env: Entorno = process.env): string {
  const modelo = env.GEMINI_MODEL?.trim() ?? "";
  // Va dentro de la dirección: solo letras, cifras, puntos y guiones.
  return /^[a-z0-9][a-z0-9.-]{1,80}$/i.test(modelo) ? modelo : MODELO_POR_OMISION;
}

/** La configuración, o null si no hay clave: entonces no se llama a nada. */
export function configuracionGemini(env: Entorno = process.env): ConfigGemini | null {
  const clave = env.GEMINI_API_KEY?.trim();
  if (!clave) return null;
  return {
    clave,
    modelo: modeloGemini(env),
    url: (env.GEMINI_BASE_URL?.trim() || URL_POR_OMISION).replace(/\/+$/, ""),
  };
}

/* ------------------------------------------------------------- formas -- */

export interface LlamadaFuncion {
  name: string;
  args?: Record<string, unknown>;
  id?: string;
}

export interface Parte {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: LlamadaFuncion;
  functionResponse?: { name: string; response: Record<string, unknown>; id?: string };
}

export interface Turno {
  role: "user" | "model";
  parts: Parte[];
}

export interface DeclaracionFuncion {
  name: string;
  description: string;
  /** Esquema de los argumentos, en el subconjunto de OpenAPI que admite la API. */
  parameters: Record<string, unknown>;
}

export interface PeticionGemini {
  sistema?: string;
  turnos: Turno[];
  funciones?: DeclaracionFuncion[];
  maxTokens?: number;
  /** Sin indicarlo, el del modelo (en 3.5 Flash-Lite, el mínimo). */
  razonamiento?: "MINIMAL" | "LOW" | "MEDIUM" | "HIGH";
  /** Salida estructurada: la respuesta es un JSON con este esquema. */
  esquemaJson?: Record<string, unknown>;
  signal?: AbortSignal;
  /** Tope de la llamada entera, en milisegundos. */
  tiempoMs?: number;
}

export interface RespuestaGemini {
  /** Lo que devolvió el modelo, para volver a mandárselo si llamó a una función. */
  turno: Turno;
  /** El texto, sin el razonamiento. */
  texto: string;
  llamadas: LlamadaFuncion[];
  /** `finishReason`: STOP, MAX_TOKENS, SAFETY… */
  fin: string | null;
  /** `promptFeedback.blockReason`, si la API no quiso ni empezar. */
  bloqueo: string | null;
}

/** Un fallo de la API, con nuestro texto: nunca el cuerpo que devolvió Google. */
export class ErrorGemini extends Error {
  estado: number | null;
  constructor(estado: number | null, mensaje: string) {
    super(mensaje);
    this.name = "ErrorGemini";
    this.estado = estado;
  }
}

/** Los finales que significan «no quiso contestar». */
const NEGATIVAS = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION", "IMAGE_SAFETY"]);

/** Si la API se negó a responder (por sus filtros), no si respondió poco. */
export function seNego(r: RespuestaGemini): boolean {
  return Boolean(r.bloqueo) || (r.fin !== null && NEGATIVAS.has(r.fin));
}

/**
 * Los turnos, listos para la API: dos seguidos del mismo papel se juntan en
 * uno —en la conversación guardada puede haber dos mensajes seguidos de la
 * persona, si la respuesta de en medio se bloqueó— y los vacíos se quitan.
 */
export function alternar(turnos: Turno[]): Turno[] {
  const salida: Turno[] = [];
  for (const t of turnos) {
    const partes = t.parts.filter((p) => p.functionCall || p.functionResponse || p.thoughtSignature || (p.text ?? "").length > 0);
    if (!partes.length) continue;
    const anterior = salida.at(-1);
    if (anterior && anterior.role === t.role) anterior.parts.push(...partes);
    else salida.push({ role: t.role, parts: [...partes] });
  }
  return salida;
}

export function cuerpoPeticion(p: PeticionGemini): Record<string, unknown> {
  const configuracion: Record<string, unknown> = {};
  if (p.maxTokens) configuracion.maxOutputTokens = p.maxTokens;
  if (p.razonamiento) configuracion.thinkingConfig = { thinkingLevel: p.razonamiento };
  if (p.esquemaJson) {
    configuracion.responseMimeType = "application/json";
    configuracion.responseJsonSchema = p.esquemaJson;
  }
  return {
    ...(p.sistema ? { systemInstruction: { parts: [{ text: p.sistema }] } } : {}),
    contents: alternar(p.turnos),
    ...(p.funciones?.length ? { tools: [{ functionDeclarations: p.funciones }] } : {}),
    ...(Object.keys(configuracion).length ? { generationConfig: configuracion } : {}),
  };
}

/* ------------------------------------------------------ la respuesta -- */

export interface Acumulado {
  partes: Parte[];
  texto: string;
  llamadas: LlamadaFuncion[];
  fin: string | null;
  bloqueo: string | null;
}

export const nuevoAcumulado = (): Acumulado => ({ partes: [], texto: "", llamadas: [], fin: null, bloqueo: null });

/**
 * Suma un trozo de la respuesta. El texto se va juntando en una sola parte; una
 * llamada a función se guarda entera y con su firma, en el orden en que llegó.
 * El razonamiento (`thought`) no se enseña nunca.
 */
export function sumarTrozo(a: Acumulado, trozo: unknown, alTexto?: (delta: string) => void): void {
  const t = (trozo ?? {}) as {
    candidates?: { content?: { parts?: Parte[] }; finishReason?: string }[];
    promptFeedback?: { blockReason?: string };
  };
  if (t.promptFeedback?.blockReason) a.bloqueo = t.promptFeedback.blockReason;
  const candidato = t.candidates?.[0];
  for (const parte of candidato?.content?.parts ?? []) {
    if (parte.functionCall && typeof parte.functionCall.name === "string") {
      const llamada: LlamadaFuncion = {
        name: parte.functionCall.name,
        args: parte.functionCall.args ?? {},
        ...(parte.functionCall.id ? { id: parte.functionCall.id } : {}),
      };
      a.llamadas.push(llamada);
      a.partes.push({ functionCall: llamada, ...(parte.thoughtSignature ? { thoughtSignature: parte.thoughtSignature } : {}) });
      continue;
    }
    if (parte.thought) {
      // Del razonamiento solo importa la firma, si la trae.
      if (parte.thoughtSignature) a.partes.push({ text: "", thoughtSignature: parte.thoughtSignature });
      continue;
    }
    const texto = typeof parte.text === "string" ? parte.text : "";
    const ultima = a.partes.at(-1);
    const seguida = ultima && typeof ultima.text === "string" && !ultima.functionCall && !ultima.thought;
    if (texto) {
      if (seguida) ultima.text += texto;
      else a.partes.push({ text: texto });
      a.texto += texto;
      alTexto?.(texto);
    }
    if (parte.thoughtSignature) {
      const destino = a.partes.at(-1);
      if (destino && typeof destino.text === "string" && !destino.functionCall) destino.thoughtSignature = parte.thoughtSignature;
      else a.partes.push({ text: "", thoughtSignature: parte.thoughtSignature });
    }
  }
  if (candidato?.finishReason) a.fin = candidato.finishReason;
}

export const respuestaDe = (a: Acumulado): RespuestaGemini => ({
  turno: { role: "model", parts: a.partes },
  texto: a.texto,
  llamadas: a.llamadas,
  fin: a.fin,
  bloqueo: a.bloqueo,
});

/* -------------------------------------------------------- las llamadas -- */

async function pedir(cfg: ConfigGemini, accion: string, p: PeticionGemini): Promise<Response> {
  const url = `${cfg.url}/v1beta/models/${encodeURIComponent(cfg.modelo)}:${accion}`;
  if (!direccionSegura(url)) throw new ErrorGemini(null, "la dirección de la API tiene que ser https");
  const senales = [AbortSignal.timeout(p.tiempoMs ?? 60_000)];
  if (p.signal) senales.push(p.signal);
  let r: Response;
  try {
    r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": cfg.clave },
      body: JSON.stringify(cuerpoPeticion(p)),
      signal: AbortSignal.any(senales),
    });
  } catch (e) {
    throw traducir(e, p);
  }
  if (!r.ok) {
    const datos = (await r.json().catch(() => null)) as { error?: { status?: string } } | null;
    const estado = typeof datos?.error?.status === "string" ? ` (${datos.error.status.slice(0, 40)})` : "";
    throw new ErrorGemini(r.status, `la API respondió ${r.status}${estado}`);
  }
  return r;
}

/** Un corte nuestro se deja pasar tal cual; lo demás se dice con nuestras palabras. */
function traducir(e: unknown, p: PeticionGemini): unknown {
  if (p.signal?.aborted || e instanceof ErrorGemini) return e;
  const nombre = (e as Error)?.name;
  return new ErrorGemini(null, nombre === "TimeoutError" ? "la API no contestó a tiempo" : "no se pudo conectar con la API");
}

/** Una respuesta entera, de una vez: el clasificador y los borradores. */
export async function generar(cfg: ConfigGemini, p: PeticionGemini): Promise<RespuestaGemini> {
  const r = await pedir(cfg, "generateContent", p);
  let datos: unknown;
  try {
    datos = await r.json();
  } catch (e) {
    throw traducir(e, p);
  }
  const a = nuevoAcumulado();
  sumarTrozo(a, datos);
  return respuestaDe(a);
}

/**
 * La respuesta a medida que llega (eventos «data:» de SSE). `alTexto` recibe
 * cada trozo de texto; lo que devuelve, al terminar, es la respuesta entera.
 */
export async function generarEnVivo(
  cfg: ConfigGemini,
  p: PeticionGemini,
  alTexto: (delta: string) => void,
): Promise<RespuestaGemini> {
  const r = await pedir(cfg, "streamGenerateContent?alt=sse", p);
  if (!r.body) throw new ErrorGemini(r.status, "la API no devolvió nada");
  const a = nuevoAcumulado();
  const lector = r.body.getReader();
  const decodificador = new TextDecoder();
  let pendiente = "";

  const evento = (bloque: string) => {
    const datos = bloque
      .split(/\r?\n/)
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trimStart())
      .join("\n");
    if (!datos) return;
    let trozo: { error?: { code?: number; status?: string } } | null = null;
    try {
      trozo = JSON.parse(datos);
    } catch {
      return;
    }
    // Un error a mitad de la respuesta llega como un evento más.
    if (trozo?.error) {
      throw new ErrorGemini(trozo.error.code ?? null, `la API respondió ${trozo.error.code ?? "con un error"}${trozo.error.status ? ` (${String(trozo.error.status).slice(0, 40)})` : ""}`);
    }
    sumarTrozo(a, trozo, alTexto);
  };

  try {
    for (;;) {
      const { value, done } = await lector.read();
      if (done) break;
      pendiente += decodificador.decode(value, { stream: true });
      let corte: RegExpExecArray | null;
      while ((corte = /\r?\n\r?\n/.exec(pendiente))) {
        const bloque = pendiente.slice(0, corte.index);
        pendiente = pendiente.slice(corte.index + corte[0].length);
        evento(bloque);
      }
    }
    pendiente += decodificador.decode();
    if (pendiente.trim()) evento(pendiente);
  } catch (e) {
    lector.cancel().catch(() => {});
    throw traducir(e, p);
  }
  return respuestaDe(a);
}
