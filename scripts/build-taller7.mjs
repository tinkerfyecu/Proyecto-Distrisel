import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = fileURLToPath(new URL("../", import.meta.url));
const web = join(root, "taller7-web");
const out = join(web, "out");
// Copia de recursos públicos de la versión validada en el Taller 7.
const sourceRoot = join(web, "source");

function copy(source, target) {
  const dest = join(web, target);
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(join(sourceRoot, source), dest);
}

// Solo se reconstruyen carpetas generadas de la aplicación del taller.
for (const dir of ["src", "public", "out", ".next"]) {
  rmSync(join(web, dir), { recursive: true, force: true });
}
for (const file of ["ui.tsx", "illustrations.tsx", "escena-llegada.tsx", "logo.tsx", "theme-toggle.tsx"]) {
  copy(`src/components/${file}`, `src/components/${file}`);
}
for (const file of ["catalogo-inicial.ts", "contenido-inicial.ts", "equipos.ts", "imagenes.ts", "format.ts", "types.ts", "hojas-seguridad.ts"]) {
  copy(`src/lib/${file}`, `src/lib/${file}`);
}
const css = readFileSync(join(sourceRoot, "src/app/globals.css"), "utf8");
writeFileSync(join(web, "app/globals.css"), css.replace('@import "tailwindcss";', '@import "tailwindcss";\n@source "./";\n@source "../src/components";'));
copy("src/app/icon.svg", "app/icon.svg");
for (const key of ["caldera", "electrica", "naviero", "pesquero"]) copy(`seed/equipos/${key}.jpg`, `public/equipos/${key}.jpg`);
for (const file of ["diesel-2.pdf", "diesel-premium.pdf", "gasolina-extra-con-etanol.pdf"]) copy(`public/hojas-seguridad/${file}`, `public/hojas-seguridad/${file}`);
writeFileSync(join(web, "public/robots.txt"), "User-agent: *\nDisallow: /\n");

// Next se ejecuta en el proyecto estático; usa las dependencias instaladas en la raíz.
const next = join(root, "node_modules/next/dist/bin/next");
const result = spawnSync(process.execPath, [next, "build"], {
  cwd: web, stdio: "inherit", env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
});
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);

if (!existsSync(join(out, "index.html")) || !existsSync(join(out, "_next/static"))) {
  throw new Error("No se generó una exportación estática válida");
}
// Falla antes de publicar si aparece un archivo interno, un mapa de fuentes o una base.
function inspect(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const name = relative(out, path).replaceAll("\\", "/");
    if (entry.isSymbolicLink() || /(^|\/)(?:\.env[^/]*|\.next|server|node_modules|data)(?:\/|$)|\.(?:db|sqlite|sqlite3|pem|map|ts|tsx)(?:$|-)/i.test(name)) {
      throw new Error(`Archivo no publicable: ${name}`);
    }
    if (entry.isDirectory()) inspect(path);
  }
}
inspect(out);
console.log("Exportación estática lista: taller7-web/out");
