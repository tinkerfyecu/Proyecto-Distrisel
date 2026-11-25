/**
 * Empaqueta la plataforma en un ZIP listo para descargar.
 *
 *     node scripts/paquete.mjs
 *
 * Lleva todo lo que hace falta para levantarla —código, semilla, fotografías de
 * los equipos, Dockerfile, README— y nada de lo que se genera: ni
 * `node_modules`, ni `.next`, ni la base de datos, ni los originales de las
 * fotografías, que pesan megas y se rehacen desde los recortes.
 *
 * La lista de archivos la da `git archive`, es decir, lo que está versionado.
 * Eso evita el error clásico de repartir una carpeta con basura local dentro o,
 * peor, sin algo que solo existía en esta máquina. Se añade aparte la
 * demostración compilada (`demo/distrisel-demo.html`), que no se versiona pero
 * es justo lo que se enseña por enlace.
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

// La demostración compilada no se versiona, pero es lo que se enseña.
const demo = path.join(RAIZ, "demo", "distrisel-demo.html");
if (existsSync(demo)) {
  // Sin `-j`: tiene que quedar dentro de demo/, no en la raíz del ZIP.
  execFileSync("zip", ["-q", destino, "demo/distrisel-demo.html"], { cwd: RAIZ });
  console.log("  · incluida la demostración compilada (demo/distrisel-demo.html)");
} else {
  console.log("  · sin demostración compilada: ejecute `node demo/build.mjs` si la quiere dentro");
}

const mb = (statSync(destino).size / 1024 / 1024).toFixed(1);
console.log(`\n${path.relative(RAIZ, destino)} — ${mb} MB`);
console.log("Para levantarlo:  npm install && npm run setup && npm run build && npm start");
console.log('Primer administrador: npm run usuario crear <correo> "Nombre" admin');
console.log("Para enseñarlo con datos de muestra, en lugar de setup: npm run setup:demo");
