import { unidadDe, lecturasDeFila, getEstadoTractor } from "../../../utils/estadoTractor";
import { DEFAULT_INTERVALO_KM, getEstadoColectivo } from "../../../utils/estadoColectivo";
import { getIntervalKm } from "../../../utils/serviceHelpers";

/**
 * Lo que muestra la parte de Mantenimiento del Dashboard (30/11/2026): por
 * Tractores, Camionetas y Colectivos, cuántos tienen el service atrasado,
 * cuántas unidades están paradas y el % de la flota que anda (las que no
 * están paradas sobre el total).
 *
 * Cada cuenta es la misma de su pantalla:
 *  - Tractores: la columna Estado de TractoresPreventivo, "Atrasado" más
 *    "Sin service" (un tractor parado cuenta como parado, no como
 *    atrasado). Sin los del grupo 8 (En desuso).
 *  - Camionetas: el Estado y las paradas de Último service
 *    (ServicesUltimoService), con los services del año.
 *  - Colectivos: la columna Estado de ColectivosPreventivo. Los colectivos no
 *    tienen paradas cargadas en el sistema: queda en null.
 */

const GRUPO_EN_DESUSO = 8;

const pedir = (url, vacio) =>
  fetch(url)
    .then((r) => (r.ok ? r.json() : vacio))
    .catch(() => vacio);
const lista = (d) => (Array.isArray(d) ? d : []);
const limpiarCC = (cc) => String(cc || "").replace(/^cc\s*/i, "").trim();
const porcentaje = (total, paradas) =>
  total > 0 && paradas !== null ? Math.round(((total - paradas) / total) * 100) : null;

async function tractores(anio) {
  const [todos, ultimos, horometros, paradosIds] = await Promise.all([
    pedir("/api/tractores", []),
    pedir(`/api/services-tractor/ultimos/${anio}`, []),
    pedir("/api/services-tractor/ultimos-horometros", {}),
    // Solo los ids de los parados (trabajo con máquina parada sin terminar):
    // traer todos los trabajos era lo más pesado del dashboard.
    pedir("/api/trabajos-tractor/parados/ids", []),
  ]);
  const parados = new Set(lista(paradosIds).map(String));
  const flota = lista(todos).filter((t) => Number(t.gruppo) !== GRUPO_EN_DESUSO);
  let soloAtrasados = 0;
  let sinService = 0;
  let paradas = 0;
  flota.forEach((t) => {
    const reg = lista(ultimos).find((u) => u.tractor?._id === t._id || u.tractor === t._id);
    const hmObj = (horometros || {})[t.cc] || (horometros || {})[limpiarCC(t.cc)];
    const unidad = unidadDe(t);
    const intervalo = reg?.intervalo || unidad.intervalo;
    const { hsActuales, hsUltimoService } = lecturasDeFila(hmObj, reg, intervalo);
    const estaParado = parados.has(String(t._id));
    const { label } = getEstadoTractor(hsActuales, hsUltimoService, intervalo, estaParado, unidad.margen);
    // Atrasado + Sin service (30/11/2026): los dos piden ir a hacer el
    // service, como el filtro "Atrasado + Sin service" de la pantalla.
    if (label === "Atrasado") soloAtrasados += 1;
    if (label === "Sin service") sinService += 1;
    if (estaParado) paradas += 1;
  });
  return {
    total: flota.length,
    atrasados: soloAtrasados + sinService,
    // Al pasar el mouse por el número.
    detalleAtrasados: `${soloAtrasados} atrasados + ${sinService} sin service`,
    paradas,
    operativas: porcentaje(flota.length, paradas),
  };
}

async function camionetas(anio) {
  const [todas, ultimos, ultimosKm, paradasIds] = await Promise.all([
    pedir("/api/camionetas", []),
    // Los del año, como la tabla de Último service, que es adonde lleva el número.
    pedir(`/api/services/ultimos/${anio}`, []),
    pedir("/api/kilometros/ultimos", []),
    pedir("/api/paradas/abiertas/ids", []),
  ]);
  const flota = lista(todas);
  const atrasados = lista(ultimosKm).filter((km) => {
    const camId = String(km.camioneta?._id ?? km.camioneta);
    const cam = flota.find((c) => String(c._id) === camId);
    const srv = lista(ultimos).find((u) => String(u.camioneta?._id ?? u.camioneta) === camId);
    if (km.kms == null || srv?.kms == null) return false;
    return km.kms - srv.kms >= getIntervalKm(cam?.patente, srv.kms, km.kms);
  }).length;
  const paradas = new Set(lista(paradasIds).map(String)).size;
  return { total: flota.length, atrasados, paradas, operativas: porcentaje(flota.length, paradas) };
}

async function colectivos(anio) {
  const [todos, ultimos, kilometrajes] = await Promise.all([
    pedir("/api/colectivos", []),
    pedir(`/api/services-colectivo/ultimos/${anio}`, []),
    pedir("/api/services-colectivo/ultimos-kilometrajes", {}),
  ]);
  const flota = lista(todos);
  const atrasados = flota.filter((c) => {
    const reg = lista(ultimos).find((u) => u.colectivo?._id === c._id || u.colectivo === c._id);
    const kmObj = (kilometrajes || {})[c.cc] || (kilometrajes || {})[limpiarCC(c.cc)];
    const kmUltimoService = typeof reg?.kilometraje === "number" ? reg.kilometraje : null;
    return (
      getEstadoColectivo(kmObj?.kilometraje, kmUltimoService, reg?.intervalo || DEFAULT_INTERVALO_KM).label === "Atrasado"
    );
  }).length;
  return { total: flota.length, atrasados, paradas: null, operativas: null };
}

export async function cargarResumenMantenimiento() {
  // Las pantallas de service arrancan en 2026: es el primer año cargado.
  const anio = Math.max(2026, new Date().getFullYear());
  const [t, c, co] = await Promise.all([tractores(anio), camionetas(anio), colectivos(anio)]);
  ultimoResumenMantenimiento = { tractores: t, camionetas: c, colectivos: co };
  return ultimoResumenMantenimiento;
}

// Lo último que se trajo, mientras la pestaña está abierta: al volver al
// dashboard se muestra al instante y después se actualiza (30/11/2026).
export let ultimoResumenMantenimiento = null;

/**
 * Los gráficos por mes (30/11/2026): el back reconstruye cómo estaba cada
 * flota el último día de cada mes del año (dashboard.controller.js). Vuelve
 * null si falla; lo último que trajo queda guardado como el resumen.
 */
// Con la flecha del Dashboard (10/12/2026) se pide otro año: ese no se
// guarda como "lo último", que es siempre el del año en curso.
export async function cargarMensualMantenimiento(anio = new Date().getFullYear()) {
  const d = await pedir(`/api/dashboard/mantenimiento-mensual?anio=${anio}`, null);
  if (anio !== new Date().getFullYear()) return d && !d.error ? d : null;
  if (d && !d.error) ultimoMensualMantenimiento = d;
  return ultimoMensualMantenimiento;
}
export let ultimoMensualMantenimiento = null;
