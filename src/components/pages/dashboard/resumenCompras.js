/**
 * Lo que muestra la parte de Compras del Dashboard (10/12/2026): lo arma el
 * back (dashboardCompras.controller.js). Vuelve null si falla; lo último que
 * trajo queda guardado para mostrarlo al instante al volver al dashboard.
 */
export async function cargarResumenCompras(anio = new Date().getFullYear()) {
  try {
    // El año es el del gráfico por mes (la flecha del Dashboard). Otro año no
    // se guarda como "lo último", que es siempre el del año en curso.
    const r = await fetch(`/api/dashboard/compras?anio=${anio}`);
    const d = r.ok ? await r.json() : null;
    if (anio !== new Date().getFullYear()) return d && !d.error ? d : null;
    if (d && !d.error) ultimoResumenCompras = d;
  } catch {
    // Sin red queda lo último que se trajo.
  }
  return ultimoResumenCompras;
}
export let ultimoResumenCompras = null;
