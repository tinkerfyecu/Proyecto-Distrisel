import { Card } from "@/components/ui";
import { ContrasenaForm } from "./contrasena-form";
import { UsuarioForm } from "./usuario-form";
import { PanelCliente } from "./panel-cliente";
import { PanelLlaves } from "./panel-llaves";
import { PanelRespaldo } from "./panel-respaldo";
import { llavesDe } from "@/lib/llaves-acceso";
import {
  estadoSegundoFactor,
  exigeSegundoFactor,
  secretoEnCurso,
} from "@/lib/segundo-factor";
import { secretoLegible, uriOtpauth } from "@/lib/totp";
import { svgQr } from "@/lib/qr";
import type { PublicUser } from "@/lib/types";

/**
 * Pantalla de seguridad, la misma para clientes y para personal. Se calcula
 * en el servidor —el secreto no debe viajar más de lo imprescindible— y solo
 * baja al navegador lo que hace falta pintar.
 */
export function PanelSeguridad({ user }: { user: PublicUser }) {
  const estado = estadoSegundoFactor(user.id);
  const obligatorio = exigeSegundoFactor(user.role);

  // Si hay un enrolamiento a medias se reaprovecha el secreto: generar otro
  // cada vez que se recarga la página dejaría en el teléfono una lista de
  // cuentas de Distrisel que ya no sirven.
  const secreto = estado.totp ? null : secretoEnCurso(user.id);
  const llaves = llavesDe(user.id);
  const uri = secreto ? uriOtpauth(user.email, secreto) : null;

  return (
    <div className="space-y-6">
      {user.debe_cambiar_contrasena ? (
        <Card className="border-2 border-amber-400 p-6 dark:border-amber-500">
          <h2 className="text-lg font-bold">Elija una contraseña propia</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-fg-muted">
            La que está usando la puso administración para que pudiera entrar.
            Mientras no la cambie, quien la restableció sabe con qué se entra a
            su cuenta, y no podrá pasar de esta pantalla.
          </p>
        </Card>
      ) : null}

      <Card className="p-6">
        <h2 className="text-lg font-bold">Cómo entra</h2>
        <p className="mb-6 mt-1 max-w-2xl text-sm leading-relaxed text-fg-muted">
          Puede escribir su correo —
          <span className="font-medium text-fg">{user.email}</span>— o un nombre
          de usuario que elija aquí. La contraseña es la misma con los dos.
        </p>
        <UsuarioForm actual={user.usuario} />
      </Card>

      <Card className="p-6">
        <h2 className="text-lg font-bold">Contraseña</h2>
        <p className="mb-6 mt-1 max-w-2xl text-sm leading-relaxed text-fg-muted">
          Al menos 8 caracteres, y que no sea una que use en otros servicios. Su
          correo —<span className="font-medium text-fg">{user.email}</span>— es
          el identificador de acceso y no se puede cambiar: si hace falta
          cambiarlo, lo hace administración.
        </p>
        <ContrasenaForm />
      </Card>

      <Card className="p-6" data-resumen-2fa>
        <h2 className="text-lg font-bold">Verificación en dos pasos</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-fg-muted">
          Además de la contraseña, un segundo paso que solo puede dar usted. Hay
          dos formas, y puede usar una o las dos:
        </p>
        <ul className="mt-3 max-w-2xl list-disc space-y-1 pl-5 text-sm leading-relaxed text-fg-muted">
          <li>
            <strong className="text-fg">Llave de acceso</strong>: la huella, el
            rostro o el PIN de su teléfono o su equipo. Es la más cómoda y la
            más segura: no hay códigos que copiar, y no funciona en un sitio
            falso que imite a éste.
          </li>
          <li>
            <strong className="text-fg">Aplicación de autenticación</strong>: un
            código de seis dígitos que cambia cada 30 segundos —Google
            Authenticator, Microsoft Authenticator, Authy o 1Password—. Sirve en
            cualquier teléfono, incluso sin conexión.
          </li>
        </ul>
        <p
          className="mt-3 max-w-2xl text-sm font-semibold text-brand-700 dark:text-brand-400"
          data-recomendar-ambos
        >
          Le recomendamos las dos: si un día no tiene una a mano, entra con la
          otra.
        </p>
        {obligatorio && (
          <p className="mt-3 text-sm font-semibold text-amber-700 dark:text-amber-400">
            Su figura de usuario tiene acceso a datos de clientes, así que la
            verificación es obligatoria: puede cambiar de método, pero no
            quedarse sin ninguno.
          </p>
        )}
        {!obligatorio && !estado.activo && (
          <p
            className="mt-3 text-sm font-semibold text-brand-700 dark:text-brand-400"
            data-recomendar-2fa
          >
            No es obligatoria para clientes, pero se la recomendamos: su cuenta
            pide combustible a nombre de su empresa, y con ella una contraseña
            filtrada ya no basta para entrar.
          </p>
        )}
      </Card>

      <section className="space-y-3" aria-labelledby="titulo-llaves">
        <h3 id="titulo-llaves" className="text-base font-bold">
          Llaves de acceso
        </h3>
        <PanelLlaves
          llaves={llaves}
          puedeQuitarUltima={!obligatorio || estado.totp}
        />
      </section>

      <section className="space-y-3" aria-labelledby="titulo-aplicacion">
        <h3 id="titulo-aplicacion" className="text-base font-bold">
          Aplicación de autenticación
        </h3>
        <PanelCliente
          activo={estado.totp}
          obligatorio={obligatorio}
          puedeDesactivar={!obligatorio || estado.llaves > 0}
          confirmadoEn={estado.confirmadoEn}
          enrolando={Boolean(secreto)}
          secretoLegible={secreto ? secretoLegible(secreto) : null}
          svg={uri ? svgQr(uri) : null}
        />
      </section>

      {estado.activo && (
        <section className="space-y-3" aria-labelledby="titulo-respaldo">
          <h3 id="titulo-respaldo" className="text-base font-bold">
            Códigos de respaldo y este equipo
          </h3>
          <PanelRespaldo codigosRestantes={estado.codigosRestantes} />
        </section>
      )}
    </div>
  );
}
