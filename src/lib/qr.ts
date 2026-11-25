/**
 * Generador de códigos QR (modo byte, corrección M, versiones 1 a 10).
 *
 * Se escribe a mano en lugar de traer una biblioteca porque el mismo código
 * tiene que correr en tres sitios: el servidor, el navegador de administración
 * y la demostración de un solo archivo, que no puede depender de nada externo.
 * No usa ninguna API de Node ni del navegador, así que `demo/build.mjs` lo
 * copia tal cual.
 *
 * Solo cubre lo que hace falta para una dirección `otpauth://` (unos 150
 * caracteres); por eso se queda en la versión 10 y en el nivel de corrección M.
 */

/* ------------------------------------------------------------ GF(256) ---- */

// Campo de Galois con el polinomio 0x11D, el que fija la norma para QR.
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function multiplicar(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

/** Polinomio generador para `grado` codewords de corrección. */
function generador(grado: number): Uint8Array {
  let poli = new Uint8Array([1]);
  for (let i = 0; i < grado; i++) {
    const siguiente = new Uint8Array(poli.length + 1);
    for (let j = 0; j < poli.length; j++) {
      siguiente[j] ^= poli[j];
      siguiente[j + 1] ^= multiplicar(poli[j], EXP[i]);
    }
    poli = siguiente;
  }
  return poli;
}

/** Resto de dividir los datos por el generador: los codewords de corrección. */
function correccion(datos: Uint8Array, cantidad: number): Uint8Array {
  const gen = generador(cantidad);
  const resto = new Uint8Array(datos.length + cantidad);
  resto.set(datos);
  for (let i = 0; i < datos.length; i++) {
    const factor = resto[i];
    if (factor === 0) continue;
    for (let j = 0; j < gen.length; j++) {
      resto[i + j] ^= multiplicar(gen[j], factor);
    }
  }
  return resto.slice(datos.length);
}

/* ------------------------------------------------ tablas de la norma ----- */

interface Bloques {
  /** Codewords de corrección por bloque. */
  ec: number;
  /** Grupos de bloques: [cuántos bloques, cuántos datos cada uno]. */
  grupos: [number, number][];
}

// Nivel de corrección M, versiones 1 a 10.
const BLOQUES_M: Bloques[] = [
  { ec: 10, grupos: [[1, 16]] },
  { ec: 16, grupos: [[1, 28]] },
  { ec: 26, grupos: [[1, 44]] },
  { ec: 18, grupos: [[2, 32]] },
  { ec: 24, grupos: [[2, 43]] },
  { ec: 16, grupos: [[4, 27]] },
  { ec: 18, grupos: [[4, 31]] },
  { ec: 22, grupos: [[2, 38], [2, 39]] },
  { ec: 22, grupos: [[3, 36], [2, 37]] },
  { ec: 26, grupos: [[4, 43], [1, 44]] },
];

// Centros de los patrones de alineación por versión.
const ALINEACION: number[][] = [
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
];

function datosTotales(v: Bloques): number {
  return v.grupos.reduce((suma, [n, d]) => suma + n * d, 0);
}

/** Cuántos bytes de contenido caben, descontando cabecera y contador. */
function capacidad(version: number): number {
  const bits = datosTotales(BLOQUES_M[version - 1]) * 8;
  const cabecera = 4 + (version >= 10 ? 16 : 8);
  return Math.floor((bits - cabecera) / 8);
}

/* ------------------------------------------------------------- BCH ------- */

/** Resto BCH: se usa para la información de formato y la de versión. */
function bch(valor: number, generadorBch: number, grado: number): number {
  let resto = valor << grado;
  const ancho = 32 - Math.clz32(generadorBch);
  while (32 - Math.clz32(resto) >= ancho) {
    resto ^= generadorBch << (32 - Math.clz32(resto) - ancho);
  }
  return resto;
}

/* ------------------------------------------------------- construcción ---- */

type Matriz = Int8Array[]; // -1 sin asignar, 0 claro, 1 oscuro

function nuevaMatriz(lado: number): Matriz {
  return Array.from({ length: lado }, () => new Int8Array(lado).fill(-1));
}

function ponerBuscador(m: Matriz, fila: number, col: number): void {
  for (let f = -1; f <= 7; f++) {
    for (let c = -1; c <= 7; c++) {
      const ff = fila + f;
      const cc = col + c;
      if (ff < 0 || cc < 0 || ff >= m.length || cc >= m.length) continue;
      const borde = f === -1 || f === 7 || c === -1 || c === 7;
      const dentro = f >= 2 && f <= 4 && c >= 2 && c <= 4;
      const marco = f >= 0 && f <= 6 && c >= 0 && c <= 6 && (f === 0 || f === 6 || c === 0 || c === 6);
      m[ff][cc] = borde ? 0 : marco || dentro ? 1 : 0;
    }
  }
}

function ponerPatrones(m: Matriz, version: number): void {
  const lado = m.length;
  ponerBuscador(m, 0, 0);
  ponerBuscador(m, 0, lado - 7);
  ponerBuscador(m, lado - 7, 0);

  // Líneas de sincronía.
  for (let i = 8; i < lado - 8; i++) {
    const v = i % 2 === 0 ? 1 : 0;
    if (m[6][i] === -1) m[6][i] = v;
    if (m[i][6] === -1) m[i][6] = v;
  }

  // Patrones de alineación, salvo donde chocan con los buscadores.
  const centros = ALINEACION[version - 1];
  for (const f of centros) {
    for (const c of centros) {
      if ((f === 6 && c === 6) || (f === 6 && c === lado - 7) || (f === lado - 7 && c === 6)) {
        continue;
      }
      for (let df = -2; df <= 2; df++) {
        for (let dc = -2; dc <= 2; dc++) {
          const anillo = Math.max(Math.abs(df), Math.abs(dc));
          m[f + df][c + dc] = anillo === 1 ? 0 : 1;
        }
      }
    }
  }

  // Módulo siempre oscuro.
  m[lado - 8][8] = 1;

  // Se reservan las casillas de la información de formato.
  for (let i = 0; i < 9; i++) {
    if (m[8][i] === -1) m[8][i] = 0;
    if (m[i][8] === -1) m[i][8] = 0;
  }
  for (let i = 0; i < 8; i++) {
    if (m[8][lado - 1 - i] === -1) m[8][lado - 1 - i] = 0;
    if (m[lado - 1 - i][8] === -1) m[lado - 1 - i][8] = 0;
  }

  // La información de versión solo existe desde la 7.
  if (version >= 7) {
    const info = (version << 12) | bch(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const bit = (info >> i) & 1;
      const f = Math.floor(i / 3);
      const c = lado - 11 + (i % 3);
      m[f][c] = bit;
      m[c][f] = bit;
    }
  }
}

/** Casillas que no llevan datos: las fija `ponerPatrones`. */
function reservadas(version: number): boolean[][] {
  const lado = 17 + 4 * version;
  const m = nuevaMatriz(lado);
  ponerPatrones(m, version);
  return m.map((fila) => Array.from(fila, (v) => v !== -1));
}

function ponerFormato(m: Matriz, mascara: number): void {
  const lado = m.length;
  // Nivel M son los bits 00; el XOR 0x5412 lo exige la norma.
  const datos = (0b00 << 3) | mascara;
  const info = (((datos << 10) | bch(datos, 0x537, 10)) ^ 0x5412) & 0x7fff;

  // El orden importa y no es simétrico: el bit i va a una casilla distinta en
  // cada copia, y la primera sube por la columna 8 mientras la segunda avanza
  // por la fila 8. Intercambiar fila y columna produce un código que se dibuja
  // igual de bien y que ningún lector reconoce.
  for (let i = 0; i < 15; i++) {
    const bit = (info >> i) & 1;

    // Primera copia, rodeando el buscador superior izquierdo.
    if (i < 6) m[i][8] = bit;
    else if (i === 6) m[7][8] = bit;
    else if (i === 7) m[8][8] = bit;
    else if (i === 8) m[8][7] = bit;
    else m[8][14 - i] = bit;

    // Segunda copia, repartida entre los otros dos buscadores.
    if (i < 8) m[8][lado - 1 - i] = bit;
    else m[lado - 15 + i][8] = bit;
  }
}

function aplicarMascara(fila: number, col: number, mascara: number): boolean {
  switch (mascara) {
    case 0: return (fila + col) % 2 === 0;
    case 1: return fila % 2 === 0;
    case 2: return col % 3 === 0;
    case 3: return (fila + col) % 3 === 0;
    case 4: return (Math.floor(fila / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5: return ((fila * col) % 2) + ((fila * col) % 3) === 0;
    case 6: return (((fila * col) % 2) + ((fila * col) % 3)) % 2 === 0;
    default: return (((fila + col) % 2) + ((fila * col) % 3)) % 2 === 0;
  }
}

/** Las cuatro penalizaciones de la norma; gana la máscara con menos. */
function penalizacion(m: Matriz): number {
  const lado = m.length;
  let total = 0;

  // 1: rachas de cinco o más del mismo color.
  for (let i = 0; i < lado; i++) {
    for (const porFilas of [true, false]) {
      let color = -1;
      let racha = 0;
      for (let j = 0; j < lado; j++) {
        const v = porFilas ? m[i][j] : m[j][i];
        if (v === color) {
          racha++;
          if (racha === 5) total += 3;
          else if (racha > 5) total += 1;
        } else {
          color = v;
          racha = 1;
        }
      }
    }
  }

  // 2: bloques de 2x2 del mismo color.
  for (let f = 0; f < lado - 1; f++) {
    for (let c = 0; c < lado - 1; c++) {
      const v = m[f][c];
      if (v === m[f][c + 1] && v === m[f + 1][c] && v === m[f + 1][c + 1]) total += 3;
    }
  }

  // 3: la secuencia que se confunde con un buscador.
  const patron = [1, 0, 1, 1, 1, 0, 1];
  const claro = [0, 0, 0, 0];
  const coincide = (leer: (i: number) => number, inicio: number, seq: number[]) =>
    seq.every((v, k) => leer(inicio + k) === v);
  for (let i = 0; i < lado; i++) {
    for (const porFilas of [true, false]) {
      const leer = (j: number) => (j < 0 || j >= lado ? -1 : porFilas ? m[i][j] : m[j][i]);
      for (let j = 0; j < lado; j++) {
        if (!coincide(leer, j, patron)) continue;
        if (coincide(leer, j - 4, claro) || coincide(leer, j + 7, claro)) total += 40;
      }
    }
  }

  // 4: desequilibrio entre claro y oscuro.
  let oscuros = 0;
  for (const fila of m) for (const v of fila) if (v === 1) oscuros++;
  const porcentaje = (oscuros * 100) / (lado * lado);
  total += Math.floor(Math.abs(porcentaje - 50) / 5) * 10;

  return total;
}

/* ------------------------------------------------------------ público ---- */

/** Matriz de módulos (true = oscuro) para el texto dado. */
export function matrizQr(texto: string): boolean[][] {
  const bytes = new TextEncoder().encode(texto);

  const version = BLOQUES_M.findIndex((_, i) => bytes.length <= capacidad(i + 1)) + 1;
  if (version === 0) {
    throw new Error(`El texto no cabe en un QR de versión 10 (${bytes.length} bytes).`);
  }

  const plan = BLOQUES_M[version - 1];
  const totalDatos = datosTotales(plan);

  // Flujo de bits: modo byte, longitud, contenido, terminador y relleno.
  const bits: number[] = [];
  const empujar = (valor: number, ancho: number) => {
    for (let i = ancho - 1; i >= 0; i--) bits.push((valor >> i) & 1);
  };
  empujar(0b0100, 4);
  empujar(bytes.length, version >= 10 ? 16 : 8);
  for (const b of bytes) empujar(b, 8);
  empujar(0, Math.min(4, totalDatos * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const datos = new Uint8Array(totalDatos);
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    datos[i / 8] = byte;
  }
  // Relleno alterno que fija la norma.
  for (let i = bits.length / 8, alterna = 0; i < totalDatos; i++, alterna++) {
    datos[i] = alterna % 2 === 0 ? 0xec : 0x11;
  }

  // Se reparte en bloques y se calcula la corrección de cada uno.
  const bloquesDatos: Uint8Array[] = [];
  const bloquesEc: Uint8Array[] = [];
  let cursor = 0;
  for (const [cuantos, largo] of plan.grupos) {
    for (let i = 0; i < cuantos; i++) {
      const trozo = datos.slice(cursor, cursor + largo);
      cursor += largo;
      bloquesDatos.push(trozo);
      bloquesEc.push(correccion(trozo, plan.ec));
    }
  }

  // Entrelazado: primero un codeword de cada bloque, luego el siguiente.
  const secuencia: number[] = [];
  const masLargo = Math.max(...bloquesDatos.map((b) => b.length));
  for (let i = 0; i < masLargo; i++) {
    for (const b of bloquesDatos) if (i < b.length) secuencia.push(b[i]);
  }
  for (let i = 0; i < plan.ec; i++) {
    for (const b of bloquesEc) secuencia.push(b[i]);
  }

  const lado = 17 + 4 * version;
  const fija = reservadas(version);
  const base = nuevaMatriz(lado);
  ponerPatrones(base, version);

  // Recorrido en zigzag desde abajo a la derecha, saltando la columna 6.
  const colocar = (m: Matriz, mascara: number) => {
    let bit = 0;
    let subiendo = true;
    for (let col = lado - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (let paso = 0; paso < lado; paso++) {
        const fila = subiendo ? lado - 1 - paso : paso;
        for (const c of [col, col - 1]) {
          if (fija[fila][c]) continue;
          const valor =
            bit < secuencia.length * 8
              ? (secuencia[bit >> 3] >> (7 - (bit & 7))) & 1
              : 0;
          bit++;
          m[fila][c] = aplicarMascara(fila, c, mascara) ? valor ^ 1 : valor;
        }
      }
      subiendo = !subiendo;
    }
  };

  let mejor: Matriz | null = null;
  let mejorPena = Infinity;
  for (let mascara = 0; mascara < 8; mascara++) {
    const m = base.map((fila) => Int8Array.from(fila));
    colocar(m, mascara);
    ponerFormato(m, mascara);
    const pena = penalizacion(m);
    if (pena < mejorPena) {
      mejorPena = pena;
      mejor = m;
    }
  }

  return mejor!.map((fila) => Array.from(fila, (v) => v === 1));
}

/**
 * El QR como SVG. Se dibuja con un solo `path` —un trazo por módulo oscuro—
 * para que pese poco y se pueda incrustar como `data:` sin exceso.
 */
export function svgQr(texto: string, opciones: { margen?: number } = {}): string {
  const margen = opciones.margen ?? 4;
  const matriz = matrizQr(texto);
  const lado = matriz.length + margen * 2;

  const trazos: string[] = [];
  for (let f = 0; f < matriz.length; f++) {
    for (let c = 0; c < matriz.length; c++) {
      if (matriz[f][c]) trazos.push(`M${c + margen} ${f + margen}h1v1h-1z`);
    }
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" ` +
    `shape-rendering="crispEdges" role="img" aria-label="Código QR de configuración">` +
    `<rect width="${lado}" height="${lado}" fill="#ffffff"/>` +
    `<path fill="#000000" d="${trazos.join("")}"/>` +
    `</svg>`
  );
}
