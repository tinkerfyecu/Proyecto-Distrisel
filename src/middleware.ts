import { NextResponse, type NextRequest } from "next/server";
import {
  CABECERA_RUTA,
  REFRESCO_MINIMO_SEGUNDOS,
  SESSION_COOKIE,
  ahoraEnSegundos,
  caducidad,
  cookieOptions,
  homeFor,
  signSession,
  verifySession,
} from "@/lib/session";
import type { Role } from "@/lib/types";

/**
 * Guarda de rutas por figura de usuario y reloj de inactividad.
 *
 * El middleware corre en el runtime Edge, así que solo valida la firma del JWT
 * — las comprobaciones contra la base de datos las hace cada página con
 * `requireRole()`. Esto es una primera barrera, no la única.
 *
 * Corre en todo el sitio, no solo en las páginas protegidas, porque si no
 * leer el catálogo durante media hora contaría como estar inactivo y al volver
 * al portal la sesión estaría muerta. Navegar es estar presente.
 */

const GUARDED: { prefix: string; roles: Role[] }[] = [
  { prefix: "/cuenta", roles: ["customer"] },
  { prefix: "/portal", roles: ["employee", "admin"] },
  { prefix: "/admin", roles: ["admin"] },
];

const AUTH_PAGES = ["/ingresar", "/registro"];

/** Las páginas de los enlaces privados, cuya dirección lleva un token. */
const ENLACES_PRIVADOS = ["/cotizacion/", "/seguimiento/"];

/**
 * Política de contenido: qué puede cargar y ejecutar una página.
 *
 * Es la segunda línea contra la inyección de código. Si algún día se cuela un
 * <script> en un texto que la plataforma pinta, el navegador se niega a
 * ejecutarlo porque no lleva el nonce de esta respuesta, que cambia en cada
 * petición y nadie puede adivinar. Next pone el nonce solo en sus propios
 * guiones al encontrarlo en la cabecera; el del tema lo pone la plantilla.
 *
 * Lo único de fuera que se carga es el mapa de OpenStreetMap del contacto.
 */
