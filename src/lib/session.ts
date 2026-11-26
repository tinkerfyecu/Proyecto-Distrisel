import { SignJWT, jwtVerify } from "jose";
import type { Role } from "./types";

/**
 * Sesiones sin estado firmadas con JWT (HS256) y guardadas en cookies
 * httpOnly. Este módulo no toca la base de datos, por lo que también puede
 * usarse desde el middleware, que corre en el runtime Edge.
 *
 * Hay tres cookies distintas y cada una tiene su propia audiencia, de modo que
 * una nunca puede hacerse pasar por otra:
 *
 *   distrisel_session      sesión completa, con figura de usuario
 *   distrisel_2fa          a medio entrar: la contraseña ya está bien, falta
 *                          el código; no da acceso a ninguna página protegida
 *   distrisel_dispositivo  este equipo ya demostró el segundo factor y no
 *                          volverá a pedirlo durante un mes
 */

export const SESSION_COOKIE = "distrisel_session";
export const SEGUNDO_FACTOR_COOKIE = "distrisel_2fa";
export const DISPOSITIVO_COOKIE = "distrisel_dispositivo";

/** Cabecera con la que el middleware le cuenta la ruta actual a las plantillas. */
export const CABECERA_RUTA = "x-distrisel-ruta";

function minutosDelEntorno(nombre: string, porDefecto: number): number {
  const crudo = Number(process.env[nombre]);
  return Number.isFinite(crudo) && crudo > 0 ? crudo : porDefecto;
}

/**
 * Ventana de inactividad. Se puede acortar con `SESSION_IDLE_MINUTES`, que es
 * lo que hace el recorrido de comprobación: esperar media hora de verdad para
 * ver caducar una sesión no es una prueba, es una tarde perdida. Solo acortar:
 * un valor mayor que 30 se queda en 30, para que una variable de pruebas olvidada
 * en el servidor no alargue las sesiones de producción.
 */
export const INACTIVIDAD_SEGUNDOS = Math.min(minutosDelEntorno("SESSION_IDLE_MINUTES", 30), 30) * 60;

/**
 * Tope absoluto, se use o no la sesión. Sin él, una pestaña abierta que recarga
 * sola mantendría viva una sesión para siempre. El personal tiene un tope corto
 * porque sus cuentas ven datos de todos los clientes.
 */
export const MAXIMO_PERSONAL_SEGUNDOS = 12 * 60 * 60;
export const MAXIMO_CLIENTE_SEGUNDOS = 7 * 24 * 60 * 60;

/** Cuánto dura el "no volver a pedir el código en este equipo". */
export const DISPOSITIVO_SEGUNDOS = 30 * 24 * 60 * 60;

/** Cuánto se puede tardar en teclear el código antes de volver a empezar. */
export const SEGUNDO_FACTOR_SEGUNDOS = 5 * 60;

export interface SessionPayload {
  uid: number;
  email: string;
  name: string;
  role: Role;
  /** Cuándo empezó la sesión (epoch en segundos); fija el tope absoluto. */
  ini: number;
  /** Última señal de vida (epoch en segundos); la refresca el middleware. */
  act: number;
  /**
   * Momento del cambio de contraseña que este vale conoce (epoch en segundos).
   * Si la cuenta cambió la contraseña después, el vale está caducado: es así
   * como cambiarla expulsa las demás sesiones. Lo comprueba `getCurrentUser()`,
   * que es quien tiene la base delante; el middleware corre en el Edge y no
   * puede.
   */
  pwd: number;
  /**
   * Última vez que se volvió a escribir la contraseña para una acción delicada
   * (epoch en segundos). Junto con `ini` dice si la identidad es reciente.
   */
  conf?: number;
}

/**
 * Claves que no valen en producción porque están publicadas: la de ejemplo de
 * `.env.example` y la de desarrollo. Con cualquiera de ellas, quien lea el
 * repositorio puede firmar una sesión de administrador sin contraseña ni
 * segundo factor. Copiar `.env.example` tal cual era suficiente para eso: la
 * de ejemplo pasaba la comprobación de longitud.
 */
const CLAVES_PUBLICAS = [
  "cambia-esta-clave-por-una-larga-y-aleatoria-en-produccion",
  "distrisel-clave-de-desarrollo-no-usar-en-produccion",
];

function secretKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  const publica = !!secret && CLAVES_PUBLICAS.includes(secret.trim());
  if (!secret || secret.length < 16 || publica) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        publica
          ? "SESSION_SECRET es la clave de ejemplo, que está publicada. Genere una con " +
              "`openssl rand -base64 48` o borre la línea y ejecute `npm run setup`."
          : "SESSION_SECRET no está configurada o es demasiado corta. Ejecute `npm run setup` " +
              "para generar una, o defina la variable de entorno en su plataforma de despliegue.",
      );
    }
    // Clave de desarrollo: permite trabajar sin configurar nada.
    return new TextEncoder().encode(
      "distrisel-clave-de-desarrollo-no-usar-en-produccion",
    );
  }
  return new TextEncoder().encode(secret);
}

export function ahoraEnSegundos(): number {
  return Math.floor(Date.now() / 1000);
}

export function topePara(role: Role): number {
  return role === "customer" ? MAXIMO_CLIENTE_SEGUNDOS : MAXIMO_PERSONAL_SEGUNDOS;
}

/* ----------------------------------------------------- sesión completa --- */

type DatosSesion = Omit<SessionPayload, "ini" | "act" | "pwd"> &
  Partial<Pick<SessionPayload, "ini" | "pwd">>;

export async function signSession(datos: DatosSesion): Promise<string> {
  const ahora = ahoraEnSegundos();
  const payload: SessionPayload = {
    ...datos,
    ini: datos.ini ?? ahora,
    act: ahora,
    pwd: datos.pwd ?? 0,
  };

  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setIssuer("distrisel")
    .setAudience("distrisel-web")
    // El propio vale caduca con la ventana de inactividad, así que una sesión
    // abandonada muere aunque nadie vuelva a pasar por el middleware.
    .setExpirationTime(`${INACTIVIDAD_SEGUNDOS}s`)
    .sign(secretKey());
}

export async function verifySession(
  token: string | undefined,
): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), {
      issuer: "distrisel",
      audience: "distrisel-web",
    });
    const { uid, email, name, role, ini, act, pwd, conf } = payload as unknown as SessionPayload;
    if (typeof uid !== "number" || !role) return null;
    // Las sesiones firmadas antes de que existiera la ventana no traen marcas;
    // se tratan como recién nacidas en lugar de expulsar a todo el mundo.
    const ahora = ahoraEnSegundos();
    return {
      uid,
      email,
      name,
      role,
      ini: typeof ini === "number" ? ini : ahora,
      act: typeof act === "number" ? act : ahora,
      pwd: typeof pwd === "number" ? pwd : 0,
      // Se lee campo a campo: lo que no se nombre aquí se pierde, también
      // cuando el middleware vuelve a firmar el vale.
      ...(typeof conf === "number" ? { conf } : {}),
    };
  } catch {
    return null;
  }
}

export type MotivoCaducidad = "inactividad" | "maximo";

/** Por qué habría que echar a esta sesión, si es que hay motivo. */
export function caducidad(
  session: SessionPayload,
  ahora = ahoraEnSegundos(),
): MotivoCaducidad | null {
  if (ahora - session.act >= INACTIVIDAD_SEGUNDOS) return "inactividad";
  if (ahora - session.ini >= topePara(session.role)) return "maximo";
  return null;
}

/**
 * Cada cuánto se vuelve a firmar el vale para mover la marca de actividad.
 * No en cada petición: una página carga decenas de recursos y firmar todas
 * sería trabajo tirado.
 *
 * Se deriva de la ventana en lugar de ser un minuto fijo. Con una ventana
 * corta —la que usa el recorrido de comprobación— un minuto fijo significaría
 * que el primer refresco posible llega justo cuando la sesión ya caducó, y
 * nadie conseguiría mantenerla viva trabajando.
 */
export const REFRESCO_MINIMO_SEGUNDOS = Math.max(
  10,
  Math.min(60, Math.floor(INACTIVIDAD_SEGUNDOS / 4)),
);

/** Ruta de inicio para cada figura de usuario. */
export function homeFor(role: Role): string {
  switch (role) {
    case "admin":
      return "/admin";
    case "employee":
      return "/portal";
    default:
      return "/cuenta";
  }
}

const cookieBase = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  secure: process.env.NODE_ENV === "production",
};

export const cookieOptions = { ...cookieBase, maxAge: INACTIVIDAD_SEGUNDOS };

/* -------------------------------------------- segundo factor pendiente --- */

export interface PendientePayload {
  uid: number;
  /** Si marcó "no volver a pedirlo en este equipo" antes de teclear. */
  recordar: boolean;
}

