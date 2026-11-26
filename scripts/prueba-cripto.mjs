/**
 * Comprobación de los dos módulos de criptografía, sin navegador ni servidor.
 *
 * Son el único código del proyecto que no se puede verificar mirando la
 * pantalla: seis dígitos correctos y seis equivocados se ven igual. Por eso se
 * contrastan contra algo ajeno —los vectores oficiales del RFC 6238 y el
 * decodificador jsQR—, no contra sí mismos.
 *
 *   PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install --no-save jsqr
 *   node --experimental-strip-types scripts/prueba-cripto.mjs
 */

import assert from "node:assert/strict";

// Decodificador ajeno, solo para comprobar. Como playwright, no es dependencia
// del proyecto, y un `npm install` posterior que guarde dependencias lo borra.
const jsQR = await import("jsqr").then((m) => m.default).catch(() => {
  console.error(
    "Falta jsqr. Instálelo sin guardarlo:\n" +
      "  PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install --no-save jsqr",
  );
  process.exit(1);
});
import { aBase32, codigoPara, verificarCodigo, generarSecreto, uriOtpauth, cifrarSecreto, descifrarSecreto, deBase32 } from "../src/lib/totp.ts";
import { matrizQr } from "../src/lib/qr.ts";

let ok = 0;
const check = (nombre, fn) => { fn(); ok++; console.log("  ✓", nombre); };

console.log("RFC 6238, vectores oficiales (SHA1):");
// Semilla del RFC: "12345678901234567890" en ASCII.
const semilla = aBase32(new TextEncoder().encode("12345678901234567890"));
// El RFC publica 8 dígitos; los nuestros son los 6 últimos.
const vectores = [
  [59, "94287082"],
  [1111111109, "07081804"],
  [1111111111, "14050471"],
  [1234567890, "89005924"],
  [2000000000, "69279037"],
  [20000000000, "65353130"],
];
for (const [t, esperado8] of vectores) {
  check(`t=${t} → ${esperado8.slice(2)}`, () => {
    const paso = Math.floor(t / 30);
    assert.equal(codigoPara(semilla, paso), esperado8.slice(2));
  });
}

console.log("base32 ida y vuelta:");
check("decodifica lo que codifica", () => {
  for (let i = 0; i < 200; i++) {
    const bytes = Buffer.from(Array.from({ length: 1 + (i % 25) }, () => (i * 37 + 11) % 256));
    assert.equal(Buffer.compare(deBase32(aBase32(bytes)), bytes), 0);
  }
});
check("ignora espacios y minúsculas", () => {
  const s = generarSecreto();
  const sucio = s.toLowerCase().replace(/(.{4})/g, "$1 ");
  assert.equal(Buffer.compare(deBase32(sucio), deBase32(s)), 0);
});

console.log("verificación:");
const secreto = generarSecreto();
const ahora = Date.now();
const pasoAhora = Math.floor(ahora / 1000 / 30);
check("acepta el código del momento", () => {
  assert.equal(verificarCodigo(secreto, codigoPara(secreto, pasoAhora), { ahora }), pasoAhora);
});
check("acepta un paso de desfase en cada sentido", () => {
  assert.equal(verificarCodigo(secreto, codigoPara(secreto, pasoAhora - 1), { ahora }), pasoAhora - 1);
  assert.equal(verificarCodigo(secreto, codigoPara(secreto, pasoAhora + 1), { ahora }), pasoAhora + 1);
});
check("rechaza dos pasos de desfase", () => {
  assert.equal(verificarCodigo(secreto, codigoPara(secreto, pasoAhora - 2), { ahora }), null);
  assert.equal(verificarCodigo(secreto, codigoPara(secreto, pasoAhora + 2), { ahora }), null);
});
check("rechaza el reenvío del mismo código", () => {
  const codigo = codigoPara(secreto, pasoAhora);
  assert.equal(verificarCodigo(secreto, codigo, { ahora, ultimoPaso: pasoAhora }), null);
});
check("rechaza un código de otro secreto", () => {
  assert.equal(verificarCodigo(secreto, codigoPara(generarSecreto(), pasoAhora), { ahora }), null);
});
check("rechaza longitudes que no son seis", () => {
  assert.equal(verificarCodigo(secreto, "12345", { ahora }), null);
  assert.equal(verificarCodigo(secreto, "1234567", { ahora }), null);
  assert.equal(verificarCodigo(secreto, "", { ahora }), null);
});

