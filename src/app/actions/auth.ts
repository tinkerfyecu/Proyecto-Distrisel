"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit, db, getSetting } from "@/lib/db";
import {
  cuentaPorIdentificador,
  diasDePlazo,
  emailTaken,
  getSession,
  hashPassword,
  marcaContrasena,
  rutaSeguridad,
  verifyCredentials,
} from "@/lib/auth";
import { crearPedidoEmpresa, empresaPorRuc, getUser, registrarConsentimiento } from "@/lib/data";
import { accesoVerificado } from "@/lib/enlaces";
import { pedirVinculo } from "@/lib/cotizaciones/operaciones";
import { problemaConUsuario, USUARIOS_RESERVADOS } from "@/lib/nombre-usuario";
import { opcionesIngreso, verificarIngresoConLlave } from "@/lib/llaves-acceso";
import { destinoSeguro } from "@/lib/destino";
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/server";
import {
  comprobarPermitido,
  cuotaPorRed,
  direccionCliente,
  registrarAcierto,
  registrarFallo,
} from "@/lib/intentos";
import {
  equiposValidosDesde,
  estadoSegundoFactor,
  exigeSegundoFactor,
  plazoDias,
  verificarSegundoFactor,
} from "@/lib/segundo-factor";
import { AVISO_CONTRASENA_LARGA, contrasenaDemasiadoLarga } from "@/lib/contrasenas";
import {
  DISPOSITIVO_COOKIE,
  SEGUNDO_FACTOR_COOKIE,
  SESSION_COOKIE,
  cookieOptions,
  dispositivoCookieOptions,
  dispositivoRecordado,
  firmarDispositivo,
  firmarPendiente,
  homeFor,
  pendienteCookieOptions,
  signSession,
  verificarPendiente,
} from "@/lib/session";

export interface FormState {
  error?: string;
  fieldErrors?: Record<string, string>;
}

/** Solo destinos de este sitio: ver `destinoSeguro()`. */
const safeNext = destinoSeguro;

/* ---------------------------------------------------------------- ingreso -- */

const loginSchema = z.object({
  // Un correo o un nombre de usuario. «admin» es el de la cuenta de arranque,
  // que no tiene correo porque se crea antes de que haya nadie a quien atribuírselo.
  email: z
    .string()
    .trim()
    .max(160)
    .refine(
      (v) =>
        v.includes("@")
          ? z.string().email().safeParse(v).success
          : v.toLowerCase() === "admin" || problemaConUsuario(v) === null ||
            // Un reservado no se puede elegir, pero escribirlo no es un error de
            // forma: se contesta como a cualquier usuario que no existe.
            USUARIOS_RESERVADOS.has(v.toLowerCase()),
      { message: "Escriba su correo o su nombre de usuario." },
    ),
  password: z.string().min(1, "Ingrese su contraseña."),
});

export async function loginAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fieldErrors[String(issue.path[0])] = issue.message;
    }
    return { fieldErrors };
  }

  // El límite se mira antes de comparar la contraseña. Se cuenta por la cuenta
  // —por su correo—, no por lo escrito: si no, alternar correo y usuario daría
  // el doble de intentos contra la misma. Si no hay cuenta, por lo escrito; la
  // respuesta es la misma en los dos casos.
  const ip = await direccionCliente();
  const claveLimite = cuentaPorIdentificador(parsed.data.email)?.email ?? parsed.data.email;
  const bloqueo = comprobarPermitido("ingreso", claveLimite, ip);
  if (bloqueo) return { error: bloqueo };

  const result = verifyCredentials(parsed.data.email, parsed.data.password);
  if ("error" in result) {
    registrarFallo("ingreso", claveLimite, ip);
    return { error: result.error };
  }
  registrarAcierto("ingreso", claveLimite);

  const { user } = result;
  const store = await cookies();
  const next = safeNext(formData.get("next")?.toString(), homeFor(user.role));
  const recordar = formData.get("recordar") === "1";

  // Con segundo factor activo la contraseña sola no abre nada: se entrega un
  // vale aparte, de otra audiencia, que solo sirve para llegar a la pantalla
  // del código. Salvo que este equipo ya lo haya demostrado hace poco.
  if (estadoSegundoFactor(user.id).activo) {
    const confiado = await dispositivoRecordado(
      store.get(DISPOSITIVO_COOKIE)?.value,
      user.id,
      equiposValidosDesde(user.id),
    );
    if (!confiado) {
      store.set(
        SEGUNDO_FACTOR_COOKIE,
        await firmarPendiente({ uid: user.id, recordar }),
        pendienteCookieOptions,
      );
      audit({
        actorId: user.id,
        actorName: user.name,
        action: "session.2fa_pedido",
        entity: "user",
        entityId: user.id,
      });
      redirect(`/ingresar/codigo?next=${encodeURIComponent(next)}`);
    }
  }

  await abrirSesion(user, "session.login");
  redirect(destinoTrasEntrar(user, next));
}

