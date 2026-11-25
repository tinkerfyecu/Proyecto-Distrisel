import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { clientesSinEmpresa, listarEmpresas, pedidosPendientes } from "@/lib/data";
import { desvincularEmpresaAction, resolverPedidoEmpresaAction } from "@/app/actions/admin";
import { formatDateTime } from "@/lib/format";
import { NuevaEmpresa, VincularCuenta } from "./formularios";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { Icon } from "@/components/dashboard/icons";

export const metadata: Metadata = { title: "Empresas" };

const ESTADO_CUENTA: Record<string, string> = {
  active: "Activa",
  pending: "En revisión",
  suspended: "Suspendida",
};

/** El RUC tal como lo escribió cada uno, comparable: solo los dígitos. */
const soloDigitos = (ruc: string | null) => (ruc ?? "").replace(/\D/g, "");

export default async function EmpresasPage() {
  await requireRole("admin");
  const empresas = listarEmpresas();
  const sueltas = clientesSinEmpresa();
  const pedidos = pedidosPendientes();
  const opciones = empresas.map((e) => ({ id: e.id, nombre: e.nombre, ruc: e.ruc }));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Empresas"
        description="Las cuentas de una misma empresa ven las solicitudes de todas, para no pedir dos veces lo mismo."
      />

      <section className="mb-10" data-pedidos-empresa>
        <h2 className="mb-1 text-lg font-bold">
          Pedidos para unirse{pedidos.length > 0 && ` (${pedidos.length})`}
        </h2>
        <p className="mb-4 text-sm text-fg-muted">
          Cuentas cuyo RUC coincide con el de una empresa. Coincidir no basta: el RUC lo
          escribe quien se registra. Hasta que lo apruebe, la cuenta ve solo lo suyo.
        </p>
        {pedidos.length === 0 ? (
          <p className="text-sm text-fg-subtle">No hay pedidos esperando respuesta.</p>
        ) : (
          <div className="table-wrap">
            <table className="table" style={{ minWidth: "52rem" }}>
              <thead>
                <tr>
                  <th>Cuenta</th>
                  <th>Pide unirse a</th>
                  <th>Estado de la cuenta</th>
                  <th>Desde</th>
                  <th>Decisión</th>
                </tr>
              </thead>
              <tbody>
                {pedidos.map((p) => (
                  <tr key={p.id} data-pedido={p.email}>
                    <td>
                      <p className="font-medium">{p.name}</p>
                      <p className="text-xs text-fg-subtle">{p.email}</p>
                      {p.company && <p className="text-xs text-fg-subtle">Dice: {p.company}</p>}
                    </td>
                    <td>
                      <p className="text-sm font-medium">{p.empresa_nombre}</p>
                      <p className="font-mono text-xs text-fg-subtle">RUC {p.empresa_ruc}</p>
                    </td>
                    <td className="text-sm">{ESTADO_CUENTA[p.status]}</td>
                    <td className="text-sm text-fg-muted">{formatDateTime(p.creado)}</td>
                    <td>
                      <form action={resolverPedidoEmpresaAction} className="flex gap-2">
                        <input type="hidden" name="pedidoId" value={p.id} />
                        <button
                          type="submit"
                          name="decision"
                          value="aprobar"
                          className="btn btn-primary btn-sm"
                        >
                          Aprobar
                        </button>
                        <button
                          type="submit"
                          name="decision"
                          value="rechazar"
                          className="btn btn-outline btn-sm text-red-600 dark:text-red-400"
                        >
                          Rechazar
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mb-10">
        <h2 className="mb-1 text-lg font-bold">Cuentas sin empresa</h2>
        {/* La vinculación no se hace sola por el RUC: lo escribe quien se
            registra, y copiar el de otra empresa le abriría sus pedidos. Se
            propone la empresa del mismo RUC y la decide una persona. */}
        <p className="mb-4 text-sm text-fg-muted">
          Al vincular una cuenta, verá las solicitudes de todas las demás de su empresa,
          con direcciones, volúmenes y precios. Compruebe que la persona trabaja ahí.
        </p>
        {sueltas.length === 0 ? (
          <p className="text-sm text-fg-subtle">Todas las cuentas de cliente tienen empresa.</p>
        ) : (
          <div className="table-wrap">
            <table className="table" style={{ minWidth: "48rem" }}>
              <thead>
                <tr>
                  <th>Cuenta</th>
                  <th>Empresa que indicó</th>
                  <th>Estado</th>
                  <th>Vincular a</th>
                </tr>
              </thead>
              <tbody>
                {sueltas.map((u) => {
                  const ruc = soloDigitos(u.ruc);
                  const sugerida = ruc
                    ? (empresas.find((e) => soloDigitos(e.ruc) === ruc)?.id ?? null)
                    : null;
                  return (
                    <tr key={u.id} data-cuenta={u.email}>
                      <td>
                        <p className="font-medium">{u.name}</p>
                        <p className="text-xs text-fg-subtle">{u.email}</p>
                      </td>
                      <td>
                        <p className="text-sm">{u.company ?? "—"}</p>
                        {u.ruc && <p className="font-mono text-xs text-fg-subtle">{u.ruc}</p>}
                      </td>
                      <td className="text-sm">{ESTADO_CUENTA[u.status]}</td>
                      <td>
                        <VincularCuenta
                          userId={u.id}
                          nombre={u.name}
                          empresaDeclarada={u.company}
                          sugerida={sugerida}
                          empresas={opciones}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mb-10">
        <h2 className="mb-4 text-lg font-bold">Empresas</h2>
        {empresas.length === 0 ? (
          <EmptyState
            icon={<Icon name="usuarios" />}
            title="Todavía no hay empresas"
            description="Vincule una cuenta con «Nueva» o cree la empresa abajo."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {empresas.map((e) => (
              <Card key={e.id} className="p-5">
                <div data-empresa={e.nombre}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-bold">{e.nombre}</h3>
                      {e.ruc && <p className="font-mono text-xs text-fg-subtle">{e.ruc}</p>}
                    </div>
                    <Badge className="border-border-base bg-surface-muted text-fg-muted">
                      {e.en_curso} en curso
                    </Badge>
                  </div>
                  {e.cuentas.length === 0 ? (
                    <p className="mt-3 text-sm text-fg-subtle">Sin cuentas vinculadas.</p>
                  ) : (
                    <ul className="mt-3 divide-y divide-[color:var(--border)]">
                      {e.cuentas.map((u) => (
                        <li key={u.id} className="flex items-center justify-between gap-3 py-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">
                              <Link
                                href={`/portal/clientes/${u.id}`}
                                className="hover:text-brand-600 dark:hover:text-brand-400"
                              >
                                {u.name}
                              </Link>
                            </p>
                            <p className="truncate text-xs text-fg-subtle">
                              {u.email} · {ESTADO_CUENTA[u.status]}
                            </p>
                          </div>
                          <form action={desvincularEmpresaAction}>
                            <input type="hidden" name="userId" value={u.id} />
                            <button
                              type="submit"
                              className="btn btn-ghost btn-sm text-red-600 dark:text-red-400"
                              aria-label={`Desvincular a ${u.name}`}
                            >
                              Desvincular
                            </button>
                          </form>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      <NuevaEmpresa />
    </div>
  );
}
