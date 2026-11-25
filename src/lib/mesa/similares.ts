/**
 * Respuestas sugeridas para la mesa de ayuda, sin IA.
 *
 * Casi todo lo que llega a soporte ya se respondió antes a otro cliente: los
 * requisitos para habilitarse, el certificado de calidad, el comprobante que no
 * descarga. En vez de escribirlo otra vez, el ejecutivo ve las respuestas que
 * el equipo ya dio a consultas parecidas, las preguntas frecuentes y las
 * respuestas predefinidas que encajan, y elige una —o ninguna— para editarla.
 *
 * Nada se envía solo: una sugerencia es texto en el borrador.
 *
 * Funciona sin IA a propósito. La política de datos promete que una
 * conversación solo sale del país si la persona lo acepta; esto compara
 * palabras dentro del servidor y no manda nada fuera.
 *
 * Pura y sin dependencias del proyecto salvo la guardia de salida, como las
 * barreras del asistente: la demostración de un solo archivo la incrusta tal
 * cual.
 */
import { partirEnFrases, problemaEnFrase, type Problema } from "../asistente/salida.ts";

export interface Antecedente {
  /** El ticket de donde sale: «TK-2026-0003». */
  codigo: string;
  /** Lo que preguntó el otro cliente, con el asunto delante. */
  pregunta: string;
  /** Lo que le respondió el equipo, ya sin su nombre (ver `generalizar`). */
  respuesta: string;
}

export interface Predefinida {
  id: number;
  titulo: string;
  cuerpo: string;
}

export interface FuenteFaq {
  pregunta: string;
  respuesta: string;
}

export type TipoSugerencia = "antecedente" | "predefinida" | "faq";

export interface Sugerencia {
  tipo: TipoSugerencia;
  texto: string;
  /** De dónde sale, para que el ejecutivo sepa qué está usando. */
  origen: string;
  /** Lo que conviene revisar antes de enviarla: una fecha o un precio de otro caso. */
  revisar: Problema[];
  puntaje: number;
  /** El número de la respuesta predefinida, para contar cuánto se usa. */
  predefinida?: number;
}

const sinTildes = (texto: string) =>
  texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Palabras que están en casi cualquier consulta y no dicen de qué trata.
const VACIAS = new Set(
  (
    "a al algo algun alguna ante antes aqui asi aun bien buen buena buenas buenos cada como con contra cual cuales " +
    "cuando de del desde donde dos el ella ellos en entre era es esa ese eso esta estas este esto estos ha hace hacer " +
    "han hasta hay hoy la las le les lo los mas me mi mis mucho muy nada ni no nos nuestra nuestro nuestros o otra " +
    "otro para pero por porque pues que quien se sea ser si sin sobre son su sus tal tambien tan te tener tengo " +
    "tenemos tiene todo todos tu un una uno unos usted ustedes ya yo dia dias tarde tardes noche gracias favor " +
    "saludos estimado estimada estimados cordial atentamente hola necesito necesitamos quisiera quisieramos " +
    "podrian podria pueden puede queremos quiero distrisel senor senora ing"
  ).split(" "),
);

/**
 * Las palabras que dicen de qué trata un texto, recortadas a su raíz.
 *
 * Seis letras bastan en español para que «factura», «facturación» y
 * «facturas» sean la misma, y «certificado» y «certificados» también, sin un
 * diccionario.
 */
export function palabrasClave(texto: string): Set<string> {
  const salida = new Set<string>();
  for (const palabra of sinTildes(texto).split(/[^a-z0-9ñ]+/)) {
    if (palabra.length < 3 || VACIAS.has(palabra) || /^\d+$/.test(palabra)) continue;
    salida.add(palabra.slice(0, 6));
  }
  return salida;
}

/**
 * Cuánto se parecen dos textos por sus palabras clave, de 0 a 1 (coseno sobre
 * conjuntos): penaliza que uno sea mucho más largo que el otro, así que una
 * respuesta larga no gana solo por nombrarlo todo.
 *
 * Con `pesos`, cada palabra cuenta según lo rara que es entre los textos que se
 * comparan: «despacho» sale en casi todo y dice poco; «comprobante» o
 * «certificado» dicen de qué trata la consulta.
 */
