/**
 * ¿La persona está preguntando cómo hacerse cliente?
 *
 * Cuando sí, el asistente contesta como siempre —la pregunta frecuente o lo que
 * diga el modelo— y además le ofrece solicitar la cuenta, con un botón que
 * lleva al formulario. Quien pregunta cómo ser cliente casi siempre quiere
 * serlo, y la respuesta sola le deja buscando dónde se hace.
 *
 * Solo se le ofrece a quien no ha entrado: un cliente o alguien del personal ya
 * tiene cuenta.
 *
 * Pura y sin dependencias, como `tema.ts`: la demostración de un solo archivo
 * la incrusta tal cual.
 */

const sinTildes = (texto: string) =>
  texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Los verbos con que se pide: «hacerme», «ser», «convertirme en», «registrarnos»…
// Escritos uno a uno y no con raíces sueltas: «cre\w*» cazaría «creo que mi
// cuenta…», que es un problema con una cuenta que ya existe. Por lo mismo no
// está «soy»: «ya soy cliente» es lo contrario.
const VERBO =
  "(hago|hacemos|hacer(me|nos|se)?|ser|seria|convertir(me|nos|se)?|volver(me|nos|se)?|registrar(me|nos|se)?|inscribir(me|nos|se)?|afiliar(me|nos|se)?|habilitar(me|nos|se)?|abrir|crear|solicitar|pedir|obtener|tener)";

const PATRONES = [
  // «¿Cómo me hago cliente?», «quiero ser cliente», «convertirnos en clientes»
  new RegExp(`\\b${VERBO}\\b[^.?!]{0,25}\\bclientes?\\b`),
  // «abrir una cuenta», «crear una nueva cuenta»; no «abrir mi cuenta», que es
  // alguien que ya la tiene y no puede entrar.
  new RegExp(`\\b${VERBO}\\b[^.?!]{0,10}\\b(una|nueva)\\s+cuenta\\b`),
  // «¿Qué requisitos hay para ser cliente / para comprarles?»
  /\brequisitos?\b[^.?!]{0,40}\b(cliente|clientes|comprar|comprarles)\b/,
  // «¿Qué necesito para comprarles?», «¿qué se necesita para comprar Fuel Oil?»
  /\bque\b[^.?!]{0,20}\bpara\s+comprar(les|le)?\b/,
  // «¿Cómo me registro?»
  /\bcomo\b[^.?!]{0,10}\b(me|nos)\s+registr\w*/,
];

// Quien dice que ya es cliente, o que quiere dejar de serlo, no busca la cuenta
// aunque la frase siga con un verbo de la lista.
const YA_ES_CLIENTE = /\b(ya\s+(soy|somos)\s+clientes?|dejar\s+de\s+ser)\b/;

export function quiereSerCliente(texto: string): boolean {
  const t = sinTildes(texto);
  return !YA_ES_CLIENTE.test(t) && PATRONES.some((p) => p.test(t));
}

/** Lo que se añade al final de la respuesta, y queda en la conversación. */
export const PREGUNTA_SER_CLIENTE = "¿Le gustaría solicitar su cuenta de cliente de Distrisel?";
