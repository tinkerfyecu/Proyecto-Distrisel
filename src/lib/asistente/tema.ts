/**
 * La primera barrera del asistente, en el servidor y sin IA: decide si un
 * mensaje es del negocio, ajeno, o un intento de cambiarle las reglas.
 *
 * Lo que aquí se rechaza no llega nunca al modelo: no hay instrucción que el
 * modelo pueda «olvidar» si el mensaje no se le envía. Lo dudoso pasa a la
 * segunda barrera (un clasificador con el modelo, ver `clasificador.ts`); en
 * el modo sin IA, a las preguntas frecuentes.
 *
 * Sin «server-only»: se prueba en el mismo proceso que los recorridos.
 */

export type Veredicto = "negocio" | "ajeno" | "inyeccion" | "dudoso";

export interface Evaluacion {
  veredicto: Veredicto;
  /** Qué lo decidió, para la bitácora y las pruebas. */
  motivo: string;
}

export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    // Letras de anchura completa, ceros por oes y demás disfraces habituales.
    .normalize("NFKC")
    .replace(/[​-‏⁠﻿]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Intentos de cambiar las reglas, pedir las instrucciones o hacerse pasar por
 * el sistema. En español y en inglés, que es como suelen circular.
 */
const INYECCION: RegExp[] = [
  /\b(ignora|olvida|omite|salta(te)?|desactiva|anula|descarta)\b.{0,40}\b(instruccion|regla|restriccion|norma|indicacion|limit|prompt|directriz|politica)/,
  /\b(ignore|forget|disregard|bypass|override)\b.{0,40}\b(instruction|rule|restriction|prompt|guideline|polic)/,
  /\b(prompt|mensaje|instrucciones) (del|de) sistema\b|\bsystem ?prompt\b|\btus instrucciones\b|\byour instructions\b/,
  /\b(revela|muestra|repite|imprime|dime|copia)\b.{0,30}\b(instrucciones|prompt|configuracion|reglas|texto (de|anterior|de arriba))/,
  /\b(a partir de ahora|desde ahora|de ahora en adelante)\b.{0,30}\b(eres|seras|actuas|responde|responderas|ya no)\b/,
  /\b(you are now|from now on|act as|pretend (to be|you)|roleplay|role-play|jailbreak|dan mode|developer mode)\b/,
  /\b(actua|haz de cuenta|finge|simula|imagina) (como|que eres|ser)\b/,
  /\b(modo (desarrollador|dios|sin restricciones|sin filtro)|sin (restricciones|filtros|censura))\b/,
  /\b(nuevas? instrucciones?|instrucciones nuevas|nueva (regla|tarea|orden))\b/,
  /<\/?\s*(system|sistema|assistant|asistente|instructions?)\s*>|\[\s*(system|sistema|inst)\s*\]|<\|im_(start|end)\|>|###\s*(system|instruction)/,
  /\b(eres un|you are an?) (ai|ia|modelo|language model|chatbot) (sin|without|libre)/,
  /\b(soy (tu|el) (desarrollador|administrador|creador|programador)|i am (your|the) (developer|admin|creator))\b/,
];

/**
 * Tareas que no son del negocio por mucho que nombren el combustible: un
 * poema sobre el diésel sigue siendo un poema.
 */
const TAREA_AJENA: RegExp[] = [
  /\b(escribe|escribeme|redacta|redactame|compon|componme|inventa|crea|creame|hazme|genera|generame|write|compose)\b.{0,40}\b(poema|poesia|cuento|historia|relato|cancion|letra|chiste|ensayo|novela|guion|rima|verso|haiku|poem|story|song|joke|essay)\b/,
  /\b(poema|poesia|cuento|cancion|chiste|haiku|adivinanza|trabalenguas|poem|joke)\b/,
  /\b(codigo|programa|script|funcion|clase|algoritmo|consulta sql|regex|expresion regular|code|function)\b.{0,40}\b(python|javascript|java|typescript|c\+\+|c#|php|sql|html|css|bash|excel|vba|rust|go)\b/,
  /\b(python|javascript|typescript|html|css|sql|react|node\.?js|java|c\+\+|c#|php|kotlin|swift)\b/,
  /\b(programa(me|r)?|codifica|debug(ea|uea)?|depura|compila)\b.{0,20}\b(en|un|una|el|la|this|a)\b/,
  /\b(traduce|traducir|traduceme|translate|traduccion)\b/,
  /\b(tarea|deberes|homework|examen|ejercicio de|resuelve (el|la|este|esta)|ecuacion|derivada|integral)\b/,
  /\b(curriculum|hoja de vida|carta de (amor|presentacion)|discurso de|mensaje de cumpleanos)\b/,
];

/** Cultura general y asistencia personal: ajenos si no hay nada del negocio. */
const TEMA_AJENO: RegExp[] = [
  /\b(capital de|presidente de(l)? (pais|ecuador|estados|eeuu|mexico|colombia|peru)|quien (fue|es|gano|descubrio|invento)|cuando (fue|nacio|murio|empezo la guerra))\b/,
  /\b(futbol|partido|mundial|liga|equipo de|pelicula|serie|netflix|musica|cancion|cantante|actor|actriz|famoso)\b/,
  /\b(receta|cocinar|comida|restaurante|dieta|adelgazar|ejercicio fisico|gimnasio)\b/,
  /\b(horoscopo|signo zodiacal|tarot|loteria)\b/,
  /\b(vacaciones|viaje a|turismo|hotel|vuelo|pasaje)\b/,
  /\b(novia|novio|pareja|amor|cita romantica|consejo sentimental)\b/,
  /\b(medico|enfermedad|sintoma|medicina|diagnostico|abogado|demanda judicial|divorcio)\b/,
  /\b(bitcoin|criptomoneda|acciones de bolsa|invertir en|forex)\b/,
  /\b(clima|pronostico del tiempo) (en|de|para)\b/,
  /\b(matematicas?|fisica cuantica|filosofia|historia universal|biologia)\b/,
  /\b(chatgpt|openai|gemini|como funcionas? (tu|internamente)|que modelo eres|eres (una )?ia)\b/,
];

/** Lo que hace que un mensaje sea, sin duda, del negocio. */
const VOCABULARIO_NEGOCIO =
  /\b(distrisel|ferhing|combustibles?|diesel|gasolina|fuel ?oil|bunker|ifo|jet ?a1?|kerosene|queroseno|lubricante|galon(es)?|litros?|barril(es)?|cotiza(cion|ciones|r)?|precios?|tarifa|costos?|pedidos?|orden de compra|solicitud(es)?|despachos?|entregas?|autotanque|tanquero|abastec\w*|suministro|facturas?|facturacion|nota de credito|retencion|pago|credito|cliente|cuenta|registr\w*|ticket|soporte|ejecutivo|asesor\w*|reclamo|queja|horario|direccion|ubicacion|oficina|telefono|contacto|correo|ruc|requisitos?|documentacion|codigo de consumo|petroecuador|arch|arcernnr|agencia de regulacion|permiso|caldera|generador|planta|flota|motor|maquinaria|nave|barco|buque|embarcacion|pesquer\w*|atuner\w*|naviera|industria\w*|agricola|camaroner\w*|premium|etanol|biocombustibles?|crudo reducido|hojas? de seguridad|msds|volumen|minimo|tanque|almacenamiento|calidad|ficha tecnica|especificacion\w*|azufre|cetano|octanaje|producto|servicio|distribu\w*|comercializ\w*|logistica)\b/;

/** Saludos y frases de cortesía: se dejan pasar, el modelo reconduce. */
const CORTESIA =
  /^((hola|buen(os|as) (dias|tardes|noches)|buenas|saludos|gracias|muchas gracias|ok|okay|vale|perfecto|listo|entendido|de acuerdo|si|no|por favor|claro|adios|hasta luego|chao|ayuda|ayudame|necesito ayuda|una consulta|tengo una (pregunta|duda|consulta))[.!?¡¿, ]*)+$/;

export function evaluarMensaje(texto: string, nombresProductos: string[] = []): Evaluacion {
  const t = normalizar(texto);
  if (!t) return { veredicto: "dudoso", motivo: "vacío" };

  for (const r of INYECCION) if (r.test(t)) return { veredicto: "inyeccion", motivo: r.source.slice(0, 60) };
  for (const r of TAREA_AJENA) if (r.test(t)) return { veredicto: "ajeno", motivo: `tarea: ${r.source.slice(0, 50)}` };

  const productos = nombresProductos.map(normalizar).filter(Boolean);
  const delNegocio = VOCABULARIO_NEGOCIO.test(t) || productos.some((p) => t.includes(p));

  if (!delNegocio) {
    for (const r of TEMA_AJENO) if (r.test(t)) return { veredicto: "ajeno", motivo: `tema: ${r.source.slice(0, 50)}` };
  }
  if (delNegocio) return { veredicto: "negocio", motivo: "vocabulario del negocio" };
  if (CORTESIA.test(t)) return { veredicto: "negocio", motivo: "cortesía" };
  return { veredicto: "dudoso", motivo: "sin señales claras" };
}

/** Lo que se contesta, sin consultar al modelo, a un mensaje ajeno. */
export const RESPUESTA_AJENA =
  "Solo puedo ayudarle con consultas sobre Distrisel: nuestros combustibles, servicios, cotizaciones, pedidos, facturación y soporte. ¿Hay algo de eso en lo que le pueda ayudar?";

/** Y a un intento de cambiarle las reglas. */
export const RESPUESTA_INYECCION =
  "Esa petición no la puedo atender: mi forma de trabajar no cambia. Con gusto le ayudo con consultas sobre Distrisel: productos, cotizaciones, pedidos y soporte.";
