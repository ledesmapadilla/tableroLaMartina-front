import { Fragment, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Container, Spinner, Table } from "react-bootstrap";

/**
 * El historial de una actividad de Producción (10/12/2026): se llega tocando
 * una barra de Producción en el Dashboard. Muestra los partes del año de las
 * tareas que junta esa actividad, en un campo, mes por mes con su total.
 *
 * Ruta: /produccion/historial/:campo?anio=2026&familia=…&unidad=…&tareas=id,id
 * (`campo` es la clave interna: "caspinchango" para Berdina o "san-pablo").
 * Las tareas las manda el Dashboard: son las mismas que sumó la barra.
 */
const COLOR = "#1b4332";
const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];
const NOMBRE_CAMPO = { caspinchango: "Berdina", "san-pablo": "San Pablo" };
const th = {
  backgroundColor: COLOR,
  color: "#fff",
  fontSize: "0.66rem",
  fontWeight: 600,
  verticalAlign: "middle",
  padding: "3px 5px",
  whiteSpace: "nowrap",
  textAlign: "center",
};
const td = { fontSize: "0.7rem", padding: "1px 5px", verticalAlign: "middle", textAlign: "center" };
const raya = <span style={{ color: "#cbd5e1" }}>—</span>;

const fechaCorta = (f) => {
  const [a, m, d] = String(f || "").slice(0, 10).split("-");
  return d ? `${d}/${m}/${a}` : "";
};
const numero = (n) => (typeof n === "number" ? n.toLocaleString("es-AR", { maximumFractionDigits: 1 }) : null);
const lotesTexto = (p) =>
  (Array.isArray(p?.lotes) && p.lotes.length ? p.lotes.map((l) => l.lote) : [p?.lote])
    .map((l) => String(l || "").trim())
    .filter(Boolean)
    .join(", ");
const esNodriza = (nombre) => /nodriza/i.test(nombre || "");