function politicaContenido(nonce: string, porHttps: boolean): string {
  const desarrollo = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    // 'strict-dynamic': lo que cargue un guion con nonce también vale, que es
    // como Next trae el resto de sus trozos. En desarrollo el recargado en
    // caliente necesita eval; en producción, no.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${desarrollo ? " 'unsafe-eval'" : ""}`,
    // Los estilos en línea los usan React y el tema. Inyectar estilos es mucho
    // menos grave que inyectar guiones, y quitarlos obligaría a reescribir
    // media interfaz.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "frame-src https://www.openstreetmap.org",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    // Solo si la página ya llegó cifrada. Servida por http —el paquete
    // levantado en un equipo, o un servidor sin certificado— la orden pasaba a
    // https también las redirecciones a /ingresar, que fallaban sin remedio: el
    // cliente perdía la navegación y caía a recargar la página entera.
    ...(porHttps ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const session = await verifySession(
    request.cookies.get(SESSION_COOKIE)?.value,
  );

  const guard = GUARDED.find(
    (g) => pathname === g.prefix || pathname.startsWith(`${g.prefix}/`),
  );

  /* ------------------------------------------------------- caducidad --- */

  const motivo = session ? caducidad(session) : null;
  if (session && motivo) {
    // En una página protegida se avisa; en el sitio público basta con soltar
    // la cookie, para no interrumpir a quien solo está leyendo el catálogo.
    const destino = guard
      ? new URL("/ingresar", request.url)
      : new URL(pathname + search, request.url);
    if (guard) {
      destino.searchParams.set("caducada", motivo);
      destino.searchParams.set("next", pathname + search);
    }
    const respuesta = guard
      ? NextResponse.redirect(destino)
      : NextResponse.next();
    respuesta.cookies.delete(SESSION_COOKIE);
    return respuesta;
  }

  const viva = motivo ? null : session;

  /* ----------------------------------------------------------- rutas --- */

  // Quien ya inició sesión no necesita volver a las pantallas de acceso…
  if (viva && AUTH_PAGES.some((p) => pathname === p)) {
    // …salvo que venga expulsado por una página: desde aquí el vale parece
    // bueno, pero la base lo rechazó. Se suelta la cookie y se le deja ver el
    // formulario, que es lo que ha venido a buscar.
    if (request.nextUrl.searchParams.has("caducada")) {
      const respuesta = NextResponse.next();
      respuesta.cookies.delete(SESSION_COOKIE);
      return respuesta;
    }
    return NextResponse.redirect(new URL(homeFor(viva.role), request.url));
  }

  if (guard) {
    if (!viva) {
      const login = new URL("/ingresar", request.url);
      login.searchParams.set("next", pathname + search);
      return NextResponse.redirect(login);
    }
    if (!guard.roles.includes(viva.role)) {
      return NextResponse.redirect(new URL("/sin-permiso", request.url));
    }
  }

  /* ------------------------------------------------ señal de vida --- */

  // La ruta viaja como cabecera de petición porque las plantillas no pueden
  // leerla de otro modo, y la necesitan para exigir el segundo factor sin
  // provocar un bucle con la propia pantalla donde se activa.
  const cabeceras = new Headers(request.headers);
  cabeceras.set(CABECERA_RUTA, pathname);

  const nonce = btoa(crypto.randomUUID());
  // Detrás del proxy de la plataforma la conexión con Next es http aunque el
  // visitante use https: lo que cuenta es lo que dice el proxy.
  const porHttps =
    (request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", ""))
      .split(",")[0]
      .trim() === "https";
  const politica = politicaContenido(nonce, porHttps);
  // En la petición, para que Next y la plantilla lean el nonce; en la
  // respuesta, para que el navegador lo exija.
  cabeceras.set("x-nonce", nonce);
  cabeceras.set("Content-Security-Policy", politica);

  const respuesta = NextResponse.next({ request: { headers: cabeceras } });
  respuesta.headers.set("Content-Security-Policy", politica);
  if (ENLACES_PRIVADOS.some((p) => pathname.startsWith(p))) {
    // La dirección de un enlace privado lleva su token: que ningún buscador la
    // guarde, que no salga como «referer» hacia ningún otro sitio, y que
    // ninguna caché intermedia guarde la página de una cotización verificada.
    respuesta.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    respuesta.headers.set("Referrer-Policy", "no-referrer");
    respuesta.headers.set("Cache-Control", "private, no-store");
  }
  if (viva && ahoraEnSegundos() - viva.act >= REFRESCO_MINIMO_SEGUNDOS) {
    // Se vuelve a firmar con la marca movida: la ventana es deslizante, no un
    // plazo fijo desde que se entró.
    respuesta.cookies.set(
      SESSION_COOKIE,
      await signSession({
        uid: viva.uid,
        email: viva.email,
        name: viva.name,
        role: viva.role,
        ini: viva.ini, // el tope absoluto no se renueva nunca
        pwd: viva.pwd, // y la marca de la contraseña se arrastra tal cual
        conf: viva.conf, // ni la última confirmación de identidad
      }),
      cookieOptions,
    );
  }
  return respuesta;
}

export const config = {
  matcher: [
    // Todo el sitio salvo los recursos estáticos, las imágenes del sitio y
    // la API: solo interesan las peticiones que representan a una persona
    // mirando una página. Los PDF —las hojas de seguridad— tampoco: la política
    // de contenido de las páginas lleva `object-src 'none'`, y con ella el
    // visor de PDF de Chrome deja la hoja en blanco. Siguen llevando las
    // cabeceras de next.config (nosniff, HSTS…).
    "/((?!_next/static|_next/image|api/|equipos/|imagenes/|favicon\\.ico|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|txt|xml|webmanifest|woff2?|pdf)$).*)",
  ],
};
