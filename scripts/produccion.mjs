/**
 * Deja la base lista para publicar: el contenido de Distrisel —catálogo,
 * preguntas frecuentes, ajustes, respuestas predefinidas y fotografías de los
 * equipos— y **ninguna cuenta**.
 *
 * El primer administrador se crea después, desde la consola del servidor, con
 * una contraseña provisional que se enseña una sola vez:
 *
 *   node scripts/usuarios.mjs crear <correo> "<Nombre>" admin
 *
 * Antes esta orden sembraba la demostración entera y retiraba después las
 * cuentas de muestra, y dejaba una cuenta de arranque «admin» / «admin». Ya no:
 * el contenido sale de `scripts/contenido.mjs`, el mismo que usa la siembra de
 * demostración, y en producción no existe ninguna contraseña por defecto.
 *
 *   npm run db:produccion
 *
 * Borra lo que haya. No se ejecuta sobre una base en uso.
 */
import { existsSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import Database from "better-sqlite3";

// La misma variable que lee la plataforma (src/lib/db.ts). En el servidor
// apunta al volumen persistente; si este guion leyera otra, escribiría en un
// archivo que la plataforma no mira y crear una cuenta no haría nada visible.
const RUTA = process.env.DATABASE_PATH || process.env.DB || "data/distrisel.db";

// La clave de sesión primero: sin ella la plataforma se niega a arrancar en
// producción, y es mejor enterarse aquí que al abrir la pantalla de acceso.
execFileSync("node", ["scripts/ensure-env.mjs"], { stdio: "inherit" });

/*
 * Esto borra la base entera. Sobre una instalación de demostración es lo que se
 * quiere; sobre una en uso, se llevaría los clientes, los pedidos y los tickets
 * de verdad. Así que se niega si encuentra cuentas que no son las de la
 * demostración, salvo que se le pida expresamente con --forzar.
 */
const CORREOS_DEMO = new Set([
  "admin@distrisel.com.ec",
  "soporte@distrisel.com.ec",
  "ventas@distrisel.com.ec",
  "cliente@navieraguayas.com",
  "compras@navieraguayas.com",
  "compras@cementoslitoral.com",
  "operaciones@pesqueramanta.com",
  // La de arranque: volver a preparar una base recién publicada no pierde nada.
  "admin",
]);

if (existsSync(RUTA) && !process.argv.includes("--forzar")) {
  let reales = [];
  try {
    const previa = new Database(RUTA, { readonly: true });
    reales = previa
      .prepare("SELECT email FROM users")
      .all()
      .map((f) => f.email)
      .filter((correo) => !CORREOS_DEMO.has(correo));
    previa.close();
  } catch {
    // Un archivo que no es una base o sin la tabla de cuentas: nada que proteger.
  }
  if (reales.length) {
    console.error(`\n${RUTA} tiene ${reales.length} cuenta(s) reales, por ejemplo ${reales[0]}.`);
    console.error("Esta orden borra la base entera: se llevaría clientes, pedidos y tickets.\n");
    console.error("Para gestionar cuentas sin borrar nada:  npm run usuario listar");
    console.error("Si de verdad quiere empezar de cero:     npm run db:produccion -- --forzar\n");
    process.exit(1);
  }
}

if (existsSync(RUTA)) {
  console.log(`Se retira la base anterior (${RUTA}).`);
  for (const sufijo of ["", "-wal", "-shm"]) rmSync(RUTA + sufijo, { force: true });
}

// La plataforma crea el esquema al abrir la base: el mismo módulo y la misma
// ruta que leerá el servidor, así que no puede quedar una tabla de menos.
process.env.DATABASE_PATH = RUTA;
const { db } = await import("../src/lib/db.ts");
const contenido = await import("./contenido.mjs");

const sembrado = db.transaction(() => ({
  productos: contenido.sembrarProductos(db),
  preguntas: contenido.sembrarPreguntas(db),
  ajustes: contenido.sembrarAjustes(db),
  predefinidas: contenido.sembrarPredefinidas(db),
  fotos: contenido.sembrarFotos(db),
}))();

console.log(`Base lista para publicar (${RUTA}).

  productos ............. ${sembrado.productos}
  preguntas frecuentes .. ${sembrado.preguntas}
  respuestas predefinidas ${sembrado.predefinidas}
  fotos de equipos ...... ${sembrado.fotos}
  ajustes ............... ${sembrado.ajustes}
  cuentas ............... 0

Cree el primer administrador desde la consola del servidor:

  node scripts/usuarios.mjs crear <correo> "<Nombre>" admin

o, con Docker:

  docker compose exec distrisel node scripts/usuarios.mjs crear <correo> "<Nombre>" admin

Enseña una contraseña provisional una sola vez. Al entrar, la plataforma pide
una propia y activar la verificación en dos pasos antes de dejar pasar.
`);

db.close();
