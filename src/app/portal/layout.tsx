import type { Metadata } from "next";
import {
  avisoSegundoFactor,
  exigirCambioContrasena,
  exigirSegundoFactor,
  requireStaff,
} from "@/lib/auth";
import { cuentaArranque, hayAdministradorPropio, sinLeer } from "@/lib/data";
import { mantenerSiToca } from "@/lib/cotizaciones/mantenimiento";
import { AvisoArranque } from "@/components/dashboard/aviso-arranque";
import { menuDelPanel } from "@/components/dashboard/menus";
import { DashboardShell } from "@/components/dashboard/shell";
import { INACTIVIDAD_SEGUNDOS } from "@/lib/session";

export const metadata: Metadata = {
  title: { default: "Portal interno", template: "%s · Portal · Distrisel" },
  robots: { index: false, follow: false },
};

export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireStaff();
  await exigirCambioContrasena(user);
  await exigirSegundoFactor(user);
  const aviso = avisoSegundoFactor(user);
  mantenerSiToca();

  // Un administrador conserva aquí su menú entero: la mesa de ayuda es una parte
  // de su trabajo, no otra aplicación (ver `menus.ts`).
  const { area, nav } = menuDelPanel(user);
  const arranque = user.role === "admin" ? cuentaArranque() : null;

  return (
    <DashboardShell
      user={user}
      areaLabel={area}
      nav={nav}
      inactividadSegundos={INACTIVIDAD_SEGUNDOS}
      avisoSegundoFactor={aviso}
      campana={{ sinLeer: sinLeer(user.id), todos: "/portal/notificaciones" }}
    >
      {/* La misma banda que en /admin: si sigue la cuenta de arranque, que se vea
          también trabajando en la mesa de ayuda. */}
      {arranque && (
        <AvisoArranque
          puedeBorrar={hayAdministradorPropio()}
          esUnoMismo={arranque.id === user.id}
        />
      )}
      {children}
    </DashboardShell>
  );
}