export async function firmarPendiente(datos: PendientePayload): Promise<string> {
  return new SignJWT({ ...datos })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setIssuer("distrisel")
    // Audiencia propia: este vale nunca pasará por `verifySession`, así que no
    // hay forma de llegar a una página protegida con la contraseña a secas.
    .setAudience("distrisel-2fa")
    .setExpirationTime(`${SEGUNDO_FACTOR_SEGUNDOS}s`)
    .sign(secretKey());
}

export async function verificarPendiente(
  token: string | undefined,
): Promise<PendientePayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), {
      issuer: "distrisel",
      audience: "distrisel-2fa",
    });
    const { uid, recordar } = payload as unknown as PendientePayload;
    if (typeof uid !== "number") return null;
    return { uid, recordar: Boolean(recordar) };
  } catch {
    return null;
  }
}

export const pendienteCookieOptions = {
  ...cookieBase,
  maxAge: SEGUNDO_FACTOR_SEGUNDOS,
};

/* ------------------------------------------------- equipo de confianza --- */

export async function firmarDispositivo(uid: number): Promise<string> {
  return new SignJWT({ uid })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setIssuer("distrisel")
    .setAudience("distrisel-dispositivo")
    .setExpirationTime(`${DISPOSITIVO_SEGUNDOS}s`)
    .sign(secretKey());
}

/**
 * ¿Este equipo ya demostró el segundo factor para esta persona, y desde cuándo
 * (segundos)? `validoDesde` es lo que devuelve `equiposValidosDesde()`: un
 * equipo recordado antes de cambiar la contraseña o de quitar un método no vale.
 */
export async function dispositivoRecordado(
  token: string | undefined,
  uid: number,
  validoDesde = 0,
): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, secretKey(), {
      issuer: "distrisel",
      audience: "distrisel-dispositivo",
    });
    const { uid: suyo, iat } = payload as { uid?: number; iat?: number };
    return suyo === uid && typeof iat === "number" && iat >= validoDesde;
  } catch {
    return false;
  }
}

export const dispositivoCookieOptions = {
  ...cookieBase,
  maxAge: DISPOSITIVO_SEGUNDOS,
};

/* -------------------------------------------- enlaces privados ----------- */

/**
 * Las sesiones de los enlaces privados. Cada una con su audiencia: un vale de
 * cotización no abre un seguimiento ni al revés, y ninguno pasa por
 * `verifySession`, así que ninguno da acceso a una cuenta. Llevan el enlace y
 * el recurso: abren eso y nada más, y en cada petición se vuelve a mirar en la
 * base que el enlace siga vivo, de modo que revocarlo los mata al instante.
 */
export const COTIZACION_COOKIE = "distrisel_cotizacion";
export const SEGUIMIENTO_COOKIE = "distrisel_seguimiento";

/** Media hora para ver y responder una cotización tras teclear el código. */
export const COTIZACION_SEGUNDOS = 30 * 60;
/** Ocho horas para seguir un despacho: es de solo lectura y se mira a lo largo del día. */
export const SEGUIMIENTO_SEGUNDOS = 8 * 60 * 60;

export type TipoEnlace = "cotizacion" | "seguimiento";

export interface AccesoEnlace {
  /** El enlace verificado. */
  enl: number;
  /** La cotización o el pedido que abre. */
  rec: number;
}

export async function firmarAccesoEnlace(tipo: TipoEnlace, acceso: AccesoEnlace): Promise<string> {
  return new SignJWT({ ...acceso })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setIssuer("distrisel")
    .setAudience(`distrisel-${tipo}`)
    .setExpirationTime(`${tipo === "cotizacion" ? COTIZACION_SEGUNDOS : SEGUIMIENTO_SEGUNDOS}s`)
    .sign(secretKey());
}

export async function verificarAccesoEnlace(
  tipo: TipoEnlace,
  token: string | undefined,
): Promise<AccesoEnlace | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), {
      issuer: "distrisel",
      audience: `distrisel-${tipo}`,
    });
    const { enl, rec } = payload as unknown as AccesoEnlace;
    if (typeof enl !== "number" || typeof rec !== "number") return null;
    return { enl, rec };
  } catch {
    return null;
  }
}

/**
 * La de cotización va a todo el sitio y no solo a /cotizacion: es la prueba de
 * haber verificado el código que se presenta al registrarse, y el registro está
 * en /registro. Solo la leen las funciones que la esperan.
 */
export const cotizacionCookieOptions = { ...cookieBase, maxAge: COTIZACION_SEGUNDOS };
export const seguimientoCookieOptions = {
  ...cookieBase,
  path: "/seguimiento",
  maxAge: SEGUIMIENTO_SEGUNDOS,
};
