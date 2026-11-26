import type { Metadata } from "next";
import {
  avisoSegundoFactor,
  exigirCambioContrasena,
  exigirSegundoFactor,
  requireRole,
} from "@/lib/auth";
import { cuentaArranque, hayAdministradorPropio, purgarSiToca, sinLeer } from "@/lib/data";
import { AvisoArranque } from "@/components/dashboard/aviso-arranque";
import { menuDelPanel } from "@/components/dashboard/menus";
import { DashboardShell } from "@/components/dashboard/shell";
import { INACTIVIDAD_SEGUNDOS } from "@/lib/session";

export const metadata: Metadata = {
  title: { default: "Administración", template: "%s · Administración" },
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireRole("admin");
  await exigirCambioContrasena(user);
  await exigirSegundoFactor(user);
  const aviso = avisoSegundoFactor(user);
  const arranque = cuentaArranque();
  // Los plazos de conservación se cumplen solos: la primera visita del día de
  // un administrador borra lo caducado. Casi siempre no hace nada.
  purgarSiToca();

  const { area, nav } = menuDelPanel(user);

  return (
    <DashboardShell
      user={user}
      areaLabel={area}
      nav={nav}
      inactividadSegundos={INACTIVIDAD_SEGUNDOS}
      avisoSegundoFactor={aviso}
      campana={{ sinLeer: sinLeer(user.id), todos: "/portal/notificaciones" }}
    >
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