export function parecido(
  a: Set<string>,
  b: Set<string>,
  pesos?: Map<string, number>,
): { valor: number; comunes: number } {
  if (!a.size || !b.size) return { valor: 0, comunes: 0 };
  const peso = (p: string) => (pesos ? (pesos.get(p) ?? 1) : 1);
  let comunes = 0;
  let compartido = 0;
  for (const p of a) {
    if (b.has(p)) {
      comunes++;
      compartido += peso(p);
    }
  }
  let totalA = 0;
  let totalB = 0;
  for (const p of a) totalA += peso(p);
  for (const p of b) totalB += peso(p);
  return { valor: compartido / Math.sqrt(totalA * totalB), comunes };
}

/** Lo raro que es cada palabra entre estos textos (frecuencia inversa, suavizada). */
export function pesosDe(textos: Set<string>[]): Map<string, number> {
  const veces = new Map<string, number>();
  for (const t of textos) for (const p of t) veces.set(p, (veces.get(p) ?? 0) + 1);
  const pesos = new Map<string, number>();
  for (const [p, n] of veces) pesos.set(p, Math.log(1 + textos.length / n));
  return pesos;
}

const escaparRegex = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Un nombre como patrón que no distingue tildes: el ejecutivo escribe «hector»
 * y el cliente se llama «Héctor». Sin esto, el nombre escrito sin tilde se
 * escapaba.
 */