console.log("cifrado del secreto:");
check("descifra lo que cifra", () => {
  assert.equal(descifrarSecreto(cifrarSecreto(secreto)), secreto);
});
check("no guarda el secreto en claro", () => {
  assert.ok(!cifrarSecreto(secreto).includes(secreto.slice(0, 12)));
});
check("dos cifrados del mismo secreto no coinciden", () => {
  assert.notEqual(cifrarSecreto(secreto), cifrarSecreto(secreto));
});
check("un texto manipulado no descifra", () => {
  const guardado = cifrarSecreto(secreto);
  const partes = guardado.split(".");
  const datos = Buffer.from(partes[2], "base64");
  datos[0] ^= 1;
  partes[2] = datos.toString("base64");
  assert.equal(descifrarSecreto(partes.join(".")), null);
});

console.log("QR (se decodifica con jsQR, otra implementación):");
function decodificar(texto) {
  const matriz = matrizQr(texto);
  const escala = 5;
  const margen = 4 * escala;
  const lado = matriz.length * escala + margen * 2;
  const pixeles = new Uint8ClampedArray(lado * lado * 4).fill(255);
  for (let f = 0; f < matriz.length; f++) {
    for (let c = 0; c < matriz.length; c++) {
      if (!matriz[f][c]) continue;
      for (let df = 0; df < escala; df++) {
        for (let dc = 0; dc < escala; dc++) {
          const i = ((margen + f * escala + df) * lado + margen + c * escala + dc) * 4;
          pixeles[i] = pixeles[i + 1] = pixeles[i + 2] = 0;
        }
      }
    }
  }
  const leido = jsQR(pixeles, lado, lado);
  return leido ? leido.data : null;
}

check("una dirección otpauth real se vuelve a leer", () => {
  const uri = uriOtpauth("ana.villacis@distrisel.com.ec", secreto);
  assert.equal(decodificar(uri), uri);
});
check("los correos largos también", () => {
  const uri = uriOtpauth("coordinacion.de.despachos.guayaquil@distrisel.com.ec", generarSecreto());
  assert.equal(decodificar(uri), uri);
});
check("textos de varios tamaños (versiones 1 a 10)", () => {
  for (const largo of [1, 10, 40, 80, 120, 160, 200]) {
    const texto = "D".repeat(largo);
    assert.equal(decodificar(texto), texto, `falla con ${largo} caracteres`);
  }
});
check("acentos y eñes sobreviven (UTF-8)", () => {
  const texto = "Distrisel S.A. — combustible, Guayaquil, año 2026 ñÑáé";
  assert.equal(decodificar(texto), texto);
});

/* ------------------------------------------------ ventana de la sesión --- */

console.log("caducidad de la sesión:");
// Se importa aquí, después de fijar la ventana: el módulo la lee al cargarse.
process.env.SESSION_IDLE_MINUTES = "30";
const { caducidad, topePara, MAXIMO_PERSONAL_SEGUNDOS, MAXIMO_CLIENTE_SEGUNDOS, INACTIVIDAD_SEGUNDOS } =
  await import("../src/lib/session.ts");

const ahoraS = Math.floor(Date.now() / 1000);
const sesion = (role, desdeActividad, desdeInicio = desdeActividad) => ({
  uid: 1, email: "a@b.c", name: "A", role,
  act: ahoraS - desdeActividad,
  ini: ahoraS - desdeInicio,
});