/**
 * A dónde se manda a alguien recién entrado.
 *
 * Se decide aquí, y no se deja que lo haga la plantilla, porque encadenar dos
 * redirecciones en la misma navegación del cliente deja la pantalla en blanco
 * —con la dirección correcta, que es lo que lo hace difícil de ver—.
 */
function destinoTrasEntrar(
  user: { id: number; role: Parameters<typeof homeFor>[0] },
  next: string,
): string {
  // Se lee de la base y no del usuario que llega: `abrirSesion()` acaba de
  // abrir el plazo si era el primer ingreso, y el row de antes lo tendría nulo.
  const estado = db
    .prepare(
      "SELECT debe_cambiar_contrasena, segundo_factor_plazo_hasta FROM users WHERE id = ?",
    )
    .get(user.id) as {
    debe_cambiar_contrasena: number;
    segundo_factor_plazo_hasta: string | null;
  };

  // Una contraseña puesta por administración se cambia antes de nada más.
  if (estado.debe_cambiar_contrasena) return rutaSeguridad(user.role);

  // El segundo factor solo corta el paso cuando se acabó el plazo; mientras
  // quede, se entra a trabajar y la banda del panel lo recuerda.
  if (
    exigeSegundoFactor(user.role) &&
    !estadoSegundoFactor(user.id).activo &&
    diasDePlazo(estado.segundo_factor_plazo_hasta) === null
  ) {
    return rutaSeguridad(user.role);
  }

  return next;
}

/** Firma el vale de sesión y lo deja en la cookie. */
async function abrirSesion(
  user: {
    id: number;
    email: string;
    name: string;
    role: Parameters<typeof homeFor>[0];
    password_changed_at?: string | null;
  },
  accion: string,
  detalle = "",
): Promise<void> {
  const token = await signSession({
    uid: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    // Sin esto, entrar después de cambiar la contraseña firmaría un vale más
    // viejo que el cambio y la sesión se invalidaría a sí misma al instante.
    pwd: marcaContrasena(user.password_changed_at),
  });

  // El plazo para activar el segundo factor empieza a contar en el primer
  // ingreso, no al crear la cuenta: lo que se quiere es dar margen a quien
  // empieza a trabajar, no a una cuenta que nadie ha usado todavía.
  if (exigeSegundoFactor(user.role) && !estadoSegundoFactor(user.id).activo) {
    db.prepare(
      `UPDATE users
          SET segundo_factor_plazo_hasta = datetime('now', '+' || ? || ' days')
        WHERE id = ? AND segundo_factor_plazo_hasta IS NULL`,
    ).run(plazoDias(), user.id);
  }

  const store = await cookies();
  store.set(SESSION_COOKIE, token, cookieOptions);
  store.delete(SEGUNDO_FACTOR_COOKIE);

  audit({
    actorId: user.id,
    actorName: user.name,
    action: accion,
    entity: "user",
    entityId: user.id,
    detail: detalle,
  });
}

/* ------------------------------------------------- código del segundo factor */

const codigoSchema = z.object({
  codigo: z.string().trim().min(6, "Escriba el código de seis dígitos.").max(20),
});

export async function segundoFactorAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const store = await cookies();
  const pendiente = await verificarPendiente(store.get(SEGUNDO_FACTOR_COOKIE)?.value);
  if (!pendiente) {
    return { error: "La sesión de acceso caducó. Vuelva a ingresar su contraseña." };
  }

  const parsed = codigoSchema.safeParse({ codigo: formData.get("codigo") });
  if (!parsed.success) {
    return { fieldErrors: { codigo: parsed.error.issues[0].message } };
  }

  const resultado = verificarSegundoFactor(pendiente.uid, parsed.data.codigo);
  if (!resultado.ok) {
    audit({
      actorId: pendiente.uid,
      action: "session.2fa_fallo",
      entity: "user",
      entityId: pendiente.uid,
      detail: resultado.error,
    });
    return { error: resultado.error };
  }

  return completarIngreso(
    pendiente,
    resultado.conRespaldo ? `con código de respaldo; quedan ${resultado.codigosRestantes}` : "",
    formData.get("next")?.toString(),
  );
}

