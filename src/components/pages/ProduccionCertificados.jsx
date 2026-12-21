import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Container } from "react-bootstrap";
import { usePermisos } from "../../context/permisos";

// El primer año con certificados. No se puede retroceder más allá.
const ANIO_INICIAL = 2026;

const MESES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

// "2026-07-26T00:00:00.000Z" -> "26/07"
const ddmm = (iso) => {
  const [, m, d] = (iso || "").slice(0, 10).split("-");
  return d ? `${d}/${m}` : "";
};

/**
 * La grilla de meses de un establecimiento, con Variables arriba.
 *
 * Es la misma pantalla para los dos campos: cambia el establecimiento con el
 * que se piden los períodos y la base de las rutas a las que lleva. Sin `base`
 * queda Berdina (clave `caspinchango`), que es como estaba antes de separar
 * los campos.
 */
function ProduccionCertificados({
  establecimiento = "caspinchango",
  base = "/produccion/certificados",
  // Una tarjeta chica más en el encabezado, para lo que no es de un mes: hoy
  // Equivalencias de tareas en Contable (05/11/2026). { titulo, icono,
  // destino, permiso? }. Producción no la usa.
  extra = null,
}) {
  const { puede } = usePermisos();
  const verExtra = extra && (!extra.permiso || puede(extra.permiso));
  const navigate = useNavigate();
  const hoy = new Date();
  // Abre en el año de la certificación que corre hoy (21/12/2026): antes
  // arrancaba siempre en 2026. Si hoy ya pasó el cierre de diciembre, la que
  // corre es enero del año siguiente y se salta a ese año (una sola vez).
  const [anio, setAnio] = useState(() => Math.max(ANIO_INICIAL, new Date().getFullYear()));
  const anioAjustado = useRef(false);
  const [hovered, setHovered] = useState(null);
  const [periodos, setPeriodos] = useState([]);

  // El mes en curso no es el del calendario sino el período que contiene a
  // hoy: pasado el cierre (por defecto el 25) ya corre el mes siguiente, y
  // del cierre de diciembre en adelante el que corre es enero del año que viene.
  const hoyIso = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;
  const mesEnCurso =
    periodos.find(
      (p) =>
        p.desde &&
        p.hasta &&
        p.desde.slice(0, 10) <= hoyIso &&
        hoyIso <= p.hasta.slice(0, 10),
    )?.mes ?? null;

  // Los 12 períodos del año en una sola consulta. Los meses que nadie tocó
  // vienen con el corte sugerido, que es el que van a tener al abrirlos.
  useEffect(() => {
    let vigente = true;
    (async () => {
      try {
        const res = await fetch(`/api/periodos/${anio}?establecimiento=${establecimiento}`);
        const data = res.ok ? await res.json() : [];
        if (!vigente) return;
        const lista = Array.isArray(data) ? data : [];
        if (!anioAjustado.current) {
          anioAjustado.current = true;
          const dic = lista.find((p) => p.mes === 12);
          if (dic?.hasta && hoyIso > dic.hasta.slice(0, 10)) {
            setAnio((a) => a + 1);
            return;
          }
        }
        setPeriodos(lista);
      } catch {
        if (vigente) setPeriodos([]);
      }
    })();
    return () => {
      vigente = false;
    };
  }, [anio, establecimiento, hoyIso]);

  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        backgroundColor: "#f8f9fa",
        height: "100%",
        overflow: "hidden",
      }}
    >
      <Container
        fluid
        className="px-4 pt-2 pb-0 d-flex flex-column flex-grow-1"
        style={{ maxWidth: "880px", width: "100%", margin: "0 auto" }}
      >
        {/* Encabezado + selector de año */}
        <div className="d-flex align-items-center justify-content-between gap-3 mb-2 flex-wrap">
          <div className="d-flex align-items-center gap-2">
            <div
              className="rounded-3 d-flex align-items-center justify-content-center"
              style={{
                width: "34px",
                height: "34px",
                backgroundColor: "#10b981",
                color: "#fff",
                fontSize: "1.1rem",
                boxShadow: "0 2px 8px rgba(16, 185, 129, 0.3)",
              }}
            >
              <i className="bi bi-file-earmark-text-fill"></i>
            </div>
            {/* El campo en el que se está parado lo dice el navbar, arriba. */}
            <span className="fw-bold" style={{ color: "#1b4332", fontSize: "1rem" }}>
              Certificados
            </span>
          </div>

          {/* Selector de Año */}
          <div
            className="d-flex align-items-center gap-1 rounded-3 shadow-sm bg-white"
            // Más destacado (21/12/2026): borde ámbar y el año en una pastilla
            // ámbar (no verde, que se perdía con los meses), para que se vea de un vistazo en qué año se está parado.
            style={{
              border: "2px solid #f59e0b",
              padding: "3px",
              boxShadow: "0 2px 10px rgba(245, 158, 11, 0.3)",
            }}
          >
            <button
              onClick={() => setAnio((a) => Math.max(ANIO_INICIAL, a - 1))}
              disabled={anio <= ANIO_INICIAL}
              className="btn btn-sm d-flex align-items-center justify-content-center rounded-2 p-0"
              style={{
                width: "30px",
                height: "30px",
                backgroundColor: "transparent",
                border: "none",
                color: anio <= ANIO_INICIAL ? "#cbd5e1" : "#1b4332",
              }}
              title="Año anterior"
            >
              <i className="bi bi-chevron-left"></i>
            </button>

            <span
              className="fw-bold px-3 rounded-2"
              style={{
                background: "linear-gradient(135deg, #f59e0b 0%, #d97706 100%)",
                color: "#fff",
                fontSize: "1.3rem",
                lineHeight: "34px",
                minWidth: "80px",
                textAlign: "center",
                letterSpacing: "0.5px",
              }}
            >
              {anio}
            </span>

            <button
              onClick={() => setAnio((a) => a + 1)}
              className="btn btn-sm d-flex align-items-center justify-content-center rounded-2 p-0"
              style={{
                width: "30px",
                height: "30px",
                backgroundColor: "transparent",
                border: "none",
                color: "#1b4332",
              }}
              title="Año siguiente"
            >
              <i className="bi bi-chevron-right"></i>
            </button>
          </div>
        </div>

        {/* Tarjetas de los meses. Arrancan arriba: el sobrante de alto queda
            abajo y separa la última fila del footer. */}
        {/* Con la tarjeta de abajo (Contable) el alto no siempre alcanza: en
            una notebook quedaba cortada (06/11/2026). Ahí los meses son más
            bajos y, si igual no entra, esta parte hace scroll en vez de cortar. */}
        <div
          className="flex-grow-1 d-flex flex-column align-items-center pb-4"
          // 24px arriba: la grilla un poco más abajo del encabezado (13/11/2026).
          style={verExtra ? { minHeight: 0, overflowY: "auto", overflowX: "hidden", paddingTop: "24px" } : undefined}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, 1fr)",
              gap: "1rem",
              width: "100%",
            }}
          >
          {MESES.map((mes, idx) => {
            const numeroMes = idx + 1;
            const isHovered = hovered === numeroMes;
            const esMesActual = numeroMes === mesEnCurso;
            const periodo = periodos.find((x) => x.mes === numeroMes);
            // Todos los meses muestran su período: la fecha de cierre es real
            // desde el principio (por defecto el 25), no solo al cerrar el mes.
            const rango = periodo ? `${ddmm(periodo.desde)} al ${ddmm(periodo.hasta)}` : "";

            // El mes en curso va en verde claro, con borde y resplandor
            // propios: es la tarjeta a la que se entra todos los días.
            const fondo = esMesActual
              ? isHovered
                ? "linear-gradient(135deg, #059669 0%, #065f46 100%)"
                : "linear-gradient(135deg, #10b981 0%, #047857 100%)"
              : isHovered
                ? "linear-gradient(135deg, #081c15 0%, #1b4332 100%)"
                : "linear-gradient(135deg, #1b4332 0%, #2d6a4f 100%)";

            return (
              <div
                key={mes}
                className="d-flex flex-column align-items-center justify-content-center text-center p-3"
                style={{
                  background: fondo,
                  borderRadius: "16px",
                  height: verExtra ? "120px" : "140px",
                  color: "#fff",
                  cursor: "pointer",
                  border: esMesActual
                    ? "2px solid #a7f3d0"
                    : `1px solid ${isHovered ? "#10b981" : "rgba(255,255,255,0.12)"}`,
                  boxShadow: esMesActual
                    ? "0 0 0 3px rgba(16,185,129,0.22), 0 14px 26px -8px rgba(0,0,0,0.35)"
                    : isHovered
                      ? "0 14px 24px -8px rgba(0,0,0,0.4), 0 0 14px rgba(16,185,129,0.25)"
                      : "0 6px 14px -6px rgba(0,0,0,0.25)",
                  transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
                  transform: isHovered
                    ? "translateY(-3px)"
                    : esMesActual
                      ? "scale(1.04)"
                      : "translateY(0)",
                  userSelect: "none",
                }}
                onClick={() => navigate(`${base}/${anio}/${numeroMes}`)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) =>
                  e.key === "Enter" && navigate(`${base}/${anio}/${numeroMes}`)
                }
                onMouseEnter={() => setHovered(numeroMes)}
                onMouseLeave={() => setHovered(null)}
              >
                <span className="fw-bold" style={{ fontSize: "1.2rem", letterSpacing: "0.2px" }}>
                  {mes}
                </span>
                {/* El certificado no cubre el mes calendario: se muestran sus fechas */}
                {rango && (
                  <span
                    className="mt-1 d-flex align-items-center gap-1"
                    style={{
                      fontSize: "0.72rem",
                      color: esMesActual ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.7)",
                      fontWeight: esMesActual ? 600 : 400,
                    }}
                  >
                    <i className="bi bi-calendar3" style={{ fontSize: "0.68rem" }}></i>
                    {rango}
                  </span>
                )}
                {esMesActual && (
                  <span
                    className="mt-1 px-2 rounded-pill"
                    style={{
                      backgroundColor: "rgba(255,255,255,0.22)",
                      color: "#fff",
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      border: "1px solid rgba(255,255,255,0.45)",
                    }}
                  >
                    mes en curso
                  </span>
                )}
              </div>
              );
            })}
          </div>

          {/* La tarjeta de lo que no es de un mes (hoy Equivalencias de tareas
              en Contable), abajo de los meses y centrada, con el estilo de la
              de Variables en la entrada de Producción. */}
          {verExtra && (
            <div
              className="d-flex align-items-center justify-content-center gap-2 px-4 mt-3 rounded-3"
              style={{
                background: hovered === "extra"
                  ? "linear-gradient(135deg, #164e63 0%, #0e7490 100%)"
                  : "linear-gradient(135deg, #0e7490 0%, #155e75 100%)",
                color: "#fff",
                height: "76px",
                minWidth: "260px",
                cursor: "pointer",
                border: "2px solid rgba(255,255,255,0.3)",
                boxShadow: hovered === "extra"
                  ? "0 10px 20px rgba(0,0,0,0.35), 0 0 14px rgba(6,182,212,0.4)"
                  : "0 4px 12px rgba(0,0,0,0.25)",
                transition: "transform 0.2s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.2s ease",
                transform: hovered === "extra" ? "scale(1.05)" : "scale(1)",
                userSelect: "none",
              }}
              onClick={() => navigate(extra.destino)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && navigate(extra.destino)}
              onMouseEnter={() => setHovered("extra")}
              onMouseLeave={() => setHovered(null)}
            >
              <i className={extra.icono} style={{ fontSize: "1.4rem", color: "#67e8f9" }}></i>
              <span className="fw-bold" style={{ fontSize: "1rem" }}>
                {extra.titulo}
              </span>
            </div>
          )}
        </div>

      </Container>
    </div>
  );
}

export default ProduccionCertificados;