check("una sesión recién usada sigue viva", () => {
  assert.equal(caducidad(sesion("admin", 5), ahoraS), null);
});
check("a los 29 minutos sin actividad todavía vale", () => {
  assert.equal(caducidad(sesion("admin", 29 * 60), ahoraS), null);
});
check("a los 30 caduca por inactividad", () => {
  assert.equal(caducidad(sesion("admin", INACTIVIDAD_SEGUNDOS), ahoraS), "inactividad");
});
check("el tope absoluto del personal son 12 horas", () => {
  assert.equal(topePara("admin"), MAXIMO_PERSONAL_SEGUNDOS);
  assert.equal(topePara("employee"), MAXIMO_PERSONAL_SEGUNDOS);
  assert.equal(MAXIMO_PERSONAL_SEGUNDOS, 12 * 60 * 60);
});
check("y caduca aunque se esté usando sin parar", () => {
  // Actividad hace un segundo, pero la sesión empezó hace trece horas: esto es
  // lo único que impide que una pestaña que se refresca sola viva para siempre,
  // y es lo que el propio vencimiento del JWT no cubre, porque se renueva.
  assert.equal(caducidad(sesion("admin", 1, 13 * 60 * 60), ahoraS), "maximo");
});
check("los clientes tienen un tope más largo", () => {
  assert.equal(topePara("customer"), MAXIMO_CLIENTE_SEGUNDOS);
  assert.equal(caducidad(sesion("customer", 1, 13 * 60 * 60), ahoraS), null);
  assert.equal(caducidad(sesion("customer", 1, 8 * 24 * 60 * 60), ahoraS), "maximo");
});
check("la inactividad pesa más que el tope, para explicarlo mejor", () => {
  assert.equal(caducidad(sesion("admin", 40 * 60, 13 * 60 * 60), ahoraS), "inactividad");
});

{
  const { spawnSync } = await import("node:child_process");
  const leer = (minutos) =>
    spawnSync(process.execPath, ["--input-type=module", "-e",
      'const { INACTIVIDAD_SEGUNDOS } = await import("./src/lib/session.ts"); console.log(INACTIVIDAD_SEGUNDOS);'],
      { env: { ...process.env, SESSION_IDLE_MINUTES: minutos }, encoding: "utf8" }).stdout.trim();
  const corta = leer("1");
  const larga = leer("600");
  check("la ventana de inactividad solo se acorta: una variable de pruebas no la alarga", () => {
    assert.equal(corta, "60");
    assert.equal(larga, "1800");
  });
}

/* Las dos órdenes que preparan la base. No necesitan servidor, pero sí una
   base propia: se trabaja en un directorio temporal para no tocar la de verdad. */
