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
 */
export async function cargarResumenContable(anio = new Date().getFullYear(), alAvanzar = () => {}) {
  try {
    const [estados, lista, alquileres, gasoil, ...variables] = await Promise.all([
      Promise.all(Array.from({ length: 12 }, (_, i) => api.get(`/contable/estado/${anio}/${i + 1}`).catch(() => null))),
      api.get("/tareas").catch(() => []),
      api.get("/contable/alquileres").catch(() => []),
      api.get("/contable/gasoil").catch(() => []),
      ...CAMPOS_COMPARATIVA.map((c) => api.get(`/variables?establecimiento=${c.id}`).catch(() => [])),
    ]);
    const meses = estados.map((e, i) => (e?.tabla ? i + 1 : null)).filter(Boolean);
    const tareas = Array.isArray(lista) ? lista : lista?.data || [];
    const trabajos = CAMPOS_COMPARATIVA.flatMap((campo, c) => meses.map((mes) => ({ campo, c, mes })));
    // Por campo: clave de la fila → { tarea, suma del resultado }.
    const porCampo = CAMPOS_COMPARATIVA.map(() => new Map());
    let hechos = 0;
    alAvanzar(0, trabajos.length);
    const pendientes = [...trabajos];
    const trabajar = async () => {
      while (pendientes.length) {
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

    const resultado = { anio, meses: meses.length };
    CAMPOS_COMPARATIVA.forEach((campo, c) => {
      resultado[campo.id === "caspinchango" ? "berdina" : "sanPablo"] = [...porCampo[c].values()].map((a) => ({
        clave: a.clave,
        tarea: a.tarea,
        resultado: meses.length ? a.suma / meses.length : 0,
      }));
    });
    if (anio === new Date().getFullYear()) ultimoResumenContable = resultado;
    return resultado;
  } catch {
    return anio === new Date().getFullYear() ? ultimoResumenContable : null;
  }
}
export let ultimoResumenContable = null;
