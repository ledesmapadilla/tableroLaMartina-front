/**
 * Lo que muestra la parte de Producción del Dashboard (10/12/2026): las horas
 * por familia de tarea de Berdina y de San Pablo en el año (lo arma el back,
 * dashboardProduccion.controller.js). Lo del año en curso queda guardado para
 * mostrarlo al instante al volver al dashboard.
 *
 * `mes` (16/12/2026): un mes de certificación, con los cortes de cada campo;
 * null es el año entero. Lo de un mes no se guarda.
 */
export async function cargarResumenProduccion(anio = new Date().getFullYear(), mes = null) {
  try {
    const r = await fetch(`/api/dashboard/produccion?anio=${anio}${mes ? `&mes=${mes}` : ""}`);
    const d = r.ok ? await r.json() : null;
    if (mes || anio !== new Date().getFullYear()) return d && !d.error ? d : null;
    if (d && !d.error) ultimoResumenProduccion = d;
  } catch {
    // Sin red queda lo último que se trajo.
  }
  return ultimoResumenProduccion;
}
export let ultimoResumenProduccion = null;
