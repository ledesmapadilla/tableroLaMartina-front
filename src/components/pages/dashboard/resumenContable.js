import { api } from "../../../services/api";
import { CAMPOS_COMPARATIVA } from "../../../utils/contable";
import { calcularMesComparativa } from "../../../utils/mesComparativa";

/**
 * La parte Contable del Dashboard (10/12/2026): por campo, el resultado por
 * tarea de la página Costos (Ctv − personal − gasoil), promediado en los
 * meses del año que tienen el Excel de Citrusvil cargado. Cada mes sale del
 * mismo cálculo que su página (utils/mesComparativa.js), así que tarda: se
 * hace en el navegador, de a cuatro meses a la vez. `alAvanzar(hechos, total)`
 * va diciendo cuánto falta. Lo del año en curso queda guardado para mostrarlo
 * al instante al volver al dashboard.
 *
 * `cancelado()` (11/12/2026): al salir del dashboard o cambiar de año deja de
 * arrancar meses nuevos. Antes el cálculo seguía por detrás (~170 pedidos) y
 * todo lo demás de la página hacía fila detrás de él. Lo calculado de cada año
 * se reusa durante REUSAR_MS: volver al dashboard en ese rato no recalcula.
 *
 * `mes` (16/12/2026): solo ese mes de certificación (su página Costos usa el
 * corte de ese mes); null es el promedio del año. Lo de un mes se reusa igual
 * pero no queda como "lo último" del año.
 */
const REUSAR_MS = 10 * 60 * 1000;
const guardados = new Map(); // "año" o "año-mes" → { resultado, cuando }

export async function cargarResumenContable(anio = new Date().getFullYear(), alAvanzar = () => {}, cancelado = () => false, mes = null) {
  const claveGuardado = mes ? `${anio}-${mes}` : String(anio);
  const guardado = guardados.get(claveGuardado);
  if (guardado && Date.now() - guardado.cuando < REUSAR_MS) return guardado.resultado;
  try {
    // Con un mes, el corte de la certificación de cada campo, para mostrarlo
    // (16/12/2026); va aunque el mes no tenga Excel.
    const cortes = mes
      ? Promise.all(CAMPOS_COMPARATIVA.map((c) => api.get(`/periodos/${anio}/${mes}?establecimiento=${c.id}`).catch(() => null)))
      : Promise.resolve([]);
    const [estados, lista, alquileres, gasoil, ...variables] = await Promise.all([
      Promise.all(
        (mes ? [mes] : Array.from({ length: 12 }, (_, i) => i + 1)).map((m) =>
          api.get(`/contable/estado/${anio}/${m}`).then((e) => (e ? { ...e, mes: m } : null)).catch(() => null)
        )
      ),
      api.get("/tareas").catch(() => []),
      api.get("/contable/alquileres").catch(() => []),
      api.get("/contable/gasoil").catch(() => []),
      ...CAMPOS_COMPARATIVA.map((c) => api.get(`/variables?establecimiento=${c.id}`).catch(() => [])),
    ]);
    const meses = estados.filter((e) => e?.tabla).map((e) => e.mes);
    const tareas = Array.isArray(lista) ? lista : lista?.data || [];
    const trabajos = CAMPOS_COMPARATIVA.flatMap((campo, c) => meses.map((mes) => ({ campo, c, mes })));
    // Por campo: clave de la fila → { tarea, suma del resultado }.
    const porCampo = CAMPOS_COMPARATIVA.map(() => new Map());
    let hechos = 0;
    alAvanzar(0, trabajos.length);
    const pendientes = [...trabajos];
    const trabajar = async () => {
      while (pendientes.length && !cancelado()) {
        const { campo, c, mes } = pendientes.shift();
        const filas = await calcularMesComparativa({
          tipo: "costos",
          campo,
          anio,
          mes,
          tareas,
          alquileres: Array.isArray(alquileres) ? alquileres : [],
          variables: Array.isArray(variables[c]) ? variables[c] : [],
          preciosGasoil: Array.isArray(gasoil) ? gasoil : [],
        });
        for (const f of filas) {
          const a = porCampo[c].get(f.clave) || { clave: f.clave, tarea: f.tarea, suma: 0 };
          a.suma += f.resultado || 0;
          porCampo[c].set(f.clave, a);
        }
        alAvanzar(++hechos, trabajos.length);
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, trabajos.length) }, trabajar));
    // Cortado a medias: no sirve ni se guarda.
    if (cancelado()) return null;

    const resultado = { anio, mes, meses: meses.length, periodos: {} };
    (await cortes).forEach((p, c) => {
      if (p?.desde) resultado.periodos[CAMPOS_COMPARATIVA[c].id === "caspinchango" ? "berdina" : "sanPablo"] = { desde: p.desde, hasta: p.hasta };
    });
    CAMPOS_COMPARATIVA.forEach((campo, c) => {
      resultado[campo.id === "caspinchango" ? "berdina" : "sanPablo"] = [...porCampo[c].values()].map((a) => ({
        clave: a.clave,
        tarea: a.tarea,
        resultado: meses.length ? a.suma / meses.length : 0,
      }));
    });
    if (!mes && anio === new Date().getFullYear()) ultimoResumenContable = resultado;
    guardados.set(claveGuardado, { resultado, cuando: Date.now() });
    return resultado;
  } catch {
    return !mes && anio === new Date().getFullYear() ? ultimoResumenContable : null;
  }
}
export let ultimoResumenContable = null;