function patronSinTildes(texto: string): string {
  const variantes: Record<string, string> = {
    a: "aáàäâ", e: "eéèëê", i: "iíìïî", o: "oóòöô", u: "uúùüû", n: "nñ", c: "cç",
  };
  return [...texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "")]
    .map((ch) => {
      const v = variantes[ch.toLowerCase()];
      return v ? `[${v}${v.toUpperCase()}]` : ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("");
}

/**
 * Quita de una respuesta lo que era del otro cliente: su nombre, su empresa y
 * el código de su caso pasan a ser huecos que `personalizar` rellena con los de
 * este. Sin esto, la sugerencia saludaría a otra persona —y le contaría a este
 * cliente quién más escribió—.
 *
 * Los correos y los teléfonos que quedaran se tachan: nunca son del caso nuevo.
 */
export function generalizar(
  texto: string,
  otro: { nombre?: string | null; empresa?: string | null; codigo?: string | null },
): string {
  let t = texto;
  if (otro.codigo) t = t.replace(new RegExp(escaparRegex(otro.codigo), "g"), "{codigo}");
  if (otro.empresa && otro.empresa.trim().length > 2) {
    t = t.replace(new RegExp(escaparRegex(otro.empresa.trim()), "gi"), "{empresa}");
  }
  const nombre = (otro.nombre ?? "").trim();
  if (nombre) {
    // Primero el nombre completo y después cada parte, para no dejar «{nombre} Mendoza».
    t = t.replace(new RegExp(patronSinTildes(nombre), "gi"), "{nombre}");
    for (const parte of nombre.split(/\s+/).filter((p) => p.length > 2)) {
      t = t.replace(new RegExp(`(?<![\\p{L}])${patronSinTildes(parte)}(?![\\p{L}])`, "giu"), "{nombre}");
    }
    t = t.replace(/\{nombre\}(\s+\{nombre\})+/g, "{nombre}");
  }
  return t
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[correo]")
    .replace(/\+?\d[\d\s().-]{7,}\d/g, "[teléfono]");
}

/**
 * Rellena los huecos con los datos de este caso. Si no hay nombre, el saludo
 * queda sin él en lugar de decir «Estimado {nombre}».
 */
export function personalizar(
  texto: string,
  datos: { nombre?: string | null; empresa?: string | null; codigo?: string | null; ejecutivo?: string | null },
): string {
  const primerNombre = (datos.nombre ?? "").trim().split(/\s+/)[0] ?? "";
  return texto
    .replace(/,?\s*\{nombre\}/g, (m) => (primerNombre ? m.replace("{nombre}", primerNombre) : ""))
    .replace(/\{empresa\}/g, datos.empresa?.trim() || "su empresa")
    .replace(/\{codigo\}/g, datos.codigo ?? "")
    .replace(/\{ejecutivo\}/g, datos.ejecutivo ?? "")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

/** Las frases que traen un precio, una fecha o una existencia: hay que mirarlas. */
export function queRevisar(texto: string): Problema[] {
  const { completas, resto } = partirEnFrases(texto + "\n");
  const vistos = new Set<Problema>();
  for (const frase of [...completas, resto]) {
    // Sin base de conocimiento: cualquier cifra concreta de otro caso se marca.
    const p = frase.trim() ? problemaEnFrase(frase, "") : null;
    if (p && p !== "filtracion" && p !== "politica") vistos.add(p);
  }
  return [...vistos];
}

/** Calibrado con los casos de la siembra: por debajo, lo que sale ya no tiene que ver. */
const UMBRAL = 0.12;

/**
 * Una pregunta frecuente o una predefinida se reconoce por lo que contesta —su
 * pregunta, su título— más que por su texto entero: el título cuenta doble y
 * del cuerpo solo el principio. Comparar con el texto completo hacía que las
 * respuestas largas no encajaran nunca.
 */
const resumen = (titulo: string, cuerpo: string) => `${titulo} ${titulo} ${cuerpo.slice(0, 160)}`;

/**
 * Las mejores respuestas para una consulta, de cualquiera de las tres fuentes,
 * sin repetir la misma respuesta dos veces.
 *
 * Una predefinida pesa un poco más que lo demás con el mismo parecido: alguien
 * del equipo la escribió para eso.
 */
export function sugerirRespuestas(entrada: {
  consulta: string;
  antecedentes: Antecedente[];
  predefinidas: Predefinida[];
  faqs: FuenteFaq[];
  maximo?: number;
}): Sugerencia[] {
  const clave = palabrasClave(entrada.consulta);
  if (!clave.size) return [];
  const candidatas: Sugerencia[] = [];

  const deAntecedentes = entrada.antecedentes.map((a) => palabrasClave(a.pregunta));
  const dePredefinidas = entrada.predefinidas.map((p) => palabrasClave(resumen(p.titulo, p.cuerpo)));
  const deFaqs = entrada.faqs.map((f) => palabrasClave(resumen(f.pregunta, f.respuesta)));
  const pesos = pesosDe([clave, ...deAntecedentes, ...dePredefinidas, ...deFaqs]);

  for (const [i, a] of entrada.antecedentes.entries()) {
    const { valor, comunes } = parecido(clave, deAntecedentes[i], pesos);
    if (comunes >= 2 && valor >= UMBRAL) {
      candidatas.push({
        tipo: "antecedente",
        texto: a.respuesta,
        origen: `Respuesta del equipo en ${a.codigo}, a una consulta parecida de otro cliente`,
        revisar: queRevisar(a.respuesta),
        puntaje: valor,
      });
    }
  }
  for (const [i, p] of entrada.predefinidas.entries()) {
    const { valor, comunes } = parecido(clave, dePredefinidas[i], pesos);
    if (comunes >= 2 && valor >= UMBRAL) {
      candidatas.push({
        tipo: "predefinida",
        texto: p.cuerpo,
        origen: `Respuesta predefinida «${p.titulo}»`,
        revisar: [],
        puntaje: valor * 1.1,
        predefinida: p.id,
      });
    }
  }
  for (const [i, f] of entrada.faqs.entries()) {
    const { valor, comunes } = parecido(clave, deFaqs[i], pesos);
    if (comunes >= 2 && valor >= UMBRAL) {
      candidatas.push({
        tipo: "faq",
        texto: f.respuesta,
        origen: `Pregunta frecuente «${f.pregunta}»`,
        revisar: [],
        puntaje: valor,
      });
    }
  }

  const elegidas: Sugerencia[] = [];
  for (const c of candidatas.sort((x, y) => y.puntaje - x.puntaje)) {
    const huella = palabrasClave(c.texto);
    // Dos tickets respondidos con el mismo texto son una sola sugerencia.
    if (elegidas.some((e) => parecido(huella, palabrasClave(e.texto)).valor > 0.8)) continue;
    elegidas.push(c);
    if (elegidas.length >= (entrada.maximo ?? 3)) break;
  }
  return elegidas;
}