/**
 * Lo que sigue a un segundo factor correcto, venga del código o de la llave:
 * abrir la sesión, recordar el equipo si se pidió, y llevar a su sitio.
 */
async function completarIngreso(
  pendiente: { uid: number; recordar?: boolean },
  detalle: string,
  next: string | undefined,
): Promise<FormState> {
  const user = db
    .prepare(
      `SELECT id, email, name, role, password_changed_at,
              debe_cambiar_contrasena, segundo_factor_plazo_hasta
         FROM users WHERE id = ? AND status != 'suspended'`,
    )
    .get(pendiente.uid) as
    | {
        id: number;
        email: string;
        name: string;
        role: Parameters<typeof homeFor>[0];
        password_changed_at: string | null;
        debe_cambiar_contrasena: number;
        segundo_factor_plazo_hasta: string | null;
      }
    | undefined;
  if (!user) return { error: "La cuenta ya no está disponible." };

  await abrirSesion(user, "session.2fa_ok", detalle);

  if (pendiente.recordar) {
    // Con la ventana de inactividad de 30 minutos, pedir el teléfono en cada
    // regreso convierte el segundo factor en un estorbo y empuja a la gente a
    // apuntar los códigos. El equipo se recuerda; la contraseña, no.
    (await cookies()).set(
      DISPOSITIVO_COOKIE,
      await firmarDispositivo(user.id),
      dispositivoCookieOptions,
    );
  }

  redirect(destinoTrasEntrar(user, safeNext(next, homeFor(user.role))));
}

/* ------------------------------------------------ segundo paso con llave -- */

/**
 * Las opciones para que el navegador pida la llave. Solo con el vale a medio
 * camino —es decir, después de la contraseña—: la llave es el segundo paso, no
 * una forma de saltarse el primero.
 */
export async function opcionesIngresoLlaveAction(): Promise<
  { opciones: PublicKeyCredentialRequestOptionsJSON } | { error: string }
> {
  const pendiente = await verificarPendiente((await cookies()).get(SEGUNDO_FACTOR_COOKIE)?.value);
  if (!pendiente) return { error: "La sesión de acceso caducó. Vuelva a ingresar su contraseña." };
  const opciones = await opcionesIngreso(pendiente.uid);
  if (!opciones) return { error: "Esta cuenta no tiene llaves de acceso." };
  return { opciones };
}

export async function ingresarConLlaveAction(
  respuesta: AuthenticationResponseJSON,
  next?: string,
): Promise<FormState> {
  const pendiente = await verificarPendiente((await cookies()).get(SEGUNDO_FACTOR_COOKIE)?.value);
  if (!pendiente) return { error: "La sesión de acceso caducó. Vuelva a ingresar su contraseña." };
  const resultado = await verificarIngresoConLlave(pendiente.uid, respuesta);
  if ("error" in resultado) {
    audit({
      actorId: pendiente.uid,
      action: "session.2fa_fallo",
      entity: "user",
      entityId: pendiente.uid,
      detail: `llave de acceso: ${resultado.error}`,
    });
    return { error: resultado.error };
  }
  return completarIngreso(pendiente, `con llave de acceso «${resultado.nombre}»`, next);
}

/* ------------------------------------------------------------------ salir -- */

export async function logoutAction() {
  const session = await getSession();
  if (session) {
    audit({
      actorId: session.uid,
      actorName: session.name,
      action: "session.logout",
      entity: "user",
      entityId: session.uid,
    });
  }
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  store.delete(SEGUNDO_FACTOR_COOKIE);
  redirect("/");
}

/* -------------------------------------------------------------- registro -- */

const registerSchema = z
  .object({
    name: z.string().trim().min(3, "Escriba su nombre completo.").max(120),
    email: z.string().trim().email("Ingrese un correo válido.").max(160),
    company: z.string().trim().min(2, "Indique el nombre de su empresa.").max(160),
    ruc: z
      .string()
      .trim()
      .regex(/^\d{10,13}$/, "El RUC debe tener entre 10 y 13 dígitos."),
    phone: z.string().trim().min(7, "Ingrese un teléfono de contacto.").max(40),
    sector: z.string().trim().max(60).optional(),
    password: z
      .string()
      .min(8, "La contraseña debe tener al menos 8 caracteres.")
      .refine((v) => !contrasenaDemasiadoLarga(v), AVISO_CONTRASENA_LARGA),
    confirm: z.string(),
    // Consentimiento expreso para la cuenta (LOPDP, art. 8): una casilla que hay
    // que marcar, no una frase al pie que se da por aceptada al pulsar el botón.
    aceptaPolitica: z.literal("1", {
      error: "Para crear la cuenta tiene que aceptar la política de protección de datos.",
    }),
    // Las comunicaciones comerciales son otra finalidad: se pide aparte y es opcional.
    comunicaciones: z.literal("1").optional(),
  })
  .refine((d) => d.password === d.confirm, {
    path: ["confirm"],
    message: "Las contraseñas no coinciden.",
  });

