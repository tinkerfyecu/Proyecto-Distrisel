/**
 * Para las órdenes de consola: la misma SESSION_SECRET que usa el servidor.
 *
 * En producción la variable llega del `.env` del servidor y `docker compose exec`
 * la hereda. Si el contenedor la generó él mismo —sin `.env`, para probar en
 * local—, vive en el volumen, junto a la base, y se lee de ahí. Sin esto la orden
 * sellaría la bitácora con otra clave, y en producción se negaría a seguir
 * (ver src/lib/clave-servidor.ts).
 *
 * Se importa la primera, antes que cualquier módulo que derive claves.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

if (!process.env.SESSION_SECRET) {
  const base = path.resolve(process.env.DATABASE_PATH || process.env.DB || "data/distrisel.db");
  const archivo = path.join(path.dirname(base), "session-secret");
  if (existsSync(archivo)) process.env.SESSION_SECRET = readFileSync(archivo, "utf8").trim();
}

// Una instalación sin Docker la tiene en .env.local, como la plataforma.
if (!process.env.SESSION_SECRET && existsSync(".env.local")) {
  const m = readFileSync(".env.local", "utf8").match(/^SESSION_SECRET=(.+)$/m);
  if (m) process.env.SESSION_SECRET = m[1].trim().replace(/^["']|["']$/g, "");
}

// En producción, sin clave no se toca nada: la orden se pararía a mitad —con la
// cuenta ya escrita y sin su entrada en la bitácora— al ir a sellarla.
if (!process.env.SESSION_SECRET && process.env.NODE_ENV === "production") {
  console.error(
    "SESSION_SECRET no está definida y no hay ninguna guardada junto a la base.\n" +
      "Lance la orden donde corre la plataforma, con su mismo .env:\n" +
      "  docker compose exec distrisel node scripts/usuarios.mjs …",
  );
  process.exit(1);
}
