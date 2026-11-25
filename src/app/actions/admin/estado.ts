/**
 * Lo que devuelven las acciones de administración a sus formularios. Va aparte
 * porque un archivo «use server» solo puede exportar funciones asíncronas.
 */
export interface AdminState {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
}
