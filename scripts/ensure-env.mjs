/**
 * Crea `.env.local` con una clave de sesión aleatoria si todavía no existe.
 *
 * La aplicación se niega a arrancar en producción sin `SESSION_SECRET`, así que
 * este paso evita que la primera ejecución falle sin que quede una clave débil
 * escrita en el repositorio: cada instalación genera la suya.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const target = resolve(process.cwd(), ".env.local");

// En el contenedor la clave llega del entorno (el .env del servidor, vía docker
// compose). Escribir otra en .env.local dejaría dos claves distintas en la misma
// máquina: Next lee las dos y gana la del entorno, pero un guion de consola que
// no la tuviera sellaría la bitácora con la otra.
if (process.env.SESSION_SECRET && !existsSync(target)) {
  console.log("SESSION_SECRET llega del entorno: no se crea .env.local.");
  process.exit(0);
}

// Quien copió `.env.example` tal cual tiene la clave de ejemplo, que está
// publicada. Se cambia por una aleatoria: la aplicación se negaría a arrancar
// en producción con ella, y en desarrollo dejaría firmar sesiones a cualquiera.
const EJEMPLO = /^SESSION_SECRET=cambia-esta-clave-por-una-larga-y-aleatoria-en-produccion\s*$/m;

if (existsSync(target)) {
  const current = readFileSync(target, "utf8");
  if (EJEMPLO.test(current)) {
    writeFileSync(
      target,
      current.replace(EJEMPLO, `SESSION_SECRET=${randomBytes(48).toString("base64")}`),
    );
    console.log("Se sustituyó la SESSION_SECRET de ejemplo por una aleatoria.");
    process.exit(0);
  }
  if (/^SESSION_SECRET=.+/m.test(current)) {
    console.log(".env.local ya existe y define SESSION_SECRET. No se modifica.");
    process.exit(0);
  }
  writeFileSync(
    target,
    `${current.trimEnd()}\nSESSION_SECRET=${randomBytes(48).toString("base64")}\n`,
  );
  console.log("Se añadió SESSION_SECRET al .env.local existente.");
  process.exit(0);
}

writeFileSync(
  target,
  `# Generado automáticamente por \`npm run setup\`.
# Este archivo no se versiona: cada instalación tiene su propia clave.

SESSION_SECRET=${randomBytes(48).toString("base64")}

# Clave de la API de Gemini (Google) para el asistente con IA, de un proyecto
# con facturación activa. Sin ella responde con la base de preguntas frecuentes.
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
`,
);

console.log("Se creó .env.local con una clave de sesión nueva.");
