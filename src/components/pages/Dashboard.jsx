import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import TractorIcon from "../shared/TractorIcon";
import {
  cargarResumenMantenimiento,
  ultimoResumenMantenimiento,
  cargarMensualMantenimiento,
  ultimoMensualMantenimiento,
} from "./dashboard/resumenMantenimiento";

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
const PARTES = [
  {
    id: "compras",
    titulo: "Compras",
    icono: "bi bi-cart-fill",
    oscuro: "#7a1828",
    claro: "#9d2235",
    acento: "#f59e0b",
    indicadores: [
      ["Pedidos abiertos", "—"],
      ["Para autorizar", "—"],
      ["Órdenes de pago", "—"],
    ],
    grafico: "Pedidos por semana",
    lista: "Últimos pedidos",
  },
  {
    id: "mantenimiento",
    titulo: "Mantenimiento",
    icono: "bi bi-tools",
    oscuro: "#1e293b",
    claro: "#334155",
    // El fondo del cuadrante, gris (30/11/2026). Las seis tarjetas de adentro
    // se siguen viendo como antes: llevan pintado el fondo de la sección.
    // Blanco desde el 30/11/2026; el encabezado lleva el degradé de la sección.
    fondo: "#ffffff",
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
    id: "produccion",
    titulo: "Producción",
    icono: "bi bi-graph-up-arrow",
    oscuro: "#1b4332",
    claro: "#2d6a4f",
    acento: "#10b981",
    indicadores: [
      ["Partes del mes", "—"],
      ["Horas", "—"],
      ["Colch. Hs.", "—"],
    ],
    grafico: "Horas por día",
    lista: "Últimos partes",
  },
  {
    id: "contable",
    titulo: "Contable",
    icono: "bi bi-calculator-fill",
    oscuro: "#164e63",
    claro: "#0e7490",
    acento: "#22d3ee",
    indicadores: [
      ["Pagos del mes", "—"],
      ["Caja semanal", "—"],
      ["Pendientes", "—"],
    ],
    grafico: "Pagos por mes",
    lista: "Últimos movimientos",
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
      // El mismo fondo que los gráficos de abajo (30/11/2026).
      style={{ background: conVelo("rgba(0, 0, 0, 0.15)", base), minWidth: 0 }}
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
      style={{ flex: "1 1 0", minWidth: 0, background: conVelo("rgba(0, 0, 0, 0.15)", base) }}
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

function Parte({ parte, datos, mensual }) {
  return (
    <section
      className="d-flex flex-column rounded-4 overflow-hidden"
      style={{
        minHeight: 0,
        background: parte.fondo || degradeDe(parte),
        border: "1px solid rgba(255, 255, 255, 0.12)",
        boxShadow: "0 8px 20px -6px rgba(0, 0, 0, 0.35)",
      }}
    >
      {/* Encabezado: ícono, nombre y la marca de ejemplo. */}
      {/* Con un fondo propio (blanco), el encabezado lleva el degradé de la
          sección: así el título blanco se sigue leyendo. */}
      <div
        className="d-flex align-items-center gap-2 px-3 py-2 flex-shrink-0"
        style={{ background: parte.fondo ? conVelo("rgba(0, 0, 0, 0.18)", degradeDe(parte)) : "rgba(0, 0, 0, 0.18)" }}
      >
        <i className={parte.icono} style={{ color: parte.acento, fontSize: "1.1rem" }}></i>
        <span className="text-white" style={{ fontSize: "1rem", fontWeight: 600 }}>
          {parte.titulo}
        </span>
        <span
          className="ms-auto px-2 rounded-pill"
          style={{ fontSize: "0.66rem", color: "rgba(255,255,255,0.75)", border: "1px solid rgba(255,255,255,0.25)" }}
        >
          {parte.flotas ? `al ${new Date().toLocaleDateString("es-AR")}` : "ejemplo"}
        </span>
      </div>

      <div className="d-flex flex-column flex-grow-1 gap-2 p-3" style={{ minHeight: 0 }}>
        {/* Tres indicadores: en Mantenimiento, una tarjeta por flota. */}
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
        {!parte.flotas && (
        <div className="d-flex gap-2 flex-grow-1" style={{ minHeight: 0 }}>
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
        </div>
        )}
      </div>
    </section>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  // Los datos de Mantenimiento: null mientras cargan. Al volver al dashboard
  // arranca con lo último que trajo (sin esperar) y lo actualiza por detrás.
  const [mantenimiento, setMantenimiento] = useState(ultimoResumenMantenimiento);
  // Los gráficos por mes: van aparte porque tardan más (los arma el back).
  const [mensual, setMensual] = useState(ultimoMensualMantenimiento);
  useEffect(() => {
    let vigente = true;
    cargarResumenMantenimiento().then((d) => vigente && setMantenimiento(d));
    cargarMensualMantenimiento().then((d) => vigente && d && setMensual(d));
    return () => {
      vigente = false;
    };
  }, []);

  return (
    <div
      className="dashboard-pantalla"
      style={{
        position: "relative",
        height: "100vh",
        padding: "10px",
        background: "linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #334155 100%)",
      }}
    >
      <div className="dashboard-grilla">
        {PARTES.map((p) => (
          <Parte
            key={p.id}
            parte={p}
            datos={p.id === "mantenimiento" ? mantenimiento : null}
            mensual={p.id === "mantenimiento" ? mensual : null}
          />
        ))}
      </div>

      {/* El único botón: Inicio, en el centro, donde se juntan las cuatro. */}
      <button
        type="button"
        onClick={() => navigate("/")}
        className="dashboard-inicio btn d-flex flex-column align-items-center justify-content-center text-white"
        title="Volver a la página principal"
      >
        <i className="bi bi-house-door-fill" style={{ fontSize: "1.3rem" }}></i>
        <span style={{ fontSize: "0.7rem" }}>Inicio</span>
      </button>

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
          z-index: 5;
        }
        /* El hover general de los botones (index.css) pisa el transform y
           el botón se corría: acá se agranda sin moverse del centro. */
        .dashboard-pantalla .dashboard-inicio:hover {
          background: #1e293b;
          color: #fff;
          transform: translate(-50%, -50%) scale(1.12);
        }
        /* En el celular, una parte debajo de la otra y el Inicio flotando abajo. */
        @media (max-width: 768px) {
          .dashboard-pantalla { height: auto !important; min-height: 100vh; }
          .dashboard-grilla { grid-template-columns: 1fr; grid-template-rows: none; grid-auto-rows: minmax(320px, auto); }
          .dashboard-inicio { position: fixed; top: auto; bottom: 16px; transform: translateX(-50%); }
          .dashboard-pantalla .dashboard-inicio:hover { transform: translateX(-50%) scale(1.12); }
        }
      `}</style>
    </div>
  );
}
