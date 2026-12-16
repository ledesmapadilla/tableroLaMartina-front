import { GRUPO } from "./permisosCatalogo";

/**
 * Qué permiso pide cada ruta, según la tabla de Roles. App.jsx lo controla en
 * un solo punto, igual que el login: si el rol no ve la pantalla, vuelve a la
 * principal.
 *
 * La primera regla que coincide manda, así que van de la más específica a la
 * más general. Una lista es "alguna de estas". Lo que no figura no pide
 * permiso: la principal, Visitas (se usa sin usuario en la entrada), el login,
 * las OP y Usuarios y Roles, que son solo del superadmin por su cuenta.
 */
const REGLAS = [
  // El Dashboard (16/12/2026), en la tabla de Roles.
  [/^\/dashboard/, "dashboard.ver"],

  // ── Compras ──
  [/^\/compras\/(berdina|sanpablo)\/pedidos\/nuevo/, "compras.pedidos", "editar"],
  [/^\/compras\/(berdina|sanpablo)\/pedidos/, "compras.pedidos"],
  [/^\/compras\/(berdina|sanpablo)\/pendientes/, "compras.pendientes"],
  [/^\/compras\/(berdina|sanpablo)\/?$/, GRUPO.comprasTaller],
  [/^\/compras\/pedidos\/analisis/, "compras.pedidos"],
  // El almacén no lleva regla propia: lo ve el que ve el analista. Marcarlo
  // en Roles (compras.stock) es lo que habilita editarlo, y eso lo controla
  // la pantalla.
  [/^\/compras\/analista/, "compras.analista"],
  [/^\/compras\/comprador/, "compras.comprador"],
  [/^\/compras\/gerencia/, "compras.gerencia"],
  [/^\/compras\/gasoil/, "compras.gasoil"],
  // Caja desde el celular (13/11/2026): cargar pide "Editar".
  [/^\/compras\/caja\/nuevo/, "compras.caja", "editar"],
  [/^\/compras\/caja/, "compras.caja"],
  [/^\/compras\/altas\/proveedores/, "altas.proveedores"],
  [/^\/compras\/altas\/centros-costo/, "altas.centrosCosto"],
  [/^\/compras\/?$/, GRUPO.compras],

  // ── Contable ── (05/11/2026)
  // Caja (13/11/2026): bien restringida, con permiso propio.
  [/^\/contable\/caja/, "contable.caja"],
  [/^\/contable\/\d+\/\d+\/equivalencias/, "contable.equivalencias"],
  // La página Costos (11/11/2026), con permiso propio.
  [/^\/contable\/\d+\/\d+\/comparativa-costos\/[^/]+\/costos/, "contable.costos"],
  [/^\/contable\/\d+\/\d+/, "contable.excel"],
  [/^\/contable/, GRUPO.contable],

  // ── Producción ──
  [/^\/produccion\/altas\/cc/, "altas.centrosCosto"],
  [/^\/produccion\/altas\/personal/, "altas.personal"],
  [/^\/produccion\/altas\/tareas/, "altas.tareas"],
  [/^\/produccion\/altas\/clientes/, "altas.clientes"],
  // Variables dejó de colgar de cada campo y pasó a la entrada (18/09/2026).
  // Sus tres tarjetas tienen permiso propio; el menú se ve si ve alguna.
  [/^\/produccion\/variables\/remuneracion/, "produccion.variables"],
  [/^\/produccion\/variables\/lotes/, "produccion.lotes"],
  [/^\/produccion\/variables\/admisibles/, "produccion.admisibles"],
  [/^\/produccion\/variables/, GRUPO.produccionVariables],
  [/^\/produccion\/certificados\/\d+\/\d+\/planilla/, "produccion.certificacion"],
  // El reporte mensual se abre desde la planilla, con su mismo permiso (07/11/2026).
  [/^\/produccion\/certificados\/\d+\/\d+\/reporte-mensual/, "produccion.certificacion"],
  // Jornalizados se abre desde la planilla, con su mismo permiso (02/11/2026).
  [/^\/produccion\/jornalizados/, "produccion.certificacion"],
  // El historial de una actividad, desde el Dashboard (10/12/2026).
  [/^\/produccion\/historial/, "produccion.certificacion"],
  // El resumen por personal se abre desde la planilla (botón Resumen): lo ve
  // el que carga, aunque no tenga el informe del mes (24/09/2026).
  [/^\/produccion\/certificados\/\d+\/\d+\/informes\/resumen/, "produccion.certificacion"],
  [/^\/produccion\/certificados\/\d+\/\d+\/informes\/mes/, "produccion.informeMes"],
  [/^\/produccion\/certificados\/\d+\/\d+\/informes\/tareas-personal/, "produccion.contable"],
  [/^\/produccion\/certificados\/\d+\/\d+\/informes/, GRUPO.produccionInformes],
  [/^\/produccion\/certificados\/\d+\/\d+/, GRUPO.produccionMes],
  [/^\/produccion/, GRUPO.produccion],

  // ── Camionetas ──
  // El tablero de control, el del botón flotante: va antes que el resto de
  // /camionetas para que mande su propio permiso.
  [/^\/camionetas\/resumen/, "tablero.camionetas"],
  [/^\/camionetas\/altas/, "altas.camionetas"],
  [/^\/camionetas\/checklist\/form/, "camionetas.checklist", "editar"],
  [/^\/camionetas\/checklist/, "camionetas.checklist"],
  [/^\/camionetas\/services\/kilometros/, "camionetas.kilometros"],
  [/^\/camionetas\/services\/ultimo-service/, "camionetas.ultimoService"],
  [/^\/camionetas\/services\/reparaciones\/resumen/, "camionetas.planilla"],
  [/^\/camionetas\/services\/reparaciones\/[^/]+\/reportar/, "camionetas.reportar"],
  [/^\/camionetas\/services\/reparaciones\/[^/]+\/tareas?(\/|$)/, "camionetas.tareas"],
  [/^\/camionetas\/services\/reparaciones\/[^/]+\/historial/, "camionetas.historial"],
  [/^\/camionetas\/services\/reparaciones\/[^/]+\/?$/, GRUPO.camioneta],
  [/^\/camionetas\/services\/reparaciones/, GRUPO.camionetasReparaciones],
  [/^\/camionetas\/services/, GRUPO.camionetasServices],
  [/^\/camionetas\/preventivo/, GRUPO.camionetasPreventivo],
  [/^\/camionetas/, GRUPO.camionetas],

  // ── Tractores ──
  [/^\/tractores\/altas/, "altas.tractores"],
  [/^\/tractores\/preventivo/, "tractores.preventivo"],
  [/^\/tractores\/repuestos/, "tractores.repuestos"],
  [/^\/tractores\/(services\/reparaciones|grupo\/[^/]+)\/resumen/, "tractores.planilla"],
  [/^\/tractores\/grupo\/[^/]+\/reparaciones\/[^/]+\/reportar/, "tractores.reportar"],
  [/^\/tractores\/grupo\/[^/]+\/reparaciones\/[^/]+\/tareas/, "tractores.tareas"],
  [/^\/tractores\/grupo\/[^/]+\/reparaciones\/[^/]+\/historial/, "tractores.historial"],
  [/^\/tractores\/grupo\/[^/]+\/reparaciones\/[^/]+\/?$/, GRUPO.tractor],
  [/^\/tractores\/(reparaciones|grupo|services)/, GRUPO.tractoresReparaciones],
  [/^\/tractores/, GRUPO.tractores],

  // ── Colectivos ──
  [/^\/colectivos\/altas/, "altas.colectivos"],
  [/^\/colectivo\/preventivo/, "colectivos.preventivo"],
  [/^\/colectivo\/reparaciones/, "colectivos.reparaciones"],
  [/^\/colectivo\/repuestos/, "colectivos.repuestos"],
  [/^\/colectivo/, GRUPO.colectivos],

  // ── Reparaciones San Pablo ──
  // La planilla de Reunión (03/12/2026): el permiso del botón que la abre.
  [/^\/reparaciones\/sanpablo\/\d+\/reunion/, "tablero.reunion"],
  [/^\/reparaciones\/sanpablo\/\d+\/(manitous|tolvas|colectivos|carros|escaleras)/, "sanpablo.ingresos"],

  // ── Reunión ──
  // Pendientes solo se llega desde el botón de Reunión, así que pide su permiso.
  [/^\/pendientes/, "tablero.reunion"],

  // ── Inicio de Mantenimiento ──
  [/^\/inicio\/?$/, GRUPO.mantenimiento],
];

/** La regla de una ruta ({ permiso, accion }), o null si no pide permiso. */
export const reglaDeRuta = (pathname) => {
  const regla = REGLAS.find(([patron]) => patron.test(pathname));
  return regla ? { permiso: regla[1], accion: regla[2] || "ver" } : null;
};
