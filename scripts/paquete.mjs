/**
 * Empaqueta la plataforma en un ZIP listo para descargar.
 *
 *     node scripts/paquete.mjs
 *
 * Es el paquete de producción: lleva todo lo que hace falta para compilarla,
 * desplegarla, probarla y mantenerla —código, contenido de partida, fotografías
 * de los equipos, Dockerfile, Caddyfile, docker-compose, recorridos, README— y
 * nada de lo que se genera ni de lo que no es del sitio: ni `node_modules`, ni
 * `.next`, ni bases de datos, ni copias, ni `.env`, ni la demostración de un solo
 * archivo, ni las notas de trabajo, ni la documentación privada (va aparte).
 *
 * La lista de archivos la da `git archive`, es decir, lo que está versionado
 * salvo lo que `.gitattributes` marca con `export-ignore`.
 * Eso evita el error clásico de repartir una carpeta con basura local dentro o,
 * peor, sin algo que solo existía en esta máquina.
 *
 * El nombre lleva la fecha y el commit, para saber qué versión es cada copia.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, existsSync, statSync, rmSync } from "node:fs";
import path from "node:path";

const RAIZ = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const SALIDA = path.join(RAIZ, "paquetes");

const git = (...args) => execFileSync("git", args, { cwd: RAIZ, encoding: "utf8" }).trim();

const commit = git("rev-parse", "--short", "HEAD");
const fecha = new Date().toISOString().slice(0, 10);
const nombre = `distrisel-${fecha}-${commit}.zip`;
const destino = path.join(SALIDA, nombre);

mkdirSync(SALIDA, { recursive: true });
if (existsSync(destino)) rmSync(destino);

// Lo versionado, tal como está en el árbol de trabajo. Se avisa si hay cambios
// sin confirmar: el paquete saldría sin ellos y la sorpresa llega después.
const sucio = git("status", "--porcelain");
if (sucio) {
  console.log("Aviso: hay cambios sin confirmar; el paquete lleva lo que está en el último commit.\n");
}

execFileSync("git", ["archive", "--format=zip", "-o", destino, "HEAD"], { cwd: RAIZ });

const mb = (statSync(destino).size / 1024 / 1024).toFixed(1);
console.log(`\n${path.relative(RAIZ, destino)} — ${mb} MB`);
console.log("Producción: README, «Producción en AWS Lightsail» (docker-compose.produccion.yml).");
