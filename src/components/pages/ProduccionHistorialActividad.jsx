import { Fragment, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Container, Spinner, Table } from "react-bootstrap";

/**
 * El historial de una actividad de Producción (10/12/2026): se llega tocando
 * una barra de Producción en el Dashboard. Muestra los partes del año de las
 * tareas que junta esa actividad, en un campo, mes por mes con su total.
 *
 * Desde el 16/12/2026 los meses son los de la certificación de ese campo (sus
 * cortes, /api/periodos) y no los del calendario: un parte va al mes de su
 * fecha según los cortes, o al que se lo dejó a mano (`periodo`). Con ?mes
 * (el elegido en el Dashboard) muestra solo ese.
 *
 * Ruta: /produccion/historial/:campo?anio=2026&mes=11&familia=…&unidad=…&tareas=id,id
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
// "26/10" de una fecha del back.
const diaMes = (f) => String(f || "").slice(0, 10).split("-").reverse().slice(0, 2).join("/");

export default function ProduccionHistorialActividad() {
  const navigate = useNavigate();
  const { campo } = useParams();
  const [params] = useSearchParams();
  const anio = Number(params.get("anio")) || new Date().getFullYear();
  const familia = params.get("familia") || "Actividad";
  const unidad = params.get("unidad") || "";
  const tareas = params.get("tareas") || "";
  const mesPedido = Number(params.get("mes"));
  const mesFiltro = mesPedido >= 1 && mesPedido <= 12 ? mesPedido : null;
  // Pulverizado en tancadas (16/12/2026): el Dashboard ya no manda las tareas
  // de la nodriza (cuentan el mismo trabajo que las pulverizadoras), así que
  // acá tampoco aparecen.
  const sinNodriza = familia === "Pulverizado" && unidad === "Tancadas";

  const [estado, setEstado] = useState({ clave: "", partes: [], cortes: [], error: false });
  const clave = `${campo}|${anio}|${tareas}`;
  const cargando = estado.clave !== clave;

  useEffect(() => {
    let vigente = true;
    const ids = new Set(tareas.split(",").filter(Boolean));
    const leer = (url) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject()));
    const enCampo = `establecimiento=${encodeURIComponent(campo)}`;
    // Primero los 12 cortes de la certificación del año en este campo; los
    // partes van del inicio de enero al cierre de diciembre, más los dejados a
    // mano en algún mes del año (?periodoAnio). El back filtra por tarea
    // (?tareas=): trae solo los partes de la actividad.
    leer(`/api/periodos/${anio}?${enCampo}`)
      .then((cortes) => {
        if (!Array.isArray(cortes) || cortes.length !== 12) return Promise.reject();
        const desde = String(cortes[0].desde).slice(0, 10);
        const hasta = String(cortes[11].hasta).slice(0, 10);
        return leer(
          `/api/partes?desde=${desde}&hasta=${hasta}&periodoAnio=${anio}&resumen=1&${enCampo}&tareas=${encodeURIComponent(tareas)}`
        ).then((lista) => ({ cortes, lista }));
      })
      .then(({ cortes, lista }) => {
        if (!vigente) return;
        const partes = (Array.isArray(lista) ? lista : []).filter((p) => p.tarea && ids.has(String(p.tarea._id)));
        setEstado({ clave, partes, cortes, error: false });
      })
      .catch(() => vigente && setEstado({ clave, partes: [], cortes: [], error: true }));
    return () => {
      vigente = false;
    };
  }, [campo, anio, tareas, clave]);

  // El mes de certificación de un parte (0 a 11): el que se le dejó a mano,
  // o el del corte en que cae su fecha.
  const mesDe = (p, cortes) => {
    const aMano = /^(\d{4})-(\d{2})$/.exec(p.periodo || "");
    if (aMano) return Number(aMano[1]) === anio ? Number(aMano[2]) - 1 : -1;
    const dia = String(p.fecha).slice(0, 10);
    return cortes.findIndex((c) => String(c.desde).slice(0, 10) <= dia && dia <= String(c.hasta).slice(0, 10));
  };

  // Los meses con partes, del más nuevo al más viejo, con sus totales.
  const meses = useMemo(() => {
    const porMes = new Map();
    for (const p of estado.partes) {
      const m = mesDe(p, estado.cortes);
      if (m < 0 || (mesFiltro && m !== mesFiltro - 1)) continue;
      if (sinNodriza && esNodriza(p.tarea?.tarea)) continue;
      if (!porMes.has(m)) porMes.set(m, { mes: m, partes: [], cantidad: 0, horas: 0 });
      const g = porMes.get(m);
      g.partes.push(p);
      g.cantidad += p.cantidad || 0;
      g.horas += p.totalHoras || 0;
    }
    return [...porMes.values()]
      .map((g) => ({ ...g, partes: g.partes.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))) }))
      .sort((a, b) => b.mes - a.mes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado.partes, estado.cortes, mesFiltro, sinNodriza]);

  const total = meses.reduce((a, g) => ({ cantidad: a.cantidad + g.cantidad, horas: a.horas + g.horas }), { cantidad: 0, horas: 0 });
  const valorDe = (g) => g.cantidad;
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
            {unidad ? ` (${unidadMin})` : ""} - {NOMBRE_CAMPO[campo] || campo} {mesFiltro ? `${MESES[mesFiltro - 1]} ` : ""}{anio}
          </span>
          {!cargando && meses.length > 0 && (
            <span className="ms-auto" style={{ fontSize: "0.8rem", color: COLOR }}>
              <b>{numero(valorDe(total))}</b> {unidadMin} · {meses.reduce((n, g) => n + g.partes.length, 0)} partes · {numero(total.horas)} hs
            </span>
          )}
        </div>

        {sinNodriza && !cargando && (
          <div className="mb-2" style={{ fontSize: "0.74rem", color: "#475569" }}>
            Todas las tancadas, sin las de la nodriza: la nodriza llena a las pulverizadoras y contaría el mismo trabajo dos veces.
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
                    No hay partes de esta actividad en {mesFiltro ? `${MESES[mesFiltro - 1].toLowerCase()} de ` : ""}{anio}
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
                        {/* El corte de la certificación de ese mes en este campo. */}
                        {estado.cortes[g.mes] && (
                          <span className="fw-normal ms-2" style={{ color: "#475569" }}>
                            {diaMes(estado.cortes[g.mes].desde)} al {diaMes(estado.cortes[g.mes].hasta)}
                          </span>
                        )}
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