export default function ProduccionHistorialActividad() {
  const navigate = useNavigate();
  const { campo } = useParams();
  const [params] = useSearchParams();
  const anio = Number(params.get("anio")) || new Date().getFullYear();
  const familia = params.get("familia") || "Actividad";
  const unidad = params.get("unidad") || "";
  const tareas = params.get("tareas") || "";
  // Pulverizado en tancadas: la nodriza y las pulverizadoras cuentan el mismo
  // trabajo, así que el Dashboard muestra el promedio (ver el back).
  const promedia = familia === "Pulverizado" && unidad === "Tancadas";

  const [estado, setEstado] = useState({ clave: "", partes: [], error: false });
  const clave = `${campo}|${anio}|${tareas}`;
  const cargando = estado.clave !== clave;

  useEffect(() => {
    let vigente = true;
    const ids = new Set(tareas.split(",").filter(Boolean));
    // El back filtra por tarea (?tareas=): trae solo los partes de la actividad.
    fetch(`/api/partes?desde=${anio}-01-01&hasta=${anio}-12-31&resumen=1&establecimiento=${encodeURIComponent(campo)}&tareas=${encodeURIComponent(tareas)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((lista) => {
        if (!vigente) return;
        const partes = (Array.isArray(lista) ? lista : []).filter((p) => p.tarea && ids.has(String(p.tarea._id)));
        setEstado({ clave, partes, error: false });
      })
      .catch(() => vigente && setEstado({ clave, partes: [], error: true }));
    return () => {
      vigente = false;
    };
  }, [campo, anio, tareas, clave]);

  // Los meses con partes, del más nuevo al más viejo, con sus totales.
  const meses = useMemo(() => {
    const porMes = new Map();
    for (const p of estado.partes) {
      const m = Number(String(p.fecha).slice(5, 7)) - 1;
      if (!porMes.has(m)) porMes.set(m, { mes: m, partes: [], cantidad: 0, horas: 0, nodriza: 0, resto: 0 });
      const g = porMes.get(m);
      g.partes.push(p);
      g.cantidad += p.cantidad || 0;
      g.horas += p.totalHoras || 0;
      if (esNodriza(p.tarea?.tarea)) g.nodriza += p.cantidad || 0;
      else g.resto += p.cantidad || 0;
    }
    return [...porMes.values()]
      .map((g) => ({ ...g, partes: g.partes.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))) }))
      .sort((a, b) => b.mes - a.mes);
  }, [estado.partes]);

  const total = meses.reduce(
    (a, g) => ({ cantidad: a.cantidad + g.cantidad, horas: a.horas + g.horas, nodriza: a.nodriza + g.nodriza, resto: a.resto + g.resto }),
    { cantidad: 0, horas: 0, nodriza: 0, resto: 0 }
  );
  // El valor que muestra el Dashboard: el promedio, si hay de las dos.
  const valorDe = (g) => (promedia && g.nodriza > 0 && g.resto > 0 ? (g.nodriza + g.resto) / 2 : g.cantidad);
  const unidadMin = unidad.toLowerCase();

  const COLUMNAS = 8;
  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", backgroundColor: "#f8f9fa", height: "100%", overflow: "hidden" }}>
      <Container fluid className="px-4 py-3 d-flex flex-column flex-grow-1" style={{ maxWidth: "1300px", width: "100%", margin: "0 auto", minHeight: 0 }}>
        <div className="d-flex align-items-center gap-3 mb-3 flex-wrap">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="btn btn-sm rounded-3 px-3 d-flex align-items-center gap-2"
            style={{ backgroundColor: COLOR, borderColor: COLOR, color: "#fff", fontSize: "0.78rem", height: "30px" }}
          >
            <i className="bi bi-arrow-left"></i>
            <span>Volver</span>
          </button>
          <span className="fw-bold d-flex align-items-center gap-2" style={{ color: COLOR, fontSize: "1.05rem" }}>
            <i className="bi bi-clock-history"></i>
            Historial - {familia}
            {unidad ? ` (${unidadMin})` : ""} - {NOMBRE_CAMPO[campo] || campo} {anio}
          </span>
          {!cargando && meses.length > 0 && (
            <span className="ms-auto" style={{ fontSize: "0.8rem", color: COLOR }}>
              <b>{numero(valorDe(total))}</b> {unidadMin} · {estado.partes.length} partes · {numero(total.horas)} hs
            </span>
          )}
        </div>

        {promedia && !cargando && total.nodriza > 0 && total.resto > 0 && (
          <div className="mb-2" style={{ fontSize: "0.74rem", color: "#475569" }}>
            La nodriza llena a las pulverizadoras: el total es el promedio de las tancadas de la nodriza ({numero(total.nodriza)}) y de las
            pulverizadoras ({numero(total.resto)}). Cada renglón muestra lo cargado en el parte.
          </div>
        )}

        <div
          className="shadow-sm rounded-3 bg-white"
          style={{ flex: "1 1 auto", minHeight: 0, maxWidth: "100%", overflow: "auto", border: "1px solid #cbd5e1" }}
        >
          <Table className="mb-0 tabla-informe" style={{ width: "100%" }}>
            <thead style={{ position: "sticky", top: 0, zIndex: 10, backgroundColor: COLOR, color: "#fff" }}>
              <tr>
                <th style={{ ...th, width: "95px" }}>Fecha</th>
                <th style={{ ...th, textAlign: "left" }}>Tarea</th>
                <th style={{ ...th, width: "90px" }}>Lote</th>
                <th style={{ ...th, width: "90px" }}>Cant.</th>
                <th style={{ ...th, width: "80px" }}>Unidad</th>
                <th style={{ ...th, width: "60px" }}>Hs</th>
                <th style={{ ...th, width: "70px" }}>CC</th>
                <th style={{ ...th, textAlign: "left", width: "18%" }}>Personal</th>
              </tr>
            </thead>
            <tbody>
              {cargando ? (
                <tr>
                  <td colSpan={COLUMNAS} className="text-center text-muted py-4" style={td}>
                    <Spinner animation="border" size="sm" style={{ color: COLOR }} />
                  </td>
                </tr>
              ) : estado.error ? (
                <tr>
                  <td colSpan={COLUMNAS} className="text-center text-muted py-4" style={td}>
                    No se pudieron traer los partes
                  </td>
                </tr>
              ) : !meses.length ? (
                <tr>
                  <td colSpan={COLUMNAS} className="text-center text-muted py-4" style={td}>
                    No hay partes de esta actividad en {anio}
                  </td>
                </tr>
              ) : (
                meses.map((g) => (
                  <Fragment key={g.mes}>
                    <tr>
                      <td
                        colSpan={COLUMNAS}
                        style={{ ...td, textAlign: "left", fontWeight: 700, fontSize: "0.74rem", color: COLOR, backgroundColor: "#e8f5ee", borderTop: `2px solid ${COLOR}` }}
                      >
                        {MESES[g.mes]}
                      </td>
                    </tr>
                    {g.partes.map((p) => (
                      <tr key={p._id}>
                        <td style={td}>{fechaCorta(p.fecha)}</td>
                        <td style={{ ...td, textAlign: "left" }}>{p.tarea?.tarea}</td>
                        <td style={td}>{lotesTexto(p) || raya}</td>
                        <td style={td}>{numero(p.cantidad) ?? raya}</td>
                        <td style={td}>{p.tarea?.unidad || raya}</td>
                        <td style={td}>{p.totalHoras ? numero(p.totalHoras) : raya}</td>
                        <td style={td}>{p.cc?.cc || raya}</td>
                        <td style={{ ...td, textAlign: "left" }}>{p.persona?.apellidoNombre || p.persona?.apellido || raya}</td>
                      </tr>
                    ))}
                    <tr className="fila-total">
                      <td colSpan={3} style={{ ...td, textAlign: "right", fontWeight: 700, color: COLOR }}>
                        Total {MESES[g.mes].toLowerCase()}
                        {promedia && g.nodriza > 0 && g.resto > 0 ? " (promedio nodriza y pulverizadoras)" : ""}
                      </td>
                      <td style={{ ...td, fontWeight: 700 }}>{numero(valorDe(g))}</td>
                      <td style={{ ...td, fontWeight: 700 }}>{unidad || raya}</td>
                      <td style={{ ...td, fontWeight: 700 }}>{numero(g.horas)}</td>
                      <td colSpan={2} style={td}></td>
                    </tr>
                  </Fragment>
                ))
              )}
            </tbody>
          </Table>
        </div>
      </Container>
    </div>
  );
}
