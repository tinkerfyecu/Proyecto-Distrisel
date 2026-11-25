/**
 * Lo que se quita de un ticket antes de pedirle un borrador a la IA.
 *
 * Los borradores con IA están apagados mientras administración no los active,
 * y aun activados el modelo no necesita saber quién escribe para redactar la
 * respuesta: los correos, los teléfonos, los números de cédula o RUC y los
 * nombres del caso se cambian por marcas («[persona 1]», «[correo 1]») y se
 * devuelven a su sitio en lo que contesta. Lo que la persona escribió con otras
 * palabras —una dirección, un nombre que no está en la ficha— no se puede
 * reconocer con seguridad; por eso esto reduce lo que sale, no lo anula, y la
 * política de datos lo dice así.
 *
 * Pura: la prueba la ejecuta en el mismo proceso.
 */

export interface Seudonimizado {
  texto: string;
  /** marca → valor original, para deshacerlo en la respuesta. */
  mapa: Map<string, string>;
}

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

export function seudonimizar(texto: string, nombres: (string | null | undefined)[] = []): Seudonimizado {
  const mapa = new Map<string, string>();
  const porValor = new Map<string, string>();
  const marca = (tipo: string, valor: string) => {
    const conocida = porValor.get(valor.toLowerCase());
    if (conocida) return conocida;
    const nueva = `[${tipo} ${[...mapa.keys()].filter((k) => k.startsWith(`[${tipo} `)).length + 1}]`;
    mapa.set(nueva, valor);
    porValor.set(valor.toLowerCase(), nueva);
    return nueva;
  };

  let t = texto
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, (m) => marca("correo", m))
    // Cédula (10), RUC (13) y teléfonos: cualquier tira larga de cifras.
    .replace(/\+?\d[\d\s().-]{7,}\d/g, (m) => marca("número", m));

  // Los nombres más largos primero: «María Salazar» antes que «María».
  const partes = new Set<string>();
  for (const n of nombres) {
    const limpio = (n ?? "").trim();
    if (limpio.length < 3) continue;
    partes.add(limpio);
    for (const p of limpio.split(/\s+/)) if (p.length > 2) partes.add(p);
  }
  for (const parte of [...partes].sort((a, b) => b.length - a.length)) {
    t = t.replace(new RegExp(`(?<![\\p{L}])${patronSinTildes(parte)}(?![\\p{L}])`, "giu"), (m) => marca("persona", m));
  }
  return { texto: t, mapa };
}

/** Devuelve cada marca a lo que era. Una marca que el modelo inventó se queda como está. */
export function restaurar(texto: string, mapa: Map<string, string>): string {
  let t = texto;
  for (const [marca, valor] of mapa) t = t.split(marca).join(valor);
  return t;
}
