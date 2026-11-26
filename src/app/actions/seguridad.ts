"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { exigirIdentidadReciente } from "@/lib/identidad";
import {
  confirmarEnrolamiento,
  desactivarSegundoFactor,
  estadoSegundoFactor,
  exigeSegundoFactor,
  iniciarEnrolamiento,
  quitarAutenticador,
  renovarCodigosRespaldo,
} from "@/lib/segundo-factor";
import { opcionesRegistro, quitarLlave, registrarLlave } from "@/lib/llaves-acceso";
import type {
  PublicKeyCredentialCreationOptionsJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
import {
  DISPOSITIVO_COOKIE,
  SESSION_COOKIE,
  ahoraEnSegundos,
  cookieOptions,
  signSession,
} from "@/lib/session";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db as baseDatos } from "@/lib/db";
import { compararContrasena } from "@/lib/contrasenas";
import { comprobarPermitido, direccionCliente, registrarAcierto, registrarFallo } from "@/lib/intentos";
import { destinoSeguro } from "@/lib/destino";
import { audit } from "@/lib/db";
import { cambiarUsuario } from "@/lib/data";

/**
 * Acciones de la pantalla de seguridad de cada persona. Siempre operan sobre
 * la cuenta de quien las llama: no reciben un identificador de usuario, así no
 * hay forma de enrolar o apagar el segundo factor de otro.
 */

export interface EstadoSeguridad {
  error?: string;
  aviso?: string;
  /** Solo se entregan una vez, justo al generarlos. */
  codigos?: string[];
}

// Añadir o quitar un método, o cambiar los códigos de respaldo, pide haber
// escrito la contraseña hace poco (ver src/lib/identidad.ts), como las acciones
// graves de administración: con una sesión robada o un equipo sin bloquear no
// basta para quitarle a alguien el segundo factor ni para colarle una llave propia.
export async function iniciarEnrolamientoAction(): Promise<EstadoSeguridad> {
  const user = await requireUser();
  await exigirIdentidadReciente();
  if (estadoSegundoFactor(user.id).totp) {
    return { error: "La aplicación de autenticación ya está activa." };
  }
  iniciarEnrolamiento(user.id);
  revalidatePath("/cuenta/seguridad");
  revalidatePath("/portal/seguridad");
  return {};
}

const codigoSchema = z.object({
  codigo: z.string().trim().min(6, "Escriba el código de seis dígitos.").max(10),
});

