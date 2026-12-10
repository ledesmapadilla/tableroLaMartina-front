import { api } from "../services/api";
import { claveTarea } from "./contable";
import { calcularAjustes, calcularCertificado } from "./certificado";
import { calcularComparativa, partesDeComparativa } from "./calculoComparativa";

/**
 * Todo lo de un mes de una comparativa de Contable, como lo trae su página, y
 * su cálculo (utils/calculoComparativa.js), con las fechas de la
 * certificación. Lo usan el Acumulado (12/11/2026) y el Dashboard
 * (10/12/2026). Devuelve las filas de la solapa Comparativa (gruposComp).
 *
 * Con `preciosGasoil` (la lista de /contable/gasoil, del más nuevo al más
 * viejo) cada fila trae además el gasoil y el resultado, igual que la página
 * Costos (ContableComparativa.jsx, filasResultado): los litros de los partes
 * de sus tareas, al precio del gasoil vigente al cierre de la certificación
 * siguiente, y resultado = Ctv − personal − gasoil.
 */
export async function calcularMesComparativa({ tipo, campo, anio, mes, tareas, alquileres, variables, preciosGasoil = null }) {
  const q = `establecimiento=${campo.id}`;
  const conGasoil = Array.isArray(preciosGasoil);
  const sigAnio = Number(mes) === 12 ? Number(anio) + 1 : Number(anio);
  const sigMes = Number(mes) === 12 ? 1 : Number(mes) + 1;
  const [datos, eq, periodo, cambios, descuentos, siguiente] = await Promise.all([
    api.get(`/contable/filas/${anio}/${mes}`),
    api.get(`/contable/equivalencias?anio=${anio}&mes=${mes}&liviano=1`),
    api.get(`/periodos/${anio}/${mes}?${q}`),
    api.get(`/cambios/${anio}/${mes}?${q}`).catch(() => []),
    api.get(`/descuentos/${anio}/${mes}?${q}`).catch(() => []),
    conGasoil ? api.get(`/periodos/${sigAnio}/${sigMes}?${q}`).catch(() => null) : null,
  ]);
  const desde = (periodo?.desde || "").slice(0, 10);
  const hasta = (periodo?.hasta || "").slice(0, 10);
  const base = {
    desde,
    hasta,
    variables,
    ajustes: calcularAjustes(Array.isArray(cambios) ? cambios : []),
    excluidos: new Set((Array.isArray(descuentos) ? descuentos : []).filter((d) => d.excluido).map((d) => d.persona)),
  };
  // Los partes con las fechas de la certificación, igual que la comparativa.
  const claveMes = `${anio}-${String(mes).padStart(2, "0")}`;
  const partes = await api.get(`/partes?desde=${desde}&hasta=${hasta}&periodo=${claveMes}&resumen=1&${q}`);
  const deVerdad = partesDeComparativa(partes);
  const { filas: filasCert } = calcularCertificado(deVerdad, variables, base.ajustes, campo.id);
  const { gruposComp, juntas } = calcularComparativa({
    tipo,
    campo,
    anio,
    mes,
    filas: Array.isArray(datos?.filas) ? datos.filas : [],
    equivalencias: Array.isArray(eq?.equivalencias) ? eq.equivalencias : [],
    costosEq: Array.isArray(eq?.costos) ? eq.costos : [],
    tareas,
    alquileres,
    multiplicadores: new Map(
      (Array.isArray(eq?.multiplicadores) ? eq.multiplicadores : []).map((m) => [claveTarea(m.nombre), m.factor])
    ),
    lm: { filas: filasCert, excluidos: base.excluidos },
    base,
    rango: { desde, hasta },
  });
  if (!conGasoil) return gruposComp;

  // El gasoil, como la página Costos: un solo precio para todo el período.
  const cierre = (siguiente?.hasta || "").slice(0, 10) || hasta;
  const precio = cierre ? (preciosGasoil.find((p) => String(p.fecha).slice(0, 10) <= cierre)?.precio ?? null) : null;
  const porGrupo = new Map();
  for (const p of deVerdad) {
    const idTarea = String(p.tarea?._id || p.tarea || "");
    const litros = (Number(p.combustible) || 0) + (Number(p.combTurbo) || 0);
    if (!idTarea || litros <= 0) continue;
    const grupo = juntas.grupoDe.get(idTarea) || idTarea;
    const g = porGrupo.get(grupo) || { litros: 0, pesos: 0 };
    g.litros += litros;
    if (precio !== null) g.pesos += litros * precio;
    porGrupo.set(grupo, g);
  }
  return gruposComp.map((f) => {
    const grupos = [...new Set([f.grupoLM, f.grupoCtv, ...(f.gruposLM || []), ...(f.gruposCtv || [])].filter(Boolean))];
    const conLitros = grupos.map((g) => porGrupo.get(g)).filter(Boolean);
    const gasoil = conLitros.length ? conLitros.reduce((a, d) => a + d.pesos, 0) : null;
    return { ...f, gasoil, resultado: (f.subCTV || 0) - (f.subLM || 0) - (gasoil || 0) };
  });
}
