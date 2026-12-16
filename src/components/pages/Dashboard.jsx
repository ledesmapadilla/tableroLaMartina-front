import { Fragment, useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Modal, Table } from "react-bootstrap";
import TractorIcon from "../shared/TractorIcon";
import { th, thCentro, td, tdCentro } from "../compras/formato";
import { fmtNro } from "../compras/nroPedido";
import {
  cargarResumenMantenimiento,
  ultimoResumenMantenimiento,
  cargarMensualMantenimiento,
  ultimoMensualMantenimiento,
} from "./dashboard/resumenMantenimiento";
import { cargarResumenCompras, ultimoResumenCompras } from "./dashboard/resumenCompras";
import { cargarResumenProduccion, ultimoResumenProduccion } from "./dashboard/resumenProduccion";
import { cargarResumenContable, ultimoResumenContable } from "./dashboard/resumenContable";

/**
 * Dashboard (30/11/2026): se entra con el botón al lado de Altas en la página
 * principal. Toda la pantalla dividida en cuatro, una parte por cada tarjeta
 * principal (Compras, Mantenimiento, Producción y Contable), con sus colores.
 * El único botón es Inicio, en el centro, que vuelve a la página principal.
 *
 * Por ahora es el formato: los números y las barras son de ejemplo. Lo que
 * va en cada parte se define después; se cambia en PARTES.
 */

// Los colores de cada sección, los mismos de las tarjetas de PaginaPrincipal.
// El orden es el de la pantalla: arriba Producción y Mantenimiento, abajo
// Compras y Contable (Producción y Compras se cambiaron el 10/12/2026).
const PARTES = [
  {
    id: "produccion",
    titulo: "Producción",
    icono: "bi bi-graph-up-arrow",
    oscuro: "#1b4332",
    claro: "#2d6a4f",
    acento: "#10b981",
    // Datos reales desde el 10/12/2026: Berdina y San Pablo lado a lado, con
    // las horas por familia de tarea (dashboardProduccion.controller.js).
    produccion: true,
  },
  {
    id: "mantenimiento",
    titulo: "Mantenimiento",
    icono: "bi bi-tools",
    oscuro: "#1e293b",
    claro: "#334155",
    // Sin fondo propio desde el 10/12/2026: el degradé de la sección, como
    // las otras tres (antes era blanco).
    acento: "#3b82f6",
    // Arriba, una tarjeta por flota con datos reales (30/11/2026).
    // [clave, título, ícono, rótulo del % de activos]
    flotas: [
      ["tractores", "Tractores", "tractor", "% tractores activos"],
      ["camionetas", "Camionetas", "bi bi-truck-front-fill", "% camionetas activas"],
      ["colectivos", "Colectivos", "bi bi-bus-front-fill", "% colectivos activos"],
    ],
    // Tocar un valor lleva a su tabla con el filtro puesto (30/11/2026).
    destinos: {
      tractores: {
        atrasados: ["/tractores/preventivo", "ATRASADO_SIN_SERVICE"],
        paradas: ["/tractores/preventivo", "Parado"],
      },
      camionetas: {
        atrasados: ["/camionetas/services/ultimo-service", "Atrasado"],
        paradas: ["/camionetas/services/ultimo-service", "Parada"],
      },
      colectivos: {
        atrasados: ["/colectivo/preventivo", "Atrasado"],
      },
    },
    grafico: "Services por mes",
    lista: "Próximos services",
  },
  {
    id: "compras",
    titulo: "Compras",
    icono: "bi bi-cart-fill",
    oscuro: "#7a1828",
    claro: "#9d2235",
    acento: "#f59e0b",
    // Datos reales desde el 10/12/2026: tres tarjetas, cada una con sus días
    // promedio debajo (dashboardCompras.controller.js). Abajo sigue el ejemplo.
    compras: true,
    grafico: "Pedidos por semana",
    lista: "Últimos pedidos",
  },
  {
    id: "contable",
    titulo: "Contable",
    icono: "bi bi-calculator-fill",
    oscuro: "#164e63",
    claro: "#0e7490",
    acento: "#22d3ee",
    // Datos reales desde el 10/12/2026: Berdina y San Pablo lado a lado, con
    // la torta del resultado por tarea de Costos, promedio mensual del año.
    contable: true,
  },
];

// Las barras de ejemplo del gráfico: solo para ver el formato.
const BARRAS_EJEMPLO = [40, 65, 52, 80, 58, 72, 90, 64, 76, 48, 85, 70];

/**
 * La tarjeta de una flota en Mantenimiento: service atrasado, unidades
 * paradas y el % que anda. `datos` es null mientras carga; un valor null
 * es que esa flota no lo tiene cargado (los colectivos no tienen paradas).
 */
