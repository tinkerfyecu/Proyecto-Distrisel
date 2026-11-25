/**
 * Borra la base de datos local antes de volver a sembrarla.
 *
 * La base corre en modo WAL, así que junto al archivo `.db` viven un `-wal` y
 * un `-shm`. Borrar solo el `.db` deja esos dos huérfanos y SQLite los aplica
 * sobre la base nueva, que queda en un estado incoherente: por eso se eliminan
 * los tres.
 */
import { existsSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const base = resolve(
  process.cwd(),
  process.env.DATABASE_PATH ?? "data/distrisel.db",
);

const removed = [];
for (const suffix of ["", "-wal", "-shm", "-journal"]) {
  const file = `${base}${suffix}`;
  if (existsSync(file)) {
    rmSync(file);
    removed.push(file.split("/").pop());
  }
}

console.log(
  removed.length
    ? `Base de datos eliminada (${removed.join(", ")}).`
    : "No había base de datos que eliminar.",
);
console.log(
  "Detenga el servidor antes de reiniciar la base: una conexión abierta puede volver a crear los archivos.",
);