export async function registerAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (getSetting("registration_open", "1") !== "1") {
    return {
      error:
        "El registro de nuevos clientes está temporalmente cerrado. Comuníquese con Distrisel.",
    };
  }

  // Campo trampa: invisible para una persona, y los programas que rellenan
  // formularios lo rellenan. Se responde como si nada, sin crear la cuenta.
  if (String(formData.get("website") ?? "") !== "") redirect("/cuenta?bienvenida=1");

  const parsed = registerSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    company: formData.get("company"),
    ruc: formData.get("ruc"),
    phone: formData.get("phone"),
    sector: formData.get("sector") ?? undefined,
    password: formData.get("password"),
    aceptaPolitica: formData.get("aceptaPolitica") ?? undefined,
    comunicaciones: formData.get("comunicaciones") ?? undefined,
    confirm: formData.get("confirm"),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]);
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { fieldErrors };
  }

  // Cuenta cada envío bien formado, también los de un correo que ya existe: así
  // probar correos para ver cuáles tienen cuenta se agota igual de rápido.
  const cuota = cuotaPorRed("registro", await direccionCliente(), 10);
  if (cuota) return { error: cuota };

  const data = parsed.data;
  if (emailTaken(data.email)) {
    return {
      fieldErrors: { email: "Ya existe una cuenta con este correo." },
    };
  }

  // Las cuentas nacen en estado 'pending': el equipo de Distrisel revisa la
  // documentación antes de habilitar la compra de combustible.
  const info = db
    .prepare(
      `INSERT INTO users (email, password_hash, name, role, company, ruc, phone, status)
       VALUES (?, ?, ?, 'customer', ?, ?, ?, 'pending')`,
    )
    .run(
      data.email,
      hashPassword(data.password),
      data.name,
      data.company,
      data.ruc,
      data.phone,
    );

  const userId = Number(info.lastInsertRowid);

  db.prepare(
    `INSERT INTO preferences (user_id, contact_person, contact_phone, sector, notify_marketing)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(userId, data.name, data.phone, data.sector ?? null, data.comunicaciones ? 1 : 0);

  registrarConsentimiento({ userId, correo: data.email, finalidad: "cuenta", otorgado: true });
  if (data.comunicaciones) {
    registrarConsentimiento({ userId, correo: data.email, finalidad: "comunicaciones", otorgado: true });
  }

  audit({
    actorId: userId,
    actorName: data.name,
    action: "user.registered",
    entity: "user",
    entityId: userId,
    detail: `${data.company} (RUC ${data.ruc})`,
  });

  // Si el RUC es el de una empresa que ya está en la plataforma, queda pedido
  // unirse a ella. Solo pedido: hasta que administración lo apruebe, la cuenta
  // ve únicamente lo suyo. Escribir un RUC no demuestra trabajar ahí.
  const empresa = empresaPorRuc(data.ruc);
  if (empresa) {
    crearPedidoEmpresa(userId, empresa.id);
    audit({
      actorId: userId,
      actorName: data.name,
      action: "empresa.pedida",
      entity: "empresa",
      entityId: empresa.id,
      detail: `${data.email} pide unirse a ${empresa.nombre} (al registrarse)`,
    });
  }

  // Quien llega desde el enlace privado de su cotización, con el código ya
  // verificado, se la lleva a la cuenta: no tiene que volver a pedirla. Queda
  // pendiente hasta que Distrisel apruebe la cuenta, como cualquier cuenta
  // nueva. Sin esa sesión verificada no se vincula nada, aunque el correo o el
  // RUC coincidan con los de la solicitud.
  const enlace = await accesoVerificado("cotizacion");
  const nueva = getUser(userId);
  if (enlace?.cotizacion_id && nueva) pedirVinculo(enlace.cotizacion_id, nueva, enlace.id);

  const token = await signSession({
    uid: userId,
    email: data.email,
    name: data.name,
    role: "customer",
  });
  const store = await cookies();
  store.set(SESSION_COOKIE, token, cookieOptions);

  redirect("/cuenta?bienvenida=1");
}