console.log("\nSiembras:");
{
  const { spawnSync } = await import("node:child_process");
  const { mkdtempSync, rmSync, existsSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const Database = (await import("better-sqlite3")).default;

  const carpeta = mkdtempSync(join(tmpdir(), "distrisel-siembra-"));
  const ruta = join(carpeta, "prueba.db");
  const correr = (args, entorno = {}) =>
    spawnSync(process.execPath, args, {
      env: { ...process.env, DATABASE_PATH: ruta, ...entorno },
      encoding: "utf8",
    });

  check("la siembra de demostración se niega a correr en producción", () => {
    const r = correr(["--experimental-strip-types", "scripts/seed.ts"], { NODE_ENV: "production" });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /No se ejecuta en producción/);
    // Puede quedar el archivo con el esquema —abrir la base lo crea—, pero sin
    // ni una cuenta: las contraseñas públicas no llegan a escribirse.
    if (existsSync(ruta)) {
      const db = new Database(ruta, { readonly: true });
      const n = db.prepare("SELECT COUNT(*) AS n FROM users").get().n;
      db.close();
      assert.equal(n, 0);
    }
  });

  check("la base de lanzamiento sale con el catálogo, sin empresas y sin ninguna cuenta", () => {
    const r = correr(["scripts/produccion.mjs"], { NODE_ENV: "production" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const db = new Database(ruta, { readonly: true });
    // Ni siquiera la de arranque «admin» / «admin», que hubo: en producción no
    // hay contraseña por defecto; el primer administrador sale de la consola.
    const cuentas = db.prepare("SELECT email FROM users").all();
    assert.deepEqual(cuentas, []);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM empresas").get().n, 0);
    assert.ok(db.prepare("SELECT COUNT(*) AS n FROM products").get().n > 0);
    db.close();
  });

  check("y no se deja repetir encima de cuentas de verdad", () => {
    const db = new Database(ruta);
    db.prepare(
      `INSERT INTO users (email, password_hash, name, role, status)
       VALUES ('gerencia@empresa-real.ec', '$2b$10$abcdefghijklmnopqrstuuabcdefghijklmnopqrstuvwxyz01234', 'Gerencia', 'admin', 'active')`,
    ).run();
    db.close();
    const r = correr(["scripts/produccion.mjs"], { NODE_ENV: "production" });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const despues = new Database(ruta, { readonly: true });
    assert.equal(
      despues.prepare("SELECT COUNT(*) AS n FROM users WHERE email = 'gerencia@empresa-real.ec'").get().n,
      1,
    );
    despues.close();
  });

  rmSync(carpeta, { recursive: true, force: true });
}

/* La comparación de contraseñas, cronometrada aquí y no desde el navegador:
   allí el ruido de pintar cada respuesta (de 50 a 230 ms) tapaba la diferencia. */
console.log("\nContraseñas:");
{
  const bcrypt = (await import("bcryptjs")).default;
  const { compararContrasena } = await import("../src/lib/contrasenas.ts");
  const guardado = bcrypt.hashSync("LaBuena2026!", 10);
  const medir = (fn) => {
    let min = Infinity;
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      fn();
      min = Math.min(min, performance.now() - t0);
    }
    return min;
  };
  compararContrasena("calentar", null); // el señuelo se genera la primera vez

  check("compara bien: la buena entra, la mala no", () => {
    assert.equal(compararContrasena("LaBuena2026!", guardado), true);
    assert.equal(compararContrasena("LaMala2026!", guardado), false);
  });
  check("sin cuenta dice que no, sea cual sea la contraseña", () => {
    assert.equal(compararContrasena("", undefined), false);
    assert.equal(compararContrasena("LaBuena2026!", null), false);
  });
  check("y tarda lo mismo que con cuenta: el reloj no delata quién está registrado", () => {
    const con = medir(() => compararContrasena("LaMala2026!", guardado));
    const sin = medir(() => compararContrasena("LaMala2026!", undefined));
    assert.ok(sin >= con * 0.6, `con cuenta ${con.toFixed(1)} ms, sin ella ${sin.toFixed(1)} ms`);
  });

  // bcrypt no mira más allá del byte 72: por eso una contraseña nueva no puede
  // pasar de ahí, contado en bytes.
  const { contrasenaDemasiadoLarga } = await import("../src/lib/contrasenas.ts");
  check("bcrypt ignora lo que va después del byte 72, y por eso no se admite más", () => {
    const largo = bcrypt.hashSync("a".repeat(72) + "UNO", 4);
    assert.equal(bcrypt.compareSync("a".repeat(72) + "OTRO", largo), true);
    assert.equal(contrasenaDemasiadoLarga("a".repeat(72)), false);
    assert.equal(contrasenaDemasiadoLarga("a".repeat(73)), true);
  });
  check("y cuenta bytes, no letras: una eñe ocupa dos", () => {
    assert.equal(contrasenaDemasiadoLarga("ñ".repeat(36)), false);
    assert.equal(contrasenaDemasiadoLarga("ñ".repeat(37)), true);
  });
}

/* La clave de sesión. En un proceso aparte porque se lee al firmar y hay que
   cambiar NODE_ENV, que este proceso no debe tocar. */
console.log("\nClave de sesión:");
{
  const { spawnSync } = await import("node:child_process");
  const firmar = (secreto) =>
    spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `const { signSession } = await import("./src/lib/session.ts");
         await signSession({ uid: 1, role: "admin", pwd: 0 });
         console.log("firmada");`,
      ],
      { env: { ...process.env, NODE_ENV: "production", SESSION_SECRET: secreto }, encoding: "utf8" },
    );

  check("en producción se niega a firmar con la clave de ejemplo, que está publicada", () => {
    const r = firmar("cambia-esta-clave-por-una-larga-y-aleatoria-en-produccion");
    assert.notEqual(r.status, 0, r.stdout);
    assert.match(r.stderr, /clave de ejemplo/);
  });
  check("ni con la de desarrollo", () => {
    assert.notEqual(firmar("distrisel-clave-de-desarrollo-no-usar-en-produccion").status, 0);
  });
  check("con una propia, firma", () => {
    const r = firmar("Zq3v9Xw2Lr7Tn5Kp8Hs4Jd6Fg1Mb0Ce2Ay7Ux3Wt");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /firmada/);
  });
}