function TarjetaFlota({ titulo, icono, rotuloActivos, datos, acento, destinos = {}, base }) {
  const navigate = useNavigate();
  const cargando = datos === null;
  const sinDato = (v) => v === null || v === undefined;
  // Cuánto representa un número sobre el total de la flota.
  const pct = (n) => (datos?.total > 0 && !sinDato(n) ? `${Math.round((n / datos.total) * 100)}%` : null);
  const filas = [
    ["Service atrasado", datos?.atrasados, pct(datos?.atrasados), datos?.atrasados > 0, destinos.atrasados],
    ["Unidad parada", datos?.paradas, pct(datos?.paradas), datos?.paradas > 0, destinos.paradas],
    [rotuloActivos, sinDato(datos?.operativas) ? null : `${datos.operativas}%`, null, false, null],
  ];
  return (
    <div
      className="flex-fill rounded-3 px-2 py-2 d-flex flex-column"
      // Como las tarjetas de Compras (10/12/2026): fondo claro y borde blanco.
      style={{ background: conVelo("rgba(255, 255, 255, 0.1)", base), border: BORDE_TARJETA, minWidth: 0 }}
    >
      {/* El nombre centrado; el total de unidades, chico, a la derecha. */}
      {/* El título se destaca (30/11/2026): más grande, en semi-negrita y con
          una raya del color de la sección debajo. */}
      <div
        className="position-relative d-flex align-items-center justify-content-center gap-2 mb-2 pb-1 text-white"
        style={{ fontSize: "1rem", fontWeight: 600, letterSpacing: "0.02em", borderBottom: `2px solid ${acento}` }}
      >
        {icono === "tractor" ? (
          <TractorIcon size="1.1em" color={acento} />
        ) : (
          <i className={icono} style={{ color: acento }}></i>
        )}
        <span className="text-truncate">{titulo}</span>
        {datos && (
          <span
            className="position-absolute end-0"
            style={{ fontSize: "0.64rem", fontWeight: 400, letterSpacing: 0, color: "rgba(255,255,255,0.6)" }}
            title="Unidades en la flota"
          >
            {datos.total} u.
          </span>
        )}
      </div>
      {filas.map(([rotulo, v, porcentajeFila, alerta, destino]) => (
        <div
          key={rotulo}
          className="d-flex align-items-baseline gap-1"
          style={{ fontSize: "0.74rem", color: "rgba(255,255,255,0.75)", lineHeight: 1.5 }}
          title={
            rotulo === rotuloActivos
              ? "Unidades que no están paradas sobre el total de la flota"
              : rotulo === "Service atrasado" && datos?.detalleAtrasados
                ? datos.detalleAtrasados
                : undefined
          }
        >
          <span className="text-truncate me-auto">{rotulo}</span>
          {destino && !cargando && !sinDato(v) ? (
            <button
              type="button"
              className="dashboard-valor"
              onClick={() => navigate(destino[0], { state: { filtroEstado: destino[1] } })}
              title="Ver en la tabla, con el filtro puesto"
              style={{ fontSize: "1rem", color: alerta ? "#fca5a5" : "#fff" }}
            >
              {v}
            </button>
          ) : (
            <span style={{ fontSize: "1rem", color: alerta ? "#fca5a5" : "#fff" }}>
              {cargando ? "…" : sinDato(v) ? "s/d" : v}
            </span>
          )}
          {porcentajeFila && (
            <span style={{ fontSize: "0.68rem", color: alerta ? "#fca5a5" : "rgba(255,255,255,0.6)", minWidth: "2.6em", textAlign: "right" }}>
              {porcentajeFila}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

// El degradé de una sección, con sus colores.
const degradeDe = (parte) => `linear-gradient(135deg, ${parte.oscuro} 0%, ${parte.claro} 100%)`;
// Un velo (color semitransparente) sobre un fondo. Sin fondo, el velo solo:
// se ve lo de atrás, como siempre.
const conVelo = (velo, base) => (base ? `linear-gradient(${velo}, ${velo}), ${base}` : velo);

// Los colores de las dos barras de cada mes.
const COLOR_ATRASADO = "#f87171";
const COLOR_PARADA = "#fbbf24";
const INICIALES_MES = ["E", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const NOMBRES_MES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

/**
 * El gráfico de una flota (30/11/2026): por cada mes del año, dos barras
 * (service atrasado y unidades paradas) como estaban el último día del mes,
 * (el % activos va solo en el cartel del mouse). `meses` es null mientras carga; un mes en null no
 * tiene datos (antes de la primera carga, o un mes que no llegó).
 */
function GraficoMensual({ titulo, meses, sinParadas, base }) {
  const lista = Array.from({ length: 12 }, (_, i) => (meses ? meses[i] ?? null : null));
  // La escala: el mayor valor del año de esa flota.
  const maximo = Math.max(1, ...lista.flatMap((m) => (m ? [m.atrasados || 0, m.paradas || 0] : [])));
  const alto = (v) => `${Math.max(v ? 4 : 0, (v / maximo) * 100)}%`;
  const hayDatos = lista.some(Boolean);

  return (
    <div
      className="d-flex flex-column rounded-3 p-2"
      style={{ flex: "1 1 0", minWidth: 0, background: conVelo("rgba(0, 0, 0, 0.15)", base), border: BORDE_TARJETA }}
    >
      <div className="d-flex align-items-center gap-2 flex-wrap" style={{ fontSize: "0.66rem", color: "rgba(255,255,255,0.75)" }}>
        <span className="me-auto text-white" style={{ fontSize: "0.74rem" }}>
          {titulo} por mes
        </span>
        <span className="d-flex align-items-center gap-1">
          <span style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: COLOR_ATRASADO }} />
          Atrasado
        </span>
        {!sinParadas && (
          <span className="d-flex align-items-center gap-1">
            <span style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: COLOR_PARADA }} />
            Parada
          </span>
        )}
      </div>

      {meses === null ? (
        <div className="flex-grow-1 d-flex align-items-center justify-content-center" style={{ fontSize: "0.72rem", color: "rgba(255,255,255,0.6)" }}>
          Cargando…
        </div>
      ) : !hayDatos ? (
        <div className="flex-grow-1 d-flex align-items-center justify-content-center text-center" style={{ fontSize: "0.72rem", color: "rgba(255,255,255,0.6)" }}>
          Sin services cargados este año
        </div>
      ) : (
        <div className="d-flex flex-grow-1 pt-1" style={{ minHeight: 0, gap: "2px" }}>
          {lista.map((m, i) => (
            <div
              key={i}
              className="d-flex flex-column align-items-center"
              style={{ flex: "1 1 0", minWidth: 0 }}
              title={
                m
                  ? `${NOMBRES_MES[i]}: ${m.atrasados} con service atrasado` +
                    (sinParadas ? "" : `, ${m.paradas} paradas, ${m.activos}% activos`) +
                    " (al último día del mes)"
                  : `${NOMBRES_MES[i]}: sin datos`
              }
            >
              <div className="d-flex align-items-end justify-content-center w-100 flex-grow-1" style={{ minHeight: 0, gap: "1px" }}>
                {m ? (
                  <>
                    <div className="rounded-top" style={{ width: "45%", height: alto(m.atrasados), backgroundColor: COLOR_ATRASADO }} />
                    {!sinParadas && (
                      <div className="rounded-top" style={{ width: "45%", height: alto(m.paradas), backgroundColor: COLOR_PARADA }} />
                    )}
                  </>
                ) : null}
              </div>
              <span style={{ fontSize: "0.58rem", color: m ? "rgba(255,255,255,0.75)" : "rgba(255,255,255,0.3)" }}>
                {INICIALES_MES[i]}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const diasTexto = (n) => n.toLocaleString("es-AR", { maximumFractionDigits: 1 });

/**
 * Una tarjeta de Compras (10/12/2026). Las tres llevan lo mismo y en el mismo
 * lugar, para que queden simétricas y con las barritas a la misma altura: el
 * número, su nombre, un dato más y la barrita de días promedio, con qué mide
 * entre paréntesis. El largo de la barrita es sobre la tarjeta que más días
 * tiene.
 */
function TarjetaCompras({ t, maximoDias, cargando, onVer }) {
  // El número se toca y abre el detalle de esos pedidos (10/12/2026).
  const numero = (valor, ver, estilo) =>
    cargando ? (
      <span className="text-white" style={estilo}>…</span>
    ) : (
      <button type="button" className="dashboard-valor text-white" style={estilo} onClick={() => onVer(ver)} title="Ver el detalle">
        {valor}
      </button>
    );
  const hayDias = t.dias !== null && t.dias !== undefined;
  return (
    <div
      className="d-flex flex-column rounded-3 px-2 py-2 text-center"
      style={{ flex: "1 1 0", minWidth: 0, backgroundColor: "rgba(255, 255, 255, 0.1)", border: "1px solid rgba(255, 255, 255, 0.14)" }}
    >
      {t.filas ? (
        // Renglones de número a la izquierda y nombre a la derecha (la
        // primera tarjeta: hechos y cerrados).
        <div
          className="mx-auto text-start"
          style={{ display: "grid", gridTemplateColumns: "auto auto", columnGap: "8px", alignItems: "baseline" }}
        >
          {t.filas.map(([valor, nombre, ver]) => (
            <Fragment key={nombre}>
              <span className="text-end">{numero(valor, ver, { fontSize: "1.5rem", lineHeight: 1.1 })}</span>
              <span className="text-truncate" style={{ fontSize: "0.74rem", color: "rgba(255,255,255,0.85)", fontWeight: 600 }}>
                {nombre}
              </span>
            </Fragment>
          ))}
        </div>
      ) : (
        <>
          <div>{numero(t.valor, t.ver, { fontSize: "1.5rem", lineHeight: 1.1 })}</div>
          <div className="text-truncate" style={{ fontSize: "0.72rem", color: "rgba(255,255,255,0.8)", fontWeight: 600 }}>
            {t.rotulo}
          </div>
          <div className="text-truncate" style={{ fontSize: "0.72rem", color: "rgba(255,255,255,0.75)" }}>
            {cargando ? "…" : t.segundo}
          </div>
        </>
      )}
      {/* La barrita va abajo de todo y su texto ocupa siempre dos renglones:
          así queda a la misma altura en las tres tarjetas. */}
      <div className="flex-grow-1" />
      <div className="mt-2">
        <div className="rounded-pill overflow-hidden" style={{ height: "6px", backgroundColor: "rgba(255,255,255,0.15)" }}>
          {hayDias && (
            <div
              className="rounded-pill"
              style={{ height: "100%", width: `${maximoDias > 0 ? Math.max(4, (t.dias / maximoDias) * 100) : 0}%`, backgroundColor: t.color }}
            />
          )}
        </div>
        <div style={{ fontSize: "0.7rem", color: "rgba(255,255,255,0.8)", marginTop: "2px", minHeight: "2.6em", lineHeight: 1.3 }}>
          {hayDias ? (
            <>
              <span style={{ color: t.color, fontWeight: 700, fontSize: "0.82rem" }}>{diasTexto(t.dias)}</span> días promedio
              {t.aclaracionDias && <span style={{ color: "rgba(255,255,255,0.65)" }}> ({t.aclaracionDias})</span>}
            </>
          ) : cargando ? (
            "…"
          ) : (
            "s/d"
          )}
        </div>
      </div>
    </div>
  );
}

// El borde blanco de las tarjetas de Compras: el mismo arriba y abajo.
const BORDE_TARJETA = "1px solid rgba(255, 255, 255, 0.14)";

// Las tres barras de cada mes en Compras, con los colores de las tarjetas.
const SERIES_COMPRAS = [
  ["hechos", "Pedidos hechos", "#f59e0b"],
  ["analisis", "Pendientes de análisis", "#fb7185"],
  ["op", "Pendientes de OP", "#38bdf8"],
];

/**
 * Compras por mes (10/12/2026): de los pedidos hechos en cada mes del año,
 * cuántos son y cuántos de ellos están hoy pendientes de análisis y de OP (no
 * lo acumulado de meses anteriores). Sumando los meses da lo de las tarjetas.
 */
function GraficoCompras({ meses, cargando }) {
  const lista = Array.from({ length: 12 }, (_, i) => (meses ? meses[i] ?? null : null));
  const maximo = Math.max(1, ...lista.flatMap((m) => (m ? SERIES_COMPRAS.map(([k]) => m[k] || 0) : [])));
  const alto = (v) => `${Math.max(v ? 4 : 0, (v / maximo) * 100)}%`;
  return (
    <div className="d-flex flex-column rounded-3 p-2" style={{ flex: "3 1 0", minWidth: 0, backgroundColor: "rgba(0, 0, 0, 0.15)", border: BORDE_TARJETA }}>
      <div className="d-flex align-items-center gap-2 flex-wrap" style={{ fontSize: "0.66rem", color: "rgba(255,255,255,0.75)" }}>
        <span className="me-auto text-white" style={{ fontSize: "0.74rem" }}>
          Pedidos por mes
        </span>
        {SERIES_COMPRAS.map(([k, nombre, color]) => (
          <span key={k} className="d-flex align-items-center gap-1">
            <span style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: color }} />
            {nombre}
          </span>
        ))}
      </div>
      {cargando ? (
        <div className="flex-grow-1 d-flex align-items-center justify-content-center" style={{ fontSize: "0.72rem", color: "rgba(255,255,255,0.6)" }}>
          Cargando…
        </div>
      ) : (
        <div className="d-flex flex-grow-1 pt-1" style={{ minHeight: 0, gap: "2px" }}>
          {lista.map((m, i) => (
            <div
              key={i}
              className="d-flex flex-column align-items-center"
              style={{ flex: "1 1 0", minWidth: 0 }}
              title={
                m
                  ? `${NOMBRES_MES[i]}: ${m.hechos} pedidos hechos; de esos, hoy ${m.analisis} pendientes de análisis y ${m.op} de OP`
                  : `${NOMBRES_MES[i]}: sin datos`
              }
            >
              <div className="d-flex align-items-end justify-content-center w-100 flex-grow-1" style={{ minHeight: 0, gap: "1px" }}>
                {m &&
                  SERIES_COMPRAS.map(([k, , color]) => (
                    <div key={k} className="rounded-top" style={{ width: "30%", height: alto(m[k] || 0), backgroundColor: color }} />
                  ))}
              </div>
              <span style={{ fontSize: "0.58rem", color: m ? "rgba(255,255,255,0.75)" : "rgba(255,255,255,0.3)" }}>
                {INICIALES_MES[i]}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const pesos = (n) =>
  new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format(n || 0);

// Los tres renglones de lo comprado: [clave en el back, nombre].
const RENGLONES_COMPRADO = [
  ["total", "Total compras"],
  ["berdina", "Compras Berdina"],
  ["sanPablo", "Compras San Pablo"],
];

/**
 * Compras en $ (10/12/2026): lo comprado con órdenes de pago, en total, de
 * Berdina y de San Pablo. Tocar un renglón abre el detalle por grupo.
 */
function CompradoCompras({ comprado, cargando }) {
  const [abierto, setAbierto] = useState(null);
  const detalle = abierto ? comprado?.[abierto] : null;
  const grupos = detalle
    ? Object.entries(detalle.porGrupo).sort((a, b) => b[1] - a[1])
    : [];
  return (
    <div className="d-flex flex-column rounded-3 p-2" style={{ flex: "2 1 0", minWidth: 0, backgroundColor: "rgba(0, 0, 0, 0.15)", border: BORDE_TARJETA }}>
      <span style={{ fontSize: "0.72rem", color: "rgba(255,255,255,0.75)" }}>Compras en $ (órdenes de pago)</span>
      {/* Los tres renglones se reparten el alto de la tarjeta: no se salen. */}
      <div className="d-flex flex-column gap-1 pt-2 flex-grow-1" style={{ minHeight: 0 }}>
        {RENGLONES_COMPRADO.map(([clave, nombre]) => (
          <button
            key={clave}
            type="button"
            disabled={cargando}
            onClick={() => setAbierto(clave)}
            className="dashboard-renglon d-flex justify-content-between align-items-center px-2 rounded-2 border-0 text-start"
            style={{
              flex: "1 1 0",
              minHeight: 0,
              maxHeight: "34px",
              color: "rgba(255,255,255,0.9)",
              // El total, en el ámbar de Compras.
              backgroundColor: clave === "total" ? "rgba(245, 158, 11, 0.35)" : "rgba(255,255,255,0.06)",
              border: clave === "total" ? "1px solid rgba(245, 158, 11, 0.7)" : "none",
            }}
            title="Ver el detalle por grupo"
          >
            <span className="text-truncate" style={{ fontSize: "0.76rem", fontWeight: 400 }}>
              {nombre}
            </span>
            <span className="text-white" style={{ fontSize: "0.88rem", fontWeight: 400, whiteSpace: "nowrap" }}>
              {cargando ? "…" : pesos(comprado?.[clave]?.total)}
            </span>
          </button>
        ))}
      </div>

      <Modal show={Boolean(detalle)} onHide={() => setAbierto(null)} centered contentClassName="border-0 shadow-lg rounded-4">
        <Modal.Header
          closeButton
          closeVariant="white"
          style={{ backgroundColor: "#7a1828", color: "#fff", borderTopLeftRadius: "1rem", borderTopRightRadius: "1rem" }}
        >
          <Modal.Title className="fs-6 fw-bold d-flex align-items-center gap-2 text-white">
            <i className="bi bi-cart-fill" style={{ color: "#f59e0b" }}></i>
            <span>{RENGLONES_COMPRADO.find(([k]) => k === abierto)?.[1]} por grupo</span>
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-3">
          <div className="rounded-3 overflow-auto" style={{ border: "1px solid #cbd5e1", maxHeight: "60vh" }}>
            <Table className="mb-0 tabla-informe" style={{ width: "100%" }}>
              <thead style={{ position: "sticky", top: 0, zIndex: 1 }}>
                <tr>
                  <th style={th}>Grupo</th>
                  <th style={{ ...thCentro, textAlign: "right" }}>$</th>
                  <th style={{ ...thCentro, textAlign: "right" }}>%</th>
                </tr>
              </thead>
              <tbody>
                {grupos.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="text-center text-muted py-3" style={td}>
                      No hay compras
                    </td>
                  </tr>
                ) : (
                  grupos.map(([grupo, monto]) => (
                    <tr key={grupo}>
                      <td style={td}>{grupo}</td>
                      <td style={{ ...td, textAlign: "right", fontWeight: 600 }}>{pesos(monto)}</td>
                      <td style={{ ...td, textAlign: "right", color: "#64748b" }}>
                        {detalle.total ? `${((monto / detalle.total) * 100).toLocaleString("es-AR", { maximumFractionDigits: 1 })}%` : ""}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {grupos.length > 0 && (
                <tfoot>
                  <tr>
                    <td style={{ ...td, fontWeight: 700 }}>Total</td>
                    <td style={{ ...td, textAlign: "right", fontWeight: 700 }}>{pesos(detalle.total)}</td>
                    <td style={{ ...td, textAlign: "right", fontWeight: 700 }}>100%</td>
                  </tr>
                </tfoot>
              )}
            </Table>
          </div>
        </Modal.Body>
      </Modal>
    </div>
  );
}

// Qué pedidos muestra el detalle de cada número de las tarjetas.
const DETALLES_COMPRAS = {
  hechos: { titulo: "Pedidos hechos", filtro: () => true },
  cerrados: { titulo: "Pedidos cerrados", filtro: (p) => p.categoria === "cerrado" },
  analisis: { titulo: "Pendientes de análisis", filtro: (p) => p.categoria === "analisis" },
  op: { titulo: "Pendientes de OP", filtro: (p) => p.categoria === "op" },
};

/**
 * El detalle de un número de las tarjetas de Compras (10/12/2026): los
 * pedidos que cuenta, del más nuevo al más viejo, con su número, fecha,
 * título, cantidad de ítems y los estados de sus ítems.
 */
function DetallePedidos({ ver, lista, onHide }) {
  const def = ver ? DETALLES_COMPRAS[ver] : null;
  const pedidos = def ? (lista || []).filter(def.filtro) : [];
  return (
    <Modal show={Boolean(def)} onHide={onHide} centered size="lg" contentClassName="border-0 shadow-lg rounded-4">
      <Modal.Header
        closeButton
        closeVariant="white"
        style={{ backgroundColor: "#7a1828", color: "#fff", borderTopLeftRadius: "1rem", borderTopRightRadius: "1rem" }}
      >
        <Modal.Title className="fs-6 fw-bold d-flex align-items-center gap-2 text-white">
          <i className="bi bi-cart-fill" style={{ color: "#f59e0b" }}></i>
          <span>
            {def?.titulo} ({pedidos.length})
          </span>
        </Modal.Title>
      </Modal.Header>
      <Modal.Body className="p-3">
        <div className="rounded-3 overflow-auto" style={{ border: "1px solid #cbd5e1", maxHeight: "65vh" }}>
          <Table className="mb-0 tabla-informe" style={{ width: "100%" }}>
            <thead style={{ position: "sticky", top: 0, zIndex: 1 }}>
              <tr>
                <th style={thCentro}>Pedido</th>
                <th style={thCentro}>Fecha</th>
                <th style={th}>Título / repuesto</th>
                <th style={thCentro}>Ítems</th>
                <th style={th}>Estado</th>
              </tr>
            </thead>
            <tbody>
              {pedidos.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center text-muted py-3" style={td}>
                    No hay pedidos
                  </td>
                </tr>
              ) : (
                pedidos.map((p) => (
                  <tr key={p.id}>
                    <td style={{ ...tdCentro, fontWeight: 600, whiteSpace: "nowrap" }}>{fmtNro(p.nro, p.src, p.origen, p.servicio, p.reparacionAnual)}</td>
                    <td style={{ ...tdCentro, whiteSpace: "nowrap" }}>
                      {p.fecha ? new Date(p.fecha).toLocaleDateString("es-AR", { timeZone: "UTC" }) : ""}
                    </td>
                    <td style={td}>{p.titulo}</td>
                    <td style={tdCentro}>{p.items}</td>
                    <td style={td}>{p.estados.join(", ")}</td>
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        </div>
      </Modal.Body>
    </Modal>
  );
}

// El color de cada familia de tarea: el mismo en Berdina y en San Pablo.
const COLORES_FAMILIA = {
  Pulverizado: "#38bdf8",
  "Pulv. con arco": "#7dd3fc",
  Herbicida: "#a3e635",
  Desmalezado: "#f59e0b",
  "Horas La Martina": "#f472b6",
  "Horas tractor y máquina": "#a78bfa",
  Motogenerador: "#fb923c",
  Riego: "#22d3ee",
  Fertilización: "#facc15",
};
const cantidadTexto = (n) => n.toLocaleString("es-AR", { maximumFractionDigits: 0 });
// Cómo se escribe cada unidad al lado del número; una nueva va en minúscula.
const UNIDAD_CORTA = { Tancadas: "tancadas", Plantas: "plantas", Hectárea: "ha", Horas: "hs" };
const unidadCorta = (u) => UNIDAD_CORTA[u] || String(u || "").toLowerCase();
// El orden de las actividades, el mismo en los dos campos (10/12/2026); a
// igual actividad, primero tancadas, después plantas, ha y hs. Una actividad
// que no está en la lista va al final, por cantidad de partes.
const ORDEN_FAMILIAS = ["Pulverizado", "Pulv. con arco", "Herbicida", "Desmalezado", "Fertilización", "Riego", "Horas La Martina", "Horas tractor y máquina", "Motogenerador"];
const ORDEN_UNIDADES = ["Tancadas", "Plantas", "Hectárea", "Horas"];
const lugar = (lista, x) => (lista.includes(x) ? lista.indexOf(x) : lista.length);
// La clave interna de cada campo, para el historial.
const CLAVE_CAMPO = { Berdina: "caspinchango", "San Pablo": "san-pablo" };

/**
 * Un campo de Producción (10/12/2026): la cantidad de cada familia de tarea
 * en el año, con su valor y su unidad al lado, en una sola lista, en el
 * mismo orden en los dos campos. Las que tienen los dos campos van primero y
 * en la misma línea en las dos tarjetas; las de un solo campo, al final.
 * Tocar una lleva a su historial. El largo de la barra es contra la mayor de
 * la misma unidad (no se comparan plantas con tancadas). Al pasar el mouse:
 * partes, horas y tareas que junta.
 */
const claveFila = (f) => `${f.familia}|${f.unidad}`;
// El filtro de período de Producción (16/12/2026): el año o un mes de
// certificación.
const MESES_PRODUCCION = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];
// "26/10" de una fecha del back (medianoche UTC).
const diaMes = (f) => (f ? String(f).slice(0, 10).split("-").reverse().slice(0, 2).join("/") : "");
function GraficoTareas({ titulo, familias, anio, cargando, compartidas, mes, periodo }) {
  const navigate = useNavigate();
  const sola = (f) => (compartidas?.has(claveFila(f)) ? 0 : 1);
  const filas = [...(familias || [])].sort(
    (a, b) =>
      sola(a) - sola(b) ||
      lugar(ORDEN_FAMILIAS, a.familia) - lugar(ORDEN_FAMILIAS, b.familia) ||
      lugar(ORDEN_UNIDADES, a.unidad) - lugar(ORDEN_UNIDADES, b.unidad) ||
      b.partes - a.partes
  );
  const verHistorial = (f) =>
    navigate(
      `/produccion/historial/${CLAVE_CAMPO[titulo]}?${new URLSearchParams({
        anio,
        // El mes de certificación elegido en el Dashboard (16/12/2026).
        ...(mes ? { mes } : {}),
        familia: f.familia,
        unidad: f.unidad,
        tareas: (f.tareaIds || []).join(","),
      })}`
    );
  const maximoDe = (unidad) => Math.max(1, ...filas.filter((f) => f.unidad === unidad).map((f) => f.cantidad));
  const aviso = (texto) => (
    <div className="flex-grow-1 d-flex align-items-center justify-content-center" style={{ fontSize: "0.72rem", color: "rgba(255,255,255,0.6)" }}>
      {texto}
    </div>
  );
  return (
    <div
      className="d-flex flex-column rounded-3 p-2"
      style={{ flex: "1 1 0", minWidth: 0, backgroundColor: "rgba(0, 0, 0, 0.15)", border: BORDE_TARJETA }}
    >
      <div className="d-flex align-items-baseline gap-2 mb-1 pb-1 text-white" style={{ borderBottom: "2px solid #10b981" }}>
        <span style={{ fontSize: "1rem", fontWeight: 600 }}>{titulo}</span>
        <span
          className="ms-auto"
          style={{ fontSize: "0.68rem", color: "rgba(255,255,255,0.7)" }}
          title={periodo ? "El corte de la certificación de este campo" : undefined}
        >
          {/* Con un mes, el corte de la certificación de este campo. */}
          {mes && periodo ? `${diaMes(periodo.desde)} al ${diaMes(periodo.hasta)}` : anio}
        </span>
      </div>
      {cargando ? (
        aviso("Cargando…")
      ) : !filas.length ? (
        aviso(`Sin partes cargados en ${mes ? `${MESES_PRODUCCION[mes - 1].toLowerCase()} de ` : ""}${anio}`)
      ) : (
        // Arriba y con separación fija (no repartidas): así la línea de cada
        // actividad cae a la misma altura en Berdina y en San Pablo.
        <div className="d-flex flex-column flex-grow-1 overflow-auto pt-1" style={{ minHeight: 0, gap: "6px" }}>
          {filas.map((f) => (
            <button
              type="button"
              key={claveFila(f)}
              onClick={() => verHistorial(f)}
              className="dashboard-renglon d-flex align-items-center gap-2 border-0 rounded-2 px-1 text-start"
              style={{ fontSize: "0.7rem", color: "rgba(255,255,255,0.85)", background: "none", height: "18px", flexShrink: 0 }}
              title={`${f.familia}: ${cantidadTexto(f.cantidad)} ${f.unidad.toLowerCase()} en ${f.partes} partes (${cantidadTexto(f.horas)} hs).${f.familia === "Pulverizado" && f.unidad === "Tancadas" ? " Sin las tancadas de la nodriza." : ""} ${f.tareas.join(", ")}. Tocá para ver el historial.`}
            >
              <span className="text-truncate text-end flex-shrink-0" style={{ width: "34%" }}>
                {f.familia}
              </span>
              <div className="flex-grow-1 rounded-pill overflow-hidden" style={{ height: "9px", backgroundColor: "rgba(255,255,255,0.1)" }}>
                <div
                  className="rounded-pill"
                  style={{
                    height: "100%",
                    width: `${Math.max(2, (f.cantidad / maximoDe(f.unidad)) * 100)}%`,
                    backgroundColor: COLORES_FAMILIA[f.familia] || "#94a3b8",
                  }}
                />
              </div>
              <span className="text-end flex-shrink-0 text-nowrap" style={{ width: "8.2em" }}>
                <span className="text-white">{cantidadTexto(f.cantidad)}</span>{" "}
                <span style={{ color: "rgba(255,255,255,0.6)" }}>{unidadCorta(f.unidad)}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Los colores de las porciones: los de la torta de Contable › Costos.
const COLORES_TORTA = [
  "#6d28d9", "#0e7490", "#15803d", "#c2410c", "#be185d", "#4338ca",
  "#a16207", "#0f766e", "#7c3aed", "#b91c1c", "#0369a1", "#65a30d",
];
// Las porciones de menos de este porcentaje van juntas en "Otras".
const MINIMO_PORCION = 3;
// Al lado del nombre, el % de las porciones chicas (las grandes lo llevan adentro).
const pctChico = (n) => (n < 7 ? ` ${Math.round(n * 10) / 10}%`.replace(".", ",") : "");
// El nombre de una porción en renglones de hasta 22 letras, cortando entre
// palabras; dos renglones como mucho (el resto, "…"; completo en el title).
const LARGO_RENGLON_TORTA = 22;
const partirNombre = (texto) => {
  const lineas = [];
  for (const palabra of String(texto).split(/\s+/).filter(Boolean)) {
    const ultima = lineas[lineas.length - 1];
    if (ultima !== undefined && `${ultima} ${palabra}`.length <= LARGO_RENGLON_TORTA) lineas[lineas.length - 1] = `${ultima} ${palabra}`;
    else lineas.push(palabra.length > LARGO_RENGLON_TORTA ? `${palabra.slice(0, LARGO_RENGLON_TORTA - 1)}…` : palabra);
  }
  if (lineas.length <= 2) return lineas;
  const segunda = `${lineas.slice(1).join(" ")}`;
  return [lineas[0], `${segunda.slice(0, LARGO_RENGLON_TORTA - 1)}…`];
};
const pct = (n) => `${n.toLocaleString("es-AR", { maximumFractionDigits: n < 10 ? 1 : 0 })} %`;
// Una porción de torta, del ángulo a0 al a1 (en radianes, desde arriba).
const porcionTorta = (cx, cy, radio, a0, a1) => {
  if (a1 - a0 >= Math.PI * 2 - 1e-9) {
    return `M${cx},${cy - radio}A${radio},${radio} 0 1 1 ${cx - 0.01},${cy - radio}Z`;
  }
  const punto = (ang) => [cx + radio * Math.sin(ang), cy - radio * Math.cos(ang)];
  const [x0, y0] = punto(a0);
  const [x1, y1] = punto(a1);
  return `M${cx},${cy}L${x0},${y0}A${radio},${radio} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1},${y1}Z`;
};

/**
 * Un campo de Contable (10/12/2026): la torta del resultado por tarea de la
 * página Costos (Ctv − personal − gasoil), con el promedio mensual de los
 * meses del año con Excel. Como en Costos, solo entran las tareas con
 * resultado a favor; las que dieron en contra van abajo, aparte. Sin plata
 * a la vista (10/12/2026): solo porcentajes.
 */
function TortaContable({ titulo, tareas, meses, anio, cargando, avance, mes, periodo }) {
  const [encima, setEncima] = useState(null);
  const lista = tareas || [];
  const aFavor = lista.filter((t) => t.resultado > 0.005).sort((a, b) => b.resultado - a.resultado);
  const enContra = lista.filter((t) => t.resultado < -0.005).sort((a, b) => a.resultado - b.resultado);
  const totalAFavor = aFavor.reduce((a, t) => a + t.resultado, 0);
  const grandes = aFavor.filter((t) => (t.resultado / totalAFavor) * 100 >= MINIMO_PORCION);
  const chicas = aFavor.filter((t) => (t.resultado / totalAFavor) * 100 < MINIMO_PORCION);
  const porciones = [
    ...grandes.map((t, i) => ({ clave: t.clave, nombre: t.tarea, valor: t.resultado, color: COLORES_TORTA[i % COLORES_TORTA.length] })),
    ...(chicas.length
      ? [{ clave: "otras", nombre: `Otras (${chicas.length})`, detalle: chicas.map((t) => t.tarea).join(", "), valor: chicas.reduce((a, t) => a + t.resultado, 0), color: "#94a3b8" }]
      : []),
  ];
  // La torta grande en el centro y el nombre de cada porción afuera, con
  // una rayita hasta su porción (10/12/2026). Medidas en unidades del viewBox.
  // Ancho de sobra a los costados para los nombres (no se tienen que salir).
  const ANCHO = 600;
  const ALTO = 360;
  const radio = 85;
  const cx = ANCHO / 2;
  const cy = ALTO / 2;
  let angulo = 0;
  const arcos = porciones.map((x) => {
    const a0 = angulo;
    angulo += (x.valor / totalAFavor) * Math.PI * 2;
    return { ...x, a0, a1: angulo, pct: (x.valor / totalAFavor) * 100 };
  });
  // El alto de un renglón de los nombres de las porciones.
  const RENGLON = 13;
  // Cada nombre va sobre la recta que sale del centro de la torta por el
  // medio de su porción (10/12/2026), a dos distancias que se alternan
  // (cerca, lejos...). Si pisa a otro, se aleja por la misma recta: siempre
  // queda alineado con el centro.
  const CERCA = radio + 16;
  const LEJOS = radio + 44;
  const ANCHO_LETRA = 6.2;
  const cajaDe = (r) => {
    const ancho = Math.max(...r.lineas.map((l) => l.length)) * ANCHO_LETRA;
    const alto = r.lineas.length * RENGLON;
    const x0 = r.ancla === "start" ? r.xTexto : r.ancla === "end" ? r.xTexto - ancho : r.xTexto - ancho / 2;
    const y0 = r.y - 10;
    return { x0, x1: x0 + ancho, y0, y1: y0 + alto };
  };
  const seTocan = (a, b) => a.x0 < b.x1 + 3 && b.x0 < a.x1 + 3 && a.y0 < b.y1 + 2 && b.y0 < a.y1 + 2;
  const rotulos = [];
  arcos.forEach((x, i) => {
    const medio = (x.a0 + x.a1) / 2;
    const sen = Math.sin(medio);
    const cos = Math.cos(medio);
    const r = {
      ...x,
      ancla: Math.abs(sen) < 0.25 ? "middle" : sen > 0 ? "start" : "end",
      bx: cx + (radio + 3) * sen,
      by: cy - (radio + 3) * cos,
      lineas: partirNombre(`${x.nombre}${pctChico(x.pct)}`),
    };
    // Arriba de la torta el texto sube; abajo, baja (que no tape la torta).
    const ubicar = (d) => {
      r.distancia = d;
      r.xTexto = cx + d * sen;
      r.y = cy - d * cos + (cos < -0.25 ? 10 : cos > 0.25 ? -(r.lineas.length - 1) * RENGLON : 4);
    };
    ubicar(i % 2 === 0 ? CERCA : LEJOS);
    for (let intento = 0; intento < 8 && rotulos.some((o) => seTocan(cajaDe(r), cajaDe(o))); intento++) {
      ubicar(r.distancia + 14);
    }
    rotulos.push(r);
  });
  const aviso = (texto) => (
    <div className="flex-grow-1 d-flex align-items-center justify-content-center text-center" style={{ fontSize: "0.72rem", color: "rgba(255,255,255,0.6)" }}>
      {texto}
    </div>
  );
  const renglon = { fontSize: "0.66rem", color: "rgba(255,255,255,0.85)" };

  return (
    <div
      className="d-flex flex-column rounded-3 p-2"
      style={{ flex: "1 1 0", minWidth: 0, backgroundColor: "rgba(0, 0, 0, 0.15)", border: BORDE_TARJETA }}
    >
      <div className="d-flex align-items-baseline gap-2 mb-1 pb-1 text-white" style={{ borderBottom: "2px solid #22d3ee" }}>
        <span style={{ fontSize: "1rem", fontWeight: 600 }}>{titulo}</span>
        <span className="ms-auto text-truncate" style={{ fontSize: "0.64rem", color: "rgba(255,255,255,0.7)" }}>
          {/* Con un mes elegido (16/12/2026), el corte de la certificación de
              este campo, como en Producción; si no, el promedio. */}
          {cargando
            ? ""
            : mes
              ? periodo
                ? `${diaMes(periodo.desde)} al ${diaMes(periodo.hasta)}`
                : `${MESES_PRODUCCION[mes - 1]} ${anio}`
              : `promedio de ${meses} ${meses === 1 ? "mes" : "meses"}`}
        </span>
      </div>
      {cargando ? (
        aviso(avance?.total ? `Calculando los meses… ${avance.hechos}/${avance.total}` : "Cargando…")
      ) : !meses ? (
        aviso(`Sin Excel de Citrusvil cargado en ${mes ? `${MESES_PRODUCCION[mes - 1].toLowerCase()} de ` : ""}${anio}`)
      ) : !aFavor.length ? (
        aviso("Ninguna tarea tuvo resultado a favor")
      ) : (
        <div className="d-flex flex-column flex-grow-1" style={{ minHeight: 0 }}>
          <svg
            viewBox={`0 0 ${ANCHO} ${ALTO}`}
            preserveAspectRatio="xMidYMid meet"
            style={{ width: "100%", flex: "1 1 auto", minHeight: 0 }}
            onMouseLeave={() => setEncima(null)}
          >
            {arcos.map((x) => (
              <path
                key={x.clave}
                d={porcionTorta(cx, cy, encima === x.clave ? radio + 6 : radio, x.a0, x.a1)}
                fill={x.color}
                stroke="rgba(15, 23, 42, 0.6)"
                strokeWidth={1.5}
                onMouseEnter={() => setEncima(x.clave)}
              >
                <title>{`${x.nombre}: ${pct(x.pct)}${x.detalle ? ` — ${x.detalle}` : ""}`}</title>
              </path>
            ))}
            {arcos.map((x) => {
              // El porcentaje adentro de la porción, si entra.
              if (x.pct < 7) return null;
              const medio = (x.a0 + x.a1) / 2;
              return (
                <text
                  key={`p-${x.clave}`}
                  x={cx + radio * 0.62 * Math.sin(medio)}
                  y={cy - radio * 0.62 * Math.cos(medio) + 5}
                  textAnchor="middle"
                  fontSize="14"
                  fill="#fff"
                  pointerEvents="none"
                >
                  {Math.round(x.pct)}%
                </text>
              );
            })}
            {rotulos.map((r) => {
              const xTexto = r.xTexto;
              return (
                <g key={`r-${r.clave}`} onMouseEnter={() => setEncima(r.clave)} style={{ cursor: "default" }}>
                  <title>{`${r.nombre}: ${pct(r.pct)}${r.detalle ? ` — ${r.detalle}` : ""}`}</title>
                  <polyline
                    points={`${r.bx},${r.by} ${cx + (r.distancia - 4) * Math.sin((r.a0 + r.a1) / 2)},${cy - (r.distancia - 4) * Math.cos((r.a0 + r.a1) / 2)}`}
                    fill="none"
                    stroke={r.color}
                    strokeWidth={1.2}
                  />
                  <text
                    x={xTexto}
                    y={r.y}
                    textAnchor={r.ancla}
                    fontSize="11.5"
                    fill={encima === r.clave ? "#fff" : "rgba(255,255,255,0.88)"}
                  >
                    {r.lineas.map((l, i) => (
                      <tspan key={i} x={xTexto} dy={i === 0 ? 0 : RENGLON}>
                        {l}
                      </tspan>
                    ))}
                  </text>
                </g>
              );
            })}
          </svg>
          <div className="d-flex flex-column flex-shrink-0">
            {enContra.length > 0 && (
              <div
                className="d-flex align-items-center gap-1 px-1 pt-1 mt-1"
                style={{ ...renglon, color: "#fca5a5", borderTop: "1px solid rgba(255,255,255,0.2)" }}
                title={enContra.map((t) => t.tarea).join(", ")}
              >
                <span className="text-truncate flex-grow-1">
                  En contra, no entran: {enContra.length} {enContra.length === 1 ? "tarea" : "tareas"}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Parte({ parte, datos, mensual, lugar, activa, onAgrandar, onAchicar, mes, onMes }) {
  // El detalle abierto de un número de Compras: "hechos", "cerrados", etc.
  const [verDetalle, setVerDetalle] = useState(null);
  // Producción: las actividades (con su unidad) que tienen los dos campos.
  const compartidas = parte.produccion
    ? new Set((datos?.berdina || []).map(claveFila).filter((k) => (datos?.sanPablo || []).some((f) => claveFila(f) === k)))
    : null;
  // Compras: las tres tarjetas con los números del back. Cada pedido está en
  // una sola: hechos = cerrados + pendientes de análisis + pendientes de OP.
  const diasEtapa = (e) => datos?.etapas?.find((x) => x.etapa === e)?.dias ?? null;
  const pctAbiertos = (n) => (datos?.pedidos ? `${Math.round((n / datos.pedidos) * 100)}% de los hechos` : "");
  const tarjetasCompras = parte.compras
    ? [
        {
          rotulo: "Pedidos hechos",
          filas: [
            [datos?.pedidos, "Pedidos hechos", "hechos"],
            [datos?.cerrados, "Pedidos cerrados", "cerrados"],
          ],
          dias: datos?.circuito?.dias ?? null,
          color: "#f59e0b",
          aclaracionDias: "desde que se pide hasta que se retira",
        },
        {
          rotulo: "Pendientes de análisis",
          valor: datos?.analisis,
          ver: "analisis",
          segundo: datos ? pctAbiertos(datos.analisis) : "",
          dias: diasEtapa("analisis"),
          color: "#fb7185",
          aclaracionDias: "lo que pasa un ítem en análisis",
        },
        {
          rotulo: "Pendientes de OP",
          valor: datos?.op,
          ver: "op",
          segundo: datos ? pctAbiertos(datos.op) : "",
          dias: diasEtapa("op"),
          color: "#38bdf8",
          aclaracionDias: "lo que pasa un ítem esperando la orden de pago",
        },
      ]
    : null;
  const maximoDias = Math.max(0, ...(tarjetasCompras || []).map((t) => t.dias || 0));
  return (
    <section
      className={`parte-dashboard d-flex flex-column rounded-4 overflow-hidden${activa ? " activa" : ""}`}
      style={{
        minHeight: 0,
        // Hacia dónde se corre con el mouse encima para quedar en el centro
        // de la pantalla: un cuarto de pantalla hacia el medio desde su lugar.
        "--mover-x": `calc(${lugar.izquierda ? "" : "-"}25vw ${lugar.izquierda ? "-" : "+"} 5px)`,
        "--mover-y": `calc(${lugar.arriba ? "" : "-"}25vh ${lugar.arriba ? "-" : "+"} 5px)`,
        background: parte.fondo || degradeDe(parte),
        border: "1px solid rgba(255, 255, 255, 0.12)",
        boxShadow: "0 8px 20px -6px rgba(0, 0, 0, 0.35)",
      }}
    >
      {/* Encabezado: ícono, nombre y la marca de ejemplo. */}
      {/* Con un fondo propio (blanco), el encabezado lleva el degradé de la
          sección: así el título blanco se sigue leyendo. */}
      {/* Agrandar y achicar, solo con un clic en el encabezado (10/12/2026):
          lo de abajo lleva a otros lados (números, barras, renglones). */}
      <div
        className="encabezado-parte d-flex align-items-center gap-2 px-3 py-2 flex-shrink-0"
        onClick={() => (activa ? onAchicar() : onAgrandar())}
        title={activa ? "Achicar" : "Agrandar"}
        style={{
          background: parte.fondo ? conVelo("rgba(0, 0, 0, 0.18)", degradeDe(parte)) : "rgba(0, 0, 0, 0.18)",
          // Sin el recorte de la sección (Contable), las puntas van redondeadas acá.
          borderTopLeftRadius: "inherit",
          borderTopRightRadius: "inherit",
        }}
      >
        <i className={parte.icono} style={{ color: parte.acento, fontSize: "1.1rem" }}></i>
        <span className="text-white text-truncate" style={{ fontSize: "1rem", fontWeight: 600 }}>
          {/* Contable dice qué muestra (10/12/2026). */}
          {parte.contable ? "Beneficio de cada tarea (facturación − personal − gasoil)" : parte.titulo}
        </span>
        {/* Producción y Contable: el período, el año o un mes de
            certificación (16/12/2026). El clic no agranda ni achica la parte. */}
        {(parte.produccion || parte.contable) && (
          <select
            value={mes ?? ""}
            onChange={(e) => onMes(e.target.value ? Number(e.target.value) : null)}
            onClick={(e) => e.stopPropagation()}
            title="Período: el año o un mes de certificación"
            className="ms-auto rounded-pill px-2"
            style={{
              fontSize: "0.7rem",
              color: "#fff",
              backgroundColor: "rgba(0, 0, 0, 0.25)",
              border: "1px solid rgba(255,255,255,0.35)",
              height: "22px",
              cursor: "pointer",
            }}
          >
            <option value="" style={{ color: "#1e293b" }}>
              Todo {datos?.anio ?? ""}
            </option>
            {MESES_PRODUCCION.map((m, i) => (
              <option key={m} value={i + 1} style={{ color: "#1e293b" }}>
                {m}
              </option>
            ))}
          </select>
        )}
        {/* Contable va sin cartel (10/12/2026): el título ya dice qué es. Con
            un mes en Producción tampoco: cada campo muestra su corte. */}
        {!parte.contable && !(parte.produccion && mes) && (
        <span
          className={`${parte.produccion ? "" : "ms-auto "}px-2 rounded-pill`}
          style={{ fontSize: "0.66rem", color: "rgba(255,255,255,0.75)", border: "1px solid rgba(255,255,255,0.25)" }}
        >
          {parte.produccion
            ? // La fecha de medición, como las otras (10/12/2026): hoy, o el
              // 31/12 si se mira un año que ya terminó.
              `al ${
                datos?.anio && datos.anio < new Date().getFullYear()
                  ? `31/12/${datos.anio}`
                  : new Date().toLocaleDateString("es-AR")
              }`
            : parte.flotas || parte.compras
              ? `al ${new Date().toLocaleDateString("es-AR")}`
              : "ejemplo"}
        </span>
        )}
      </div>

      <div className="d-flex flex-column flex-grow-1 gap-2 p-3" style={{ minHeight: 0 }}>
        {/* Producción: Berdina y San Pablo, una al lado de la otra. */}
        {parte.produccion && (
          <div className="d-flex gap-2 flex-grow-1" style={{ minHeight: 0 }}>
            <GraficoTareas titulo="Berdina" familias={datos?.berdina} anio={datos?.anio} cargando={!datos} compartidas={compartidas} mes={mes} periodo={datos?.periodos?.berdina} />
            <GraficoTareas titulo="San Pablo" familias={datos?.sanPablo} anio={datos?.anio} cargando={!datos} compartidas={compartidas} mes={mes} periodo={datos?.periodos?.sanPablo} />
          </div>
        )}

        {/* Contable: Berdina y San Pablo, una al lado de la otra. */}
        {parte.contable && (
          <div className="d-flex gap-2 flex-grow-1" style={{ minHeight: 0 }}>
            {[["Berdina", "berdina"], ["San Pablo", "sanPablo"]].map(([titulo, k]) => (
              <TortaContable
                key={k}
                titulo={titulo}
                tareas={datos?.[k]}
                meses={datos?.meses}
                anio={datos?.anio}
                cargando={!datos?.[k]}
                avance={datos?.avance}
                mes={mes}
                periodo={datos?.periodos?.[k]}
              />
            ))}
          </div>
        )}

        {/* Tres indicadores: en Mantenimiento, una tarjeta por flota. */}
        {!parte.produccion && !parte.contable && (
        <div className="d-flex gap-2 flex-shrink-0">
          {parte.flotas?.map(([clave, titulo, icono, rotuloActivos]) => (
            <TarjetaFlota
              base={parte.fondo ? degradeDe(parte) : null}
              key={clave}
              titulo={titulo}
              icono={icono}
              rotuloActivos={rotuloActivos}
              acento={parte.acento}
              destinos={parte.destinos?.[clave]}
              datos={datos ? datos[clave] : null}
            />
          ))}
          {tarjetasCompras?.map((t) => (
            <TarjetaCompras key={t.rotulo} t={t} maximoDias={maximoDias} cargando={!datos} onVer={setVerDetalle} />
          ))}
          {parte.indicadores?.map(([rotulo, valor]) => (
            <div
              key={rotulo}
              className="flex-fill rounded-3 px-2 py-2 text-center"
              style={{ backgroundColor: "rgba(255, 255, 255, 0.1)", border: "1px solid rgba(255, 255, 255, 0.14)", minWidth: 0 }}
            >
              <div className="text-white" style={{ fontSize: "1.5rem", lineHeight: 1.1 }}>
                {valor}
              </div>
              <div className="text-truncate" style={{ fontSize: "0.7rem", color: "rgba(255,255,255,0.7)" }}>
                {rotulo}
              </div>
            </div>
          ))}
        </div>
        )}

        {parte.compras && <DetallePedidos ver={verDetalle} lista={datos?.lista} onHide={() => setVerDetalle(null)} />}

        {/* En Mantenimiento, debajo de cada tarjeta su gráfico por mes. */}
        {parte.flotas && (
          <div className="d-flex gap-2 flex-grow-1" style={{ minHeight: 0 }}>
            {parte.flotas.map(([clave, titulo]) => (
              <GraficoMensual
                base={parte.fondo ? degradeDe(parte) : null}
                key={clave}
                titulo={titulo}
                meses={mensual ? mensual[clave] : null}
                sinParadas={clave === "colectivos"}
              />
            ))}
          </div>
        )}

        {/* Un gráfico y una lista de ejemplo, lado a lado. */}
        {!parte.flotas && !parte.produccion && !parte.contable && (
        <div className="d-flex gap-2 flex-grow-1" style={{ minHeight: 0 }}>
          {parte.compras ? (
            <GraficoCompras meses={datos?.meses} cargando={!datos} />
          ) : (
          <div
            className="d-flex flex-column rounded-3 p-2"
            style={{ flex: "3 1 0", minWidth: 0, backgroundColor: "rgba(0, 0, 0, 0.15)" }}
          >
            <span style={{ fontSize: "0.72rem", color: "rgba(255,255,255,0.75)" }}>{parte.grafico}</span>
            <div className="d-flex align-items-end gap-1 flex-grow-1 pt-2" style={{ minHeight: 0 }}>
              {BARRAS_EJEMPLO.map((alto, i) => (
                <div
                  key={i}
                  className="flex-fill rounded-top"
                  style={{ height: `${alto}%`, backgroundColor: parte.acento, opacity: 0.35 + (alto / 100) * 0.5 }}
                />
              ))}
            </div>
          </div>
          )}
          {parte.compras ? (
            <CompradoCompras comprado={datos?.comprado} cargando={!datos} />
          ) : (
          <div
            className="d-flex flex-column rounded-3 p-2"
            style={{ flex: "2 1 0", minWidth: 0, backgroundColor: "rgba(0, 0, 0, 0.15)" }}
          >
            <span style={{ fontSize: "0.72rem", color: "rgba(255,255,255,0.75)" }}>{parte.lista}</span>
            <div className="d-flex flex-column gap-1 pt-2 overflow-hidden">
              {[1, 2, 3, 4, 5].map((n) => (
                <div
                  key={n}
                  className="d-flex justify-content-between align-items-center px-2 rounded-2"
                  style={{ fontSize: "0.74rem", color: "rgba(255,255,255,0.85)", backgroundColor: "rgba(255,255,255,0.06)", height: "24px" }}
                >
                  <span className="text-truncate">Renglón {n}</span>
                  <span style={{ color: parte.acento }}>—</span>
                </div>
              ))}
            </div>
          </div>
          )}
        </div>
        )}
      </div>
    </section>
  );
}

// Lo que dura la transición (el mismo 0.5s del CSS de .parte-dashboard).
const TRANSICION_MS = 500;

export default function Dashboard() {
  const navigate = useNavigate();
  // Los datos de Mantenimiento: null mientras cargan. Al volver al dashboard
  // arranca con lo último que trajo (sin esperar) y lo actualiza por detrás.
  const [mantenimiento, setMantenimiento] = useState(ultimoResumenMantenimiento);
  // Los gráficos por mes: van aparte porque tardan más (los arma el back).
  const [mensual, setMensual] = useState(ultimoMensualMantenimiento);
  const [compras, setCompras] = useState(ultimoResumenCompras);
  const [produccion, setProduccion] = useState(ultimoResumenProduccion);
  // El período de Producción (16/12/2026): null es el año; si no, el mes de
  // certificación (1 a 12) del año elegido.
  const [mesProduccion, setMesProduccion] = useState(null);
  // Lo mismo para Contable, aparte (16/12/2026).
  const [mesContable, setMesContable] = useState(null);
  // Contable tarda (calcula mes por mes): mientras, lleva { avance }.
  const [contable, setContable] = useState(ultimoResumenContable);
  // La parte agrandada en el centro (10/12/2026). Se agranda con un clic en
  // ella (antes era con el mouse encima); vuelve con un clic afuera o Escape.
  // Nunca dos agrandadas a la vez: para cambiar, primero vuelve la que está
  // y recién cuando terminó de volver se agranda la otra.
  const [activa, setActiva] = useState(null);
  const activaRef = useRef(null);
  const espera = useRef(null);
  const poner = (id) => {
    activaRef.current = id;
    setActiva(id);
  };
  const pantallaGrande = () => window.matchMedia("(min-width: 769px)").matches;
  // Devuelve si la agrandó (entonces el clic no hace nada más).
  const agrandar = (id) => {
    if (!pantallaGrande() || activaRef.current === id) return false;
    clearTimeout(espera.current);
    if (activaRef.current === null) poner(id);
    else {
      poner(null);
      espera.current = setTimeout(() => poner(id), TRANSICION_MS);
    }
    return true;
  };
  useEffect(() => {
    const conEscape = (e) => {
      if (e.key !== "Escape") return;
      clearTimeout(espera.current);
      poner(null);
    };
    window.addEventListener("keydown", conEscape);
    return () => {
      window.removeEventListener("keydown", conEscape);
      clearTimeout(espera.current);
    };
  }, []);
  // El año de los gráficos por mes (10/12/2026): el botón del medio lo
  // muestra y las flechas lo cambian. Las tarjetas son siempre las de hoy.
  const anioActual = new Date().getFullYear();
  const [anio, setAnio] = useState(anioActual);
  const cambiarAnio = (nuevo) => {
    setAnio(nuevo);
    // Mientras llega el año nuevo, los gráficos dicen "Cargando…".
    setMensual(null);
    setCompras((prev) => (prev ? { ...prev, meses: null } : prev));
    setProduccion(null);
    setContable(null);
  };
  useEffect(() => {
    let vigente = true;
    cargarResumenMantenimiento().then((d) => vigente && setMantenimiento(d));
    return () => {
      vigente = false;
    };
  }, []);
  useEffect(() => {
    let vigente = true;
    cargarResumenCompras(anio).then((d) => vigente && d && setCompras(d));
    // Un año sin datos vuelve vacío: el gráfico dice que no hay services.
    cargarMensualMantenimiento(anio).then((d) => vigente && setMensual(d || {}));
    return () => {
      vigente = false;
    };
  }, [anio]);
  // Contable va aparte: además del año, cambia con el mes (16/12/2026).
  useEffect(() => {
    let vigente = true;
    // Lo guardado del año en curso se ve al instante; se recalcula por detrás
    // solo si tiene más de 10 minutos (ver resumenContable.js).
    // Se corta al salir del dashboard o cambiar de año o de mes (11/12/2026).
    cargarResumenContable(
      anio,
      (hechos, total) => setContable((prev) => (vigente && !prev?.berdina ? { anio, avance: { hechos, total } } : prev)),
      () => !vigente,
      mesContable
    ).then((d) => vigente && setContable(d || { anio, mes: mesContable, meses: 0, berdina: [], sanPablo: [] }));
    return () => {
      vigente = false;
    };
  }, [anio, mesContable]);
  // Producción va aparte: además del año, cambia con el mes.
  useEffect(() => {
    let vigente = true;
    cargarResumenProduccion(anio, mesProduccion).then(
      (d) => vigente && setProduccion(d || { anio, mes: mesProduccion, berdina: [], sanPablo: [] })
    );
    return () => {
      vigente = false;
    };
  }, [anio, mesProduccion]);

  return (
    <div
      className="dashboard-pantalla"
      // Un clic fuera de la parte agrandada la vuelve a su lugar (10/12/2026).
      // No cuentan los clics en una parte (los maneja ella), en un modal (que
      // React hace subir hasta acá aunque esté afuera) ni en las flechas.
      onClick={(e) => {
        if (!activaRef.current) return;
        if (e.target.closest?.(".parte-dashboard, .modal, .dashboard-anio")) return;
        clearTimeout(espera.current);
        poner(null);
      }}
      style={{
        position: "relative",
        height: "100vh",
        padding: "10px",
        // Gris azulado muy suave desde el 10/12/2026 (antes blanco, y antes
        // un degradé azul oscuro).
        background: "#eef2f7",
      }}
    >
      <div className="dashboard-grilla">
        {PARTES.map((p, i) => (
          <Parte
            key={p.id}
            activa={activa === p.id}
            onAgrandar={() => agrandar(p.id)}
            onAchicar={() => {
              clearTimeout(espera.current);
              poner(null);
            }}
            // Grilla de 2 × 2: 0 y 1 arriba, 0 y 2 a la izquierda.
            lugar={{ arriba: i < 2, izquierda: i % 2 === 0 }}
            parte={p}
            datos={
              p.id === "mantenimiento" ? mantenimiento : p.id === "compras" ? compras : p.id === "produccion" ? produccion : p.id === "contable" ? contable : null
            }
            mensual={p.id === "mantenimiento" ? mensual : null}
            mes={p.id === "produccion" ? mesProduccion : p.id === "contable" ? mesContable : undefined}
            onMes={(m) => {
              // Mientras llega el período nuevo, los gráficos dicen "Cargando…".
              if (p.id === "contable") {
                setContable(null);
                setMesContable(m);
              } else {
                setProduccion(null);
                setMesProduccion(m);
              }
            }}
          />
        ))}
      </div>

      {/* El único botón: Inicio, en el centro, donde se juntan las cuatro. */}
      <button
        type="button"
        onClick={() => navigate("/")}
        className={`dashboard-inicio${activa ? " arriba" : ""} btn d-flex flex-column align-items-center justify-content-center text-white`}
        title="Volver a la página principal"
      >
        {/* En lugar de la casita, el año de los gráficos (10/12/2026). */}
        <span style={{ fontSize: "1.05rem", fontWeight: 700, lineHeight: 1.1 }}>{anio}</span>
        <span style={{ fontSize: "0.7rem" }}>Inicio</span>
      </button>

      {/* Las flechas del año: a la izquierda, el anterior; a la derecha, el
          siguiente, solo si no es el año en curso. */}
      <button
        type="button"
        onClick={() => cambiarAnio(anio - 1)}
        className={`dashboard-anio dashboard-anio-ant${activa ? " arriba" : ""} btn d-flex align-items-center justify-content-center text-white`}
        title={`Ver ${anio - 1}`}
      >
        <i className="bi bi-chevron-left"></i>
      </button>
      {anio < anioActual && (
        <button
          type="button"
          onClick={() => cambiarAnio(anio + 1)}
          className={`dashboard-anio dashboard-anio-sig${activa ? " arriba" : ""} btn d-flex align-items-center justify-content-center text-white`}
          title={`Ver ${anio + 1}`}
        >
          <i className="bi bi-chevron-right"></i>
        </button>
      )}

      <style>{`
        .dashboard-grilla {
          display: grid;
          grid-template-columns: 1fr 1fr;
          grid-template-rows: 1fr 1fr;
          gap: 10px;
          height: 100%;
        }
        /* Los valores que llevan a su tabla: sin aspecto de botón ni subrayado;
           al pasar el mouse se agrandan. */
        .dashboard-valor {
          background: none;
          border: none;
          padding: 0;
          cursor: pointer;
        }
        .dashboard-pantalla .dashboard-valor:hover { transform: scale(1.12); box-shadow: none; }
        /* Cada parte (10/12/2026, primero Contable y después todas): con el
           mouse encima se agranda 1,8 veces y va al centro de la pantalla,
           por encima de todo. Se corre un cuarto de pantalla hacia el medio
           (--mover-x / --mover-y, según su cuadrante). Solo con mouse y en
           pantalla grande. */
        /* Desde el 10/12/2026 no es :hover sino la clase .activa: la parte
           se agranda con un clic en su encabezado y vuelve con otro clic en
           él, un clic afuera o Escape. La que se
           achica sigue arriba hasta terminar, así no se cruzan de golpe. */
        .parte-dashboard {
          position: relative;
          z-index: 1;
          transition: transform 0.5s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.5s ease, z-index 0s linear 0.5s;
        }
        @media (min-width: 769px) {
          /* La lupa, solo en el encabezado: "+" para agrandar, "−" para achicar. */
          .parte-dashboard:not(.activa) .encabezado-parte { cursor: zoom-in; }
          .parte-dashboard.activa .encabezado-parte { cursor: zoom-out; }
          .dashboard-pantalla .parte-dashboard.activa {
            transition: transform 0.5s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.5s ease, z-index 0s;
            transform: translate(var(--mover-x), var(--mover-y)) scale(1.8);
            z-index: 30;
            box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
          }
        }
        /* Los renglones de Compras en $: se aclaran al pasar el mouse. */
        .dashboard-pantalla .dashboard-renglon:hover:not(:disabled) { filter: brightness(1.35); box-shadow: none; transform: none; }
        /* Con una parte agrandada, Inicio y las flechas suben al borde de
           arriba de esa parte, al centro (10/12/2026): no le tapan los datos.
           La parte agrandada mide 1,8 × (50vh − 15px) y está centrada, así
           que su borde de arriba queda en 5vh + 13px. */
        .dashboard-pantalla .dashboard-inicio.arriba,
        .dashboard-pantalla .dashboard-anio.arriba { top: calc(5vh + 13px); }
        .dashboard-inicio {
          position: absolute;
          left: 50%;
          top: 50%;
          transform: translate(-50%, -50%);
          width: 72px;
          height: 72px;
          border-radius: 50%;
          background: #0f172a;
          border: 3px solid rgba(255, 255, 255, 0.85);
          box-shadow: 0 6px 18px rgba(0, 0, 0, 0.5);
          transition: top 0.5s cubic-bezier(0.4, 0, 0.2, 1);
          /* Por encima de la parte agrandada (30): siempre se puede tocar. */
          z-index: 40;
        }
        /* El hover general de los botones (index.css) pisa el transform y
           el botón se corría: acá se agranda sin moverse del centro. */
        .dashboard-pantalla .dashboard-inicio:hover {
          background: #1e293b;
          color: #fff;
          transform: translate(-50%, -50%) scale(1.12);
        }
        /* Las flechas del año, chicas, a los costados del botón del medio. */
        .dashboard-anio {
          position: absolute;
          top: 50%;
          width: 30px;
          height: 30px;
          padding: 0;
          border-radius: 50%;
          background: #0f172a;
          border: 2px solid rgba(255, 255, 255, 0.85);
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5);
          /* Por encima de la parte agrandada (30): siempre se puede tocar. */
          z-index: 40;
          transform: translateY(-50%);
          transition: top 0.5s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .dashboard-anio-ant { left: calc(50% - 36px - 38px); }
        .dashboard-anio-sig { left: calc(50% + 36px + 8px); }
        .dashboard-pantalla .dashboard-anio:hover {
          background: #1e293b;
          color: #fff;
          transform: translateY(-50%) scale(1.12);
        }
        /* En el celular, una parte debajo de la otra y el Inicio flotando abajo. */
        @media (max-width: 768px) {
          .dashboard-pantalla { height: auto !important; min-height: 100vh; }
          .dashboard-grilla { grid-template-columns: 1fr; grid-template-rows: none; grid-auto-rows: minmax(320px, auto); }
          .dashboard-inicio { position: fixed; top: auto; bottom: 16px; transform: translateX(-50%); }
          .dashboard-pantalla .dashboard-inicio:hover { transform: translateX(-50%) scale(1.12); }
          .dashboard-anio { position: fixed; top: auto; bottom: 37px; transform: none; }
          .dashboard-pantalla .dashboard-anio:hover { transform: scale(1.12); }
        }
      `}</style>
    </div>
  );
}
