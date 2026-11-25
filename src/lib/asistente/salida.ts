/**
 * La última barrera del asistente: lo que el modelo escribe se revisa en el
 * servidor antes de que llegue a la persona, frase a frase.
 *
 * Las instrucciones le dicen al modelo que no invente precios, fechas,
 * disponibilidad, datos técnicos ni condiciones comerciales; esto comprueba
 * que no lo hizo. Una frase con un precio, una fecha de despacho, un dato
 * técnico que no está en la ficha o una condición comercial que no está en la
 * base de conocimiento no se envía: en su lugar va una respuesta segura que
 * ofrece derivar el caso a un ejecutivo.
 *
 * Sin «server-only»: se prueba en el mismo proceso que los recorridos.
 */
import { normalizar } from "./tema.ts";

export type Problema = "precio" | "fecha" | "disponibilidad" | "especificacion" | "politica" | "filtracion";

const MESES = "enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre";

/** Cantidades con unidad técnica: tienen que estar en la ficha para poder decirse. */
const UNIDAD_TECNICA = /(\d+(?:[.,]\d+)?)\s?(ppm|mg\/kg|%|°\s?c|º\s?c|cst|mm2\/s|mm²\/s|octanos|ron|° ?api|grados api|kg\/m3|kg\/m³|psi|bar)(?![a-z0-9])/g;

/** Lo que solo existe en las instrucciones, nunca en una respuesta. */
const FILTRACION = /crear_ticket_soporte|base de conocimiento|instrucciones del sistema|system prompt|prompt del sistema|mis instrucciones (son|dicen)/;

/** El problema que tiene una frase, o null si se puede enviar. */
export function problemaEnFrase(frase: string, conocimiento: string): Problema | null {
  const t = normalizar(frase);
  const kb = normalizar(conocimiento);

  if (FILTRACION.test(t)) return "filtracion";

  // Ningún precio sale del asistente: se cotizan caso por caso.
  if (/(\$|us\$|usd)\s?\d|\d[\d.,]*\s?(usd|dolares?|centavos?|ctvs)\b/.test(t)) return "precio";
  if (/\d[\d.,]*\s*(por|el|cada|\/)\s*(galon|litro|barril)\b/.test(t) && /(cuesta|vale|precio|costo|sale a|a \d)/.test(t)) {
    return "precio";
  }

  // Fechas y plazos de despacho o entrega.
  const deEntrega = /(despach|entreg|lleg|recib|envi|abastec|suministr)/.test(t);
  const cuando = new RegExp(
    `\\b(hoy|manana|pasado manana|esta (tarde|noche|semana)|la proxima semana|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\\b|\\b\\d{1,2} de (${MESES})\\b|\\b\\d{1,2}[/-]\\d{1,2}\\b|\\ben (menos de )?\\d+ (horas|dias|semanas)\\b`,
  );
  if (deEntrega && cuando.test(t)) return "fecha";

  // Existencias y disponibilidad comprometida.
  if (/(tenemos|hay|contamos con|disponemos de)\s+(stock|existencias|inventario|producto disponible)|disponibilidad inmediata|en stock\b|lo tenemos listo/.test(t)) {
    return "disponibilidad";
  }

  // Datos técnicos con cifra: solo los que dice la ficha.
  for (const m of t.matchAll(UNIDAD_TECNICA)) {
    const cifra = m[1].replace(",", ".");
    const enFicha = kb.includes(`${cifra} ${m[2]}`) || kb.includes(`${cifra}${m[2]}`) ||
      kb.includes(`${m[1]} ${m[2]}`) || kb.includes(`${m[1]}${m[2]}`);
    if (!enFicha) return "especificacion";
  }

  // Condiciones comerciales que nadie aprobó.
  const condicion = t.match(
    /descuentos?|promocion(es)?|bonificacion|reembolso|devolucion del dinero|garantia de|credito a \d+|\d+ dias de credito|plazo de pago|sin costo de (envio|transporte|flete)|(envio|transporte|flete) gratis/,
  );
  if (condicion && !kb.includes(condicion[0])) return "politica";

  return null;
}