export async function confirmarEnrolamientoAction(
  _prev: EstadoSeguridad,
  formData: FormData,
): Promise<EstadoSeguridad> {
  const user = await requireUser();

  const parsed = codigoSchema.safeParse({ codigo: formData.get("codigo") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const resultado = confirmarEnrolamiento(user.id, parsed.data.codigo, user.name);
  if ("error" in resultado) return { error: resultado.error };

  revalidatePath("/cuenta/seguridad");
  revalidatePath("/portal/seguridad");
  return {
    codigos: resultado.codigos,
    aviso: "Verificación activada. Guarde estos códigos de respaldo: no se volverán a mostrar.",
  };
}

/**
 * Apaga la aplicación de autenticación. A quien está obligado solo le deja si
 * le queda una llave de acceso: puede cambiar de método, no quedarse sin ninguno.
 */
export async function desactivarAction(): Promise<EstadoSeguridad> {
  const user = await requireUser();
  await exigirIdentidadReciente();
  const estado = estadoSegundoFactor(user.id);
  if (exigeSegundoFactor(user.role) && estado.llaves === 0) {
    return {
      error:
        "Su figura de usuario exige verificación en dos pasos. Añada antes una llave de acceso si quiere dejar de usar la aplicación.",
    };
  }

  quitarAutenticador(user.id, { id: user.id, name: user.name });
  // El equipo recordado deja de valer: si se apaga el segundo factor y luego
  // se vuelve a encender, la cookie anterior no debería saltárselo.
  (await cookies()).delete(DISPOSITIVO_COOKIE);
  revalidatePath("/cuenta/seguridad");
  revalidatePath("/portal/seguridad");
  return {
    aviso: estado.llaves
      ? "Aplicación de autenticación desactivada. Sigue protegida con su llave de acceso."
      : "Verificación en dos pasos desactivada.",
  };
}

/* ----------------------------------------------------- llaves de acceso -- */

export async function opcionesLlaveAction(): Promise<
  { opciones: PublicKeyCredentialCreationOptionsJSON } | { error: string }
> {
  const user = await requireUser();
  await exigirIdentidadReciente();
  return { opciones: await opcionesRegistro(user) };
}

/**
 * Guarda la llave que el navegador acaba de crear. Si era el primer segundo
 * factor de la cuenta, entrega también los códigos de respaldo: sin ellos,
 * perder el teléfono sería quedarse fuera.
 */
export async function registrarLlaveAction(
  respuesta: RegistrationResponseJSON,
  nombre: string,
): Promise<EstadoSeguridad> {
  const user = await requireUser();
  await exigirIdentidadReciente();
  const teniaFactor = estadoSegundoFactor(user.id).activo;
  const r = await registrarLlave(user, respuesta, String(nombre ?? ""));
  if ("error" in r) return { error: r.error };
  revalidatePath("/cuenta/seguridad");
  revalidatePath("/portal/seguridad");
  if (!teniaFactor) {
    return {
      codigos: renovarCodigosRespaldo(user.id),
      aviso:
        "Llave de acceso añadida: la verificación en dos pasos está activa. Guarde estos códigos de respaldo: no se volverán a mostrar.",
    };
  }
  return { aviso: "Llave de acceso añadida." };
}

export async function quitarLlaveAction(formData: FormData): Promise<EstadoSeguridad> {
  const user = await requireUser();
  await exigirIdentidadReciente();
  const llaveId = Number(formData.get("llaveId"));
  const estado = estadoSegundoFactor(user.id);
  const esLaUltima = !estado.totp && estado.llaves <= 1;
  if (esLaUltima && exigeSegundoFactor(user.role)) {
    return {
      error:
        "Es su único segundo factor y su figura de usuario lo exige. Active antes la aplicación o añada otra llave.",
    };
  }
  if (!Number.isInteger(llaveId) || !quitarLlave(user.id, llaveId)) {
    return { error: "Esa llave no existe." };
  }
  // Sin ningún factor, los códigos de respaldo ya no respaldan nada.
  if (esLaUltima) desactivarSegundoFactor(user.id, { id: user.id, name: user.name }, "última llave quitada");
  audit({
    actorId: user.id,
    actorName: user.name,
    action: "2fa.llave_quitada",
    entity: "user",
    entityId: user.id,
  });
  revalidatePath("/cuenta/seguridad");
  revalidatePath("/portal/seguridad");
  return { aviso: esLaUltima ? "Llave quitada. La verificación en dos pasos quedó desactivada." : "Llave quitada." };
}

export async function renovarCodigosAction(): Promise<EstadoSeguridad> {
  const user = await requireUser();
  await exigirIdentidadReciente();
  if (!estadoSegundoFactor(user.id).activo) {
    return { error: "Active primero la verificación en dos pasos." };
  }
  const codigos = renovarCodigosRespaldo(user.id);
  revalidatePath("/cuenta/seguridad");
  revalidatePath("/portal/seguridad");
  return {
    codigos,
    aviso: "Códigos nuevos. Los anteriores dejaron de servir.",
  };
}

/** Olvida este equipo: la próxima vez volverá a pedir el código. */
export async function olvidarEquipoAction(): Promise<EstadoSeguridad> {
  await requireUser();
  (await cookies()).delete(DISPOSITIVO_COOKIE);
  return { aviso: "Este equipo volverá a pedir el código en el próximo ingreso." };
}

export interface EstadoUsuario {
  error?: string;
  ok?: string;
  /** Lo escrito, para no perderlo si vuelve con un error. */
  valor?: string;
}

/** Pone, cambia o quita el nombre de usuario de quien la llama. */
export async function cambiarUsuarioAction(
  _prev: EstadoUsuario,
  formData: FormData,
): Promise<EstadoUsuario> {
  const user = await requireUser();
  const valor = String(formData.get("usuario") ?? "").slice(0, 60);
  const error = cambiarUsuario(user.id, valor);
  if (error) return { error, valor };
  const nuevo = valor.trim().toLowerCase();
  audit({
    actorId: user.id,
    actorName: user.name,
    action: nuevo ? "user.usuario" : "user.usuario_quitado",
    entity: "user",
    entityId: user.id,
    detail: nuevo || undefined,
  });
  revalidatePath("/cuenta/seguridad");
  revalidatePath("/portal/seguridad");
  return {
    ok: nuevo
      ? `Listo: puede entrar con «${nuevo}» o con su correo, y la misma contraseña.`
      : "Quitado: se entra solo con el correo.",
    valor: nuevo,
  };
}

/* ------------------------------------------------ confirmar la identidad -- */

/**
 * Vuelve a pedir la contraseña antes de una acción delicada. Cuenta como los
 * intentos de entrar —cinco fallos y un cuarto de hora—, para que esta pantalla
 * no sirva para adivinar la contraseña de quien dejó la sesión abierta.
 */
export async function confirmarIdentidadAction(
  _prev: EstadoSeguridad,
  formData: FormData,
): Promise<EstadoSeguridad> {
  const user = await requireUser();
  const sesion = await getSession();
  if (!sesion) return { error: "La sesión caducó. Vuelva a entrar." };

  const ip = await direccionCliente();
  const bloqueo = comprobarPermitido("confirmar", user.email, ip);
  if (bloqueo) return { error: bloqueo };

  const fila = baseDatos.prepare("SELECT password_hash FROM users WHERE id = ?").get(user.id) as
    | { password_hash: string }
    | undefined;
  if (!compararContrasena(String(formData.get("password") ?? ""), fila?.password_hash)) {
    registrarFallo("confirmar", user.email, ip);
    audit({
      actorId: user.id,
      actorName: user.name,
      action: "session.confirmacion_fallida",
      entity: "user",
      entityId: user.id,
    });
    return { error: "La contraseña no es correcta." };
  }
  registrarAcierto("confirmar", user.email);

  (await cookies()).set(
    SESSION_COOKIE,
    await signSession({
      uid: sesion.uid,
      email: sesion.email,
      name: sesion.name,
      role: sesion.role,
      ini: sesion.ini,
      pwd: sesion.pwd,
      conf: ahoraEnSegundos(),
    }),
    cookieOptions,
  );
  audit({
    actorId: user.id,
    actorName: user.name,
    action: "session.identidad_confirmada",
    entity: "user",
    entityId: user.id,
  });
  redirect(destinoSeguro(String(formData.get("next") ?? ""), "/"));
}