console.log("\nImágenes por sus bytes, no por su etiqueta:");
{
  const { tipoDeImagen } = await import("../src/lib/imagen.ts");
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
  const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
  check("reconoce PNG, JPEG y WebP por su firma", () => {
    assert.equal(tipoDeImagen(png), "image/png");
    assert.equal(tipoDeImagen(jpeg), "image/jpeg");
    assert.equal(tipoDeImagen(webp), "image/webp");
  });
  check("un HTML o un SVG no es una imagen, digan lo que digan", () => {
    assert.equal(tipoDeImagen(new TextEncoder().encode("<html><script>alert(1)</script>")), null);
    assert.equal(tipoDeImagen(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg">')), null);
    assert.equal(tipoDeImagen(new TextEncoder().encode("RIFF\0\0\0\0WAVEfmt ")), null);
    assert.equal(tipoDeImagen(new Uint8Array()), null);
  });
}

console.log("\nSistemas externos solo por https:");
{
  const { direccionSegura } = await import("../src/lib/integraciones/direccion-segura.ts");
  check("https vale", () => assert.equal(direccionSegura("https://api.listosoft.ec/v1"), true));
  check("http hacia fuera no: el token y los datos irían en claro", () => {
    assert.equal(direccionSegura("http://api.listosoft.ec/v1"), false);
    assert.equal(direccionSegura("http://192.168.1.20:8080"), false);
    assert.equal(direccionSegura("ftp://api.listosoft.ec"), false);
    assert.equal(direccionSegura("no es una dirección"), false);
  });
  check("http a la propia máquina sí, que no cruza ninguna red", () => {
    assert.equal(direccionSegura("http://127.0.0.1:3999"), true);
    assert.equal(direccionSegura("http://localhost:3999"), true);
  });
  check("un nombre que solo empieza como localhost no cuela", () => {
    assert.equal(direccionSegura("http://localhost.atacante.com"), false);
    assert.equal(direccionSegura("http://127.0.0.1.atacante.com"), false);
  });
}

console.log("\nA dónde se vuelve tras entrar: solo a este sitio:");
{
  const { destinoSeguro } = await import("../src/lib/destino.ts");
  check("una ruta del sitio vale", () => {
    assert.equal(destinoSeguro("/cuenta/pedidos?estado=pendiente", "/x"), "/cuenta/pedidos?estado=pendiente");
  });
  check("otro sitio no, escrito de ninguna de las formas que el navegador entiende", () => {
    for (const malo of ["https://falso.com", "//falso.com", "/\\falso.com", "/\\/falso.com",
                        "/\t/falso.com", "/\n/falso.com", "javascript:alert(1)", "falso.com"]) {
      assert.equal(destinoSeguro(malo, "/x"), "/x", malo);
    }
  });
}

console.log(`\n${ok} comprobaciones correctas.`);