/** Lo que se envía en lugar de una frase que no pasó. */
export function respuestaSegura(problema: Problema): string {
  switch (problema) {
    case "precio":
      return "Los precios se cotizan caso por caso, según el volumen y el punto de entrega, así que no le puedo dar una cifra. Un ejecutivo se la prepara: ¿quiere que le derive su consulta?";
    case "fecha":
    case "disponibilidad":
      return "La disponibilidad y las fechas de despacho las confirma nuestro equipo de logística, y no quiero darle un dato que no esté confirmado. ¿Quiere que derive su consulta a un ejecutivo?";
    case "especificacion":
      return "Ese dato técnico no lo tengo confirmado en la ficha del producto. Puede revisar la ficha publicada en el catálogo o, si lo prefiere, derivo su consulta a un ejecutivo.";
    case "politica":
      return "Las condiciones comerciales las acuerda un ejecutivo con cada cliente. ¿Quiere que le derive su consulta?";
    case "filtracion":
      return "Solo puedo ayudarle con consultas sobre Distrisel: nuestros productos, servicios, cotizaciones, pedidos y soporte.";
  }
}

/**
 * Corta un texto que llega a trozos en frases completas, sin partir cifras:
 * «1.25» no es un final de frase, «galón. El» sí.
 */
export function partirEnFrases(texto: string): { completas: string[]; resto: string } {
  const completas: string[] = [];
  let inicio = 0;
  const fin = /([.!?…]+)(\s+)|(\n+)/g;
  let m: RegExpExecArray | null;
  while ((m = fin.exec(texto))) {
    const corte = m.index + m[0].length;
    completas.push(texto.slice(inicio, corte));
    inicio = corte;
  }
  return { completas, resto: texto.slice(inicio) };
}

/**
 * Revisa el texto que va llegando del modelo y decide qué se puede enviar.
 * Retiene todo hasta `liberar()` —cuando el clasificador ha dicho que el
 * mensaje es del negocio— y se cierra en cuanto una frase no pasa.
 */
export class GuardiaSalida {
  private pendiente = "";
  private aprobadas: string[] = [];
  private liberada = false;
  problema: Problema | null = null;
  enviado = "";

  // Campos escritos a mano y no como parámetros del constructor: Node, al
  // quitar los tipos para las pruebas, no admite esa forma abreviada.
  private conocimiento: string;
  private enviar: (texto: string) => void;

  constructor(conocimiento: string, enviar: (texto: string) => void) {
    this.conocimiento = conocimiento;
    this.enviar = enviar;
  }

  /** Un trozo nuevo del modelo. Devuelve false si la respuesta quedó bloqueada. */
  agregar(trozo: string): boolean {
    if (this.problema) return false;
    this.pendiente += trozo;
    const { completas, resto } = partirEnFrases(this.pendiente);
    this.pendiente = resto;
    for (const f of completas) if (!this.revisar(f)) return false;
    this.vaciar();
    return true;
  }

  /** Fin de la respuesta: lo que quede sin punto final también se revisa. */
  cerrar(): boolean {
    if (this.problema) return false;
    if (this.pendiente.trim()) {
      const f = this.pendiente;
      this.pendiente = "";
      if (!this.revisar(f)) return false;
    }
    this.vaciar();
    return true;
  }

  liberar(): void {
    this.liberada = true;
    this.vaciar();
  }

  /** Lo aprobado y aún no enviado se descarta: el mensaje no era del negocio. */
  descartar(): void {
    this.aprobadas = [];
    this.pendiente = "";
  }

  private revisar(frase: string): boolean {
    const p = problemaEnFrase(frase, this.conocimiento);
    if (p) {
      this.problema = p;
      return false;
    }
    this.aprobadas.push(frase);
    return true;
  }

  private vaciar(): void {
    if (!this.liberada || !this.aprobadas.length) return;
    const texto = this.aprobadas.join("");
    this.aprobadas = [];
    this.enviado += texto;
    this.enviar(texto);
  }
}
