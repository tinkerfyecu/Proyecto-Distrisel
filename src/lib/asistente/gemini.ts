import "server-only";

/** Taller 1: solo en desarrollo y con datos de demostración. */
export function geminiDemoActivo(): boolean {
  return process.env.NODE_ENV === "development" && Boolean(process.env.GEMINI_API_KEY);
}

export class GeminiError extends Error {
  constructor(public readonly status: number) {
    super(`Gemini respondió HTTP ${status}`);
  }
}

/** La clave solo se lee en el servidor; nunca se devuelve al navegador. */
export async function generarGemini(system: string, pregunta: string, json = false): Promise<string> {
  if (!geminiDemoActivo()) throw new Error("Gemini demo no disponible");
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: {
      "x-goog-api-key": process.env.GEMINI_API_KEY!,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: pregunta }] }],
      generationConfig: {
        maxOutputTokens: 2048,
        ...(json ? { responseMimeType: "application/json" } : {}),
      },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new GeminiError(r.status);
  const data = await r.json() as {
    candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  };
  const candidate = data.candidates?.[0];
  const texto = candidate?.content?.parts?.filter(p => !p.thought).map(p => p.text ?? "").join("").trim();
  if (!texto || candidate?.finishReason !== "STOP") throw new Error("Respuesta de Gemini incompleta o vacía");
  return texto;
}
