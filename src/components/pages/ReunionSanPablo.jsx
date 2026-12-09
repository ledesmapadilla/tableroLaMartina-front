import { Fragment, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Button, Container, Table } from "react-bootstrap";
import Swal from "sweetalert2";
import { api } from "../../services/api";
import { usePermisos } from "../../context/permisos";
import NavbarSanPablo from "../shared/NavbarSanPablo";
import { SISTEMAS_COLECTIVO, SISTEMAS_MANITOU, SISTEMAS_TOLVA } from "../../utils/sistemasManitou";
import { FAMILIA_COLECTIVO, FAMILIA_MANITOU, FAMILIA_TOLVA } from "../../utils/familiasReparacion";
import { agregarHoja, descargar, nuevoWorkbook } from "../../helpers/excel";

/**
 * La planilla del botón de Reunión de Reparaciones San Pablo (03/12/2026):
 * el estado de las reparaciones de una cosecha, en cuatro solapas (con
 * Colectivos desde el 09/12/2026, igual que Tolvas).
 *  - Manitous y Tolvas: los equipos marcados "En reparación", todos en una
 *    tabla, con sus tareas sin completar: la parte del equipo (Motor, Tren
 *    delantero…), la tarea, su descripción y el avance. La tarea, el avance y
 *    la descripción se cargan en la página de cada equipo; acá solo se miran.
 *  - Carros: todos los del padrón, numerados, con una sola tarea, "Estado
 *    general", cuyo avance se carga acá (EstadoGeneralCarro).
 * Cada fila tiene sus observaciones. El Excel lleva una solapa por cada una.
 *
 * Los datos salen de GET /ingresos-sanpablo/reunion.
 */

const th = {
  backgroundColor: "#1b4332",
  color: "#fff",
  fontSize: "0.66rem",
  fontWeight: 600,
  verticalAlign: "middle",
  padding: "3px 5px",
  whiteSpace: "nowrap",
};
const td = { fontSize: "0.7rem", padding: "1px 5px", verticalAlign: "middle" };
const raya = <span style={{ color: "#cbd5e1" }}>—</span>;
// La celda que agrupa con rowSpan: blanca, para que no tome la cebra.
const agrupa = { ...td, fontWeight: 700, color: "#1b4332", backgroundColor: "#fff" };

const PARTES = {
  manitou: new Map(SISTEMAS_MANITOU.map((s) => [s.id, s.titulo])),
  tolva: new Map(SISTEMAS_TOLVA.map((s) => [s.id, s.titulo])),
  colectivo: new Map(SISTEMAS_COLECTIVO.map((s) => [s.id, s.titulo])),
};
const nombreParte = (familia, sistema) => PARTES[familia]?.get(sistema) || sistema;
const pct = (v) => `${Math.round(v * 10) / 10}%`.replace(".", ",");
const TAREA_CARRO = "Estado general";

const SOLAPAS = [
  { id: "manitou", titulo: "Manitous", icono: FAMILIA_MANITOU.icono || "bi bi-truck-front-fill", color: FAMILIA_MANITOU.color },
  { id: "tolva", titulo: "Tolvas", icono: FAMILIA_TOLVA.icono, color: FAMILIA_TOLVA.color },
  // Los colectivos (09/12/2026), como las tolvas.
  { id: "colectivo", titulo: "Colectivos", icono: FAMILIA_COLECTIVO.icono, color: FAMILIA_COLECTIVO.color },
  { id: "carros", titulo: "Carros", icono: "bi bi-truck-flatbed", color: "#15803d" },
];

// Las tareas de un equipo agrupadas por parte, en el orden en que vienen.
const porParte = (equipo) => {
  const grupos = [];
  for (const t of equipo.tareas) {
    const ult = grupos[grupos.length - 1];
    if (ult && ult.sistema === t.sistema) ult.tareas.push(t);
    else grupos.push({ sistema: t.sistema, tareas: [t] });
  }
  return grupos;
};

// Los carros agrupados por tipo ("Carro porta escaleras"), numerados de
// corrido.
const porTipo = (carros) => {
  const grupos = [];
  carros.forEach((c, i) => {
    const fila = { ...c, nro: i + 1 };
    const ult = grupos[grupos.length - 1];
    if (ult && ult.equipo === c.equipo) ult.carros.push(fila);
    else grupos.push({ equipo: c.equipo, carros: [fila] });
  });
  return grupos;
};
const tipoCarro = (equipo) => (equipo || "").replace(/^Carro /, "Carros ");

/** El avance de una tarea: barra chica y el %. Sin cargar, raya. */
function Avance({ valor }) {
  if (valor == null) return raya;
  return (
    <div className="d-flex align-items-center justify-content-center gap-1">
      <div style={{ width: "48px", height: "6px", backgroundColor: "#e2e8f0", borderRadius: "3px", overflow: "hidden" }}>
        <div style={{ width: `${valor}%`, height: "100%", backgroundColor: valor >= 100 ? "#16a34a" : "#facc15" }}></div>
      </div>
      <span style={{ minWidth: "34px", textAlign: "right" }}>{pct(valor)}</span>
    </div>
  );
}

/**
 * El avance de un carro, que se carga acá: el % se escribe y se guarda al
 * salir o con Enter; vacío lo borra. Al lado, la barra.
 */
function AvanceCarro({ valor, onGuardar, deshabilitado }) {
  const [texto, setTexto] = useState(valor == null ? "" : String(valor));
  const guardar = () => {
    const limpio = texto.trim().replace(",", ".");
    const nuevo = limpio === "" ? null : Number(limpio);
    if (nuevo !== null && (!Number.isFinite(nuevo) || nuevo < 0 || nuevo > 100)) {
      Swal.fire({ icon: "warning", title: "Avance inválido", text: "El avance va de 0 a 100.", width: "300px", confirmButtonColor: "#1e293b" });
      setTexto(valor == null ? "" : String(valor));
      return;
    }
    if (nuevo !== valor) onGuardar(nuevo);
  };
  return (
    <div className="d-flex align-items-center justify-content-center gap-1">
      <input
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={guardar}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        disabled={deshabilitado}
        title={deshabilitado ? "Sin permiso para editar" : "Avance en %"}
        inputMode="decimal"
        className="form-control form-control-sm text-center"
        style={{ width: "42px", fontSize: "0.7rem", padding: "0 2px", height: "20px" }}
      />
      <span style={{ color: "#64748b" }}>%</span>
      <div style={{ width: "48px", height: "6px", backgroundColor: "#e2e8f0", borderRadius: "3px", overflow: "hidden" }}>
        <div style={{ width: `${valor || 0}%`, height: "100%", backgroundColor: valor >= 100 ? "#16a34a" : "#facc15" }}></div>
      </div>
    </div>
  );
}

/**
 * Las observaciones de una fila: se escriben ahí mismo y se guardan al salir
 * (o con Enter; Shift+Enter baja de renglón). Si lo guardado cambia (o
 * vuelve atrás por un error), el padre la vuelve a crear con otra `key`.
 */
function Observaciones({ valor, onGuardar, deshabilitado }) {
  const [texto, setTexto] = useState(valor);
  const guardar = () => {
    if (texto.trim() !== valor) onGuardar(texto.trim());
  };
  return (
    <textarea
      value={texto}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={guardar}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      disabled={deshabilitado}
      title={deshabilitado ? "Sin permiso para editar" : undefined}
      rows={1}
      placeholder={deshabilitado ? "" : "Escribir…"}
      className="form-control form-control-sm"
      style={{ fontSize: "0.7rem", padding: "1px 4px", minHeight: "22px", resize: "vertical", border: "1px solid #e2e8f0" }}
    />
  );
}

const fallo = (err) => Swal.fire({ icon: "error", title: "No se pudo guardar", text: err.message, width: "300px" });

function ReunionSanPablo() {
  const { cosecha } = useParams();
  const { puede } = usePermisos();
  const sinEditar = !puede("sanpablo.ingresos", "editar");
  const [equipos, setEquipos] = useState([]);
  const [carros, setCarros] = useState([]);
  const [solapa, setSolapa] = useState("manitou");
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let vigente = true;
    api
      .get(`/ingresos-sanpablo/reunion?cosecha=${cosecha}`)
      .then((d) => {
        if (!vigente) return;
        setEquipos(Array.isArray(d?.equipos) ? d.equipos : []);
        setCarros(Array.isArray(d?.carros) ? d.carros : []);
      })
      .catch((err) => vigente && setError(err.message))
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [cosecha]);

  // Los cambios se ven enseguida y se guardan por detrás; si el back los
  // rechaza, avisa y vuelve a lo que había.
  const ponerObsTarea = (tareaId, valor) =>
    setEquipos((ant) =>
      ant.map((e) => ({ ...e, tareas: e.tareas.map((t) => (t._id === tareaId ? { ...t, observaciones: valor } : t)) }))
    );
  const guardarObsTarea = (tareaId, observaciones) => {
    const antes = equipos.flatMap((e) => e.tareas).find((t) => t._id === tareaId)?.observaciones ?? "";
    ponerObsTarea(tareaId, observaciones);
    api.put(`/ingresos-sanpablo/chequeos/${tareaId}`, { observaciones }).catch((err) => {
      ponerObsTarea(tareaId, antes);
      fallo(err);
    });
  };
  const guardarCarro = (carroId, cambio) => {
    const antes = carros.find((c) => c._id === carroId);
    const poner = (datos) => setCarros((ant) => ant.map((c) => (c._id === carroId ? { ...c, ...datos } : c)));
    poner(cambio);
    api.put(`/ingresos-sanpablo/reunion/carros/${carroId}`, { cosecha: Number(cosecha), ...cambio }).catch((err) => {
      poner({ avance: antes?.avance ?? null, observaciones: antes?.observaciones ?? "" });
      fallo(err);
    });
  };

  const deFamilia = (id) => equipos.filter((e) => e.familia === id);
  const cantidad = (id) =>
    id === "carros" ? carros.length : deFamilia(id).reduce((s, e) => s + e.tareas.length, 0);

  const exportarExcel = async () => {
    const wb = await nuevoWorkbook();
    const izq = { izquierda: true };
    for (const s of SOLAPAS.filter((x) => x.id !== "carros")) {
      const filas = [];
      const cortes = [];
      for (const e of deFamilia(s.id)) {
        if (!e.tareas.length) {
          filas.push([e.nombre, "", "Sin tareas pendientes", "", "", ""]);
          cortes.push(filas.length - 1);
        }
        // La línea gruesa abajo de cada parte (03/12/2026); la última parte
        // del equipo es también el fin del equipo.
        for (const g of porParte(e)) {
          for (const t of g.tareas)
            filas.push([
              e.nombre,
              nombreParte(e.familia, g.sistema),
              t.item,
              t.descripcion || "",
              t.avance == null ? "" : pct(t.avance),
              t.observaciones || "",
            ]);
          cortes.push(filas.length - 1);
        }
      }
      agregarHoja(wb, {
        titulo: `${s.titulo} en reparación — tareas sin completar — Cosecha ${cosecha}`,
        hoja: s.titulo,
        columnas: [
          { titulo: "Equipo", ancho: 16, negrita: true },
          { titulo: "Parte", ancho: 22 },
          { titulo: "Tarea", ancho: 40, ...izq },
          { titulo: "Descripción", ancho: 45, ...izq },
          { titulo: "Avance", ancho: 10 },
          { titulo: "Observaciones", ancho: 45, ...izq },
        ],
        filas: filas.length ? filas : [["Ninguna en reparación", "", "", "", "", ""]],
        cortes,
        lineasNegras: true,
      });
    }
    const filasCarros = [];
    const cortesCarros = [];
    for (const g of porTipo(carros)) {
      for (const c of g.carros)
        filasCarros.push([c.nro, tipoCarro(g.equipo), c.cc, TAREA_CARRO, c.avance == null ? "" : pct(c.avance), c.observaciones || ""]);
      cortesCarros.push(filasCarros.length - 1);
    }
    agregarHoja(wb, {
      titulo: `Carros — estado general — Cosecha ${cosecha}`,
      hoja: "Carros",
      columnas: [
        { titulo: "#", ancho: 6 },
        { titulo: "Tipo", ancho: 26, negrita: true },
        { titulo: "Carro", ancho: 10 },
        { titulo: "Tarea", ancho: 20, ...izq },
        { titulo: "Avance", ancho: 10 },
        { titulo: "Observaciones", ancho: 45, ...izq },
      ],
      filas: filasCarros.length ? filasCarros : [["", "Sin carros en el padrón", "", "", "", ""]],
      cortes: cortesCarros,
      lineasNegras: true,
    });
    await descargar(wb, `Reunion San Pablo ${cosecha}.xlsx`);
  };

  const vacio = (texto, cols) => (
    <tr>
      <td colSpan={cols} className="text-center text-muted py-4" style={td}>
        {texto}
      </td>
    </tr>
  );

  // Manitous o Tolvas: todos los equipos en una tabla, agrupados por equipo y parte.
  const tablaEquipos = (id) => {
    const lista = deFamilia(id);
    return (
      <Table className="mb-0 tabla-informe" style={{ width: "auto" }}>
        <thead style={{ position: "sticky", top: 0, zIndex: 10 }}>
          <tr>
            <th style={{ ...th, width: "100px" }}>Equipo</th>
            <th style={{ ...th, width: "130px" }}>Parte</th>
            <th style={{ ...th, minWidth: "200px" }}>Tarea</th>
            <th style={{ ...th, minWidth: "220px" }}>Descripción</th>
            <th style={{ ...th, width: "95px", textAlign: "center" }}>Avance</th>
            <th style={{ ...th, width: "260px" }}>Observaciones</th>
          </tr>
        </thead>
        <tbody>
          {!lista.length
            ? vacio(id === "colectivo" ? "No hay colectivos marcados “En reparación” en esta cosecha." : `No hay ${id === "manitou" ? "Manitous" : "tolvas"} marcadas “En reparación” en esta cosecha.`, 6)
            : lista.map((e) => {
                if (!e.tareas.length)
                  return (
                    <tr key={e.seccion} className="fila-fin-grupo">
                      <td style={agrupa}>{e.nombre}</td>
                      <td colSpan={5} className="text-muted" style={td}>
                        No le quedan tareas sin completar
                      </td>
                    </tr>
                  );
                const grupos = porParte(e);
                return (
                  <Fragment key={e.seccion}>
                    {grupos.flatMap((g, gi) =>
                      g.tareas.map((t, i) => {
                        const ultimaDelEquipo = gi === grupos.length - 1 && i === g.tareas.length - 1;
                        return (
                          <tr
                            key={t._id}
                            className={ultimaDelEquipo ? "fila-fin-grupo" : undefined}
                            style={i === g.tareas.length - 1 && !ultimaDelEquipo ? { borderBottom: "1px solid #94a3b8" } : undefined}
                          >
                            {gi === 0 && i === 0 && (
                              <td rowSpan={e.tareas.length} style={{ ...agrupa, whiteSpace: "nowrap" }}>
                                {e.nombre}
                              </td>
                            )}
                            {i === 0 && (
                              <td rowSpan={g.tareas.length} style={{ ...agrupa, fontWeight: 600 }}>
                                {nombreParte(e.familia, g.sistema)}
                              </td>
                            )}
                            <td style={{ ...td, fontWeight: 600 }}>{t.item}</td>
                            <td style={{ ...td, whiteSpace: "pre-wrap" }}>{t.descripcion || raya}</td>
                            <td style={td}>
                              <Avance valor={t.avance} />
                            </td>
                            <td style={td}>
                              <Observaciones
                                key={t.observaciones || ""}
                                valor={t.observaciones || ""}
                                deshabilitado={sinEditar}
                                onGuardar={(v) => guardarObsTarea(t._id, v)}
                              />
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </Fragment>
                );
              })}
        </tbody>
      </Table>
    );
  };

  // Carros: todos, numerados, con su única tarea.
  const tablaCarros = () => (
    <Table className="mb-0 tabla-informe" style={{ width: "auto" }}>
      <thead style={{ position: "sticky", top: 0, zIndex: 10 }}>
        <tr>
          <th style={{ ...th, width: "32px", textAlign: "center" }}>#</th>
          <th style={{ ...th, width: "160px" }}>Tipo</th>
          <th style={{ ...th, width: "70px", textAlign: "center" }}>Carro</th>
          <th style={{ ...th, width: "120px" }}>Tarea</th>
          <th style={{ ...th, width: "150px", textAlign: "center" }}>Avance</th>
          <th style={{ ...th, width: "300px" }}>Observaciones</th>
        </tr>
      </thead>
      <tbody>
        {!carros.length
          ? vacio("No hay carros en el padrón.", 6)
          : porTipo(carros).flatMap((g) =>
              g.carros.map((c, i) => (
                <tr key={c._id} className={i === g.carros.length - 1 ? "fila-fin-grupo" : undefined}>
                  <td style={{ ...td, textAlign: "center", color: "#64748b" }}>{c.nro}</td>
                  {i === 0 && (
                    <td rowSpan={g.carros.length} style={agrupa}>
                      {tipoCarro(g.equipo)}
                    </td>
                  )}
                  <td style={{ ...td, textAlign: "center", fontWeight: 600 }}>{c.cc}</td>
                  <td style={td}>{TAREA_CARRO}</td>
                  <td style={td}>
                    <AvanceCarro
                      key={`${c.avance}`}
                      valor={c.avance}
                      deshabilitado={sinEditar}
                      onGuardar={(v) => guardarCarro(c._id, { avance: v })}
                    />
                  </td>
                  <td style={td}>
                    <Observaciones
                      key={c.observaciones || ""}
                      valor={c.observaciones || ""}
                      deshabilitado={sinEditar}
                      onGuardar={(v) => guardarCarro(c._id, { observaciones: v })}
                    />
                  </td>
                </tr>
              ))
            )}
      </tbody>
    </Table>
  );

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", backgroundColor: "#f8f9fa", height: "100%", maxHeight: "100vh", overflow: "hidden" }}>
      <NavbarSanPablo
        titulo="Reunión"
        icono={<i className="bi bi-people-fill"></i>}
        cosecha={cosecha}
        volverA={`/reparaciones/sanpablo/${cosecha}`}
      />

      <Container fluid className="px-3 py-3 d-flex flex-column flex-grow-1" style={{ maxWidth: "1200px", width: "100%", margin: "0 auto", minHeight: 0 }}>
        <div className="d-flex align-items-center gap-3 pb-2 mb-3 flex-wrap" style={{ borderBottom: "3px solid #1b4332" }}>
          <div>
            <div className="fw-bold" style={{ fontSize: "1.15rem", color: "#1b4332", lineHeight: 1.1 }}>
              Estado de las reparaciones
            </div>
            <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
              Manitous, tolvas y colectivos en reparación con sus tareas sin completar, y el estado general de los carros
            </div>
          </div>
          <Button
            size="sm"
            onClick={exportarExcel}
            disabled={cargando || !!error}
            className="ms-auto rounded-3 px-3 d-flex align-items-center gap-2"
            style={{ backgroundColor: "#15803d", borderColor: "#15803d", fontSize: "0.78rem", height: "30px", fontWeight: 600 }}
            title="Exportar a Excel: Manitous, Tolvas, Colectivos y Carros, una solapa cada una"
          >
            <i className="bi bi-file-earmark-excel-fill"></i>
            <span>Excel</span>
          </Button>
        </div>

        {cargando || error ? (
          <div className="text-center text-muted py-5" style={{ fontSize: "0.85rem" }}>
            {cargando ? "Cargando…" : `No se pudo cargar: ${error}`}
          </div>
        ) : (
          <div className="d-flex flex-column flex-grow-1 align-self-start" style={{ minHeight: 0, maxWidth: "100%" }}>
            {/* Las solapas, pegadas arriba de la tabla. */}
            <div className="d-flex align-items-end gap-1 flex-shrink-0" style={{ marginBottom: "-1px" }}>
              {SOLAPAS.map((s) => {
                const activa = solapa === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSolapa(s.id)}
                    className="d-flex align-items-center gap-2 px-3 py-1 fw-semibold"
                    style={{
                      fontSize: "0.8rem",
                      border: "1px solid #cbd5e1",
                      borderBottom: activa ? `1px solid ${s.color}` : "1px solid #cbd5e1",
                      borderTopLeftRadius: "0.5rem",
                      borderTopRightRadius: "0.5rem",
                      backgroundColor: activa ? s.color : "#fff",
                      color: activa ? "#fff" : "#475569",
                      cursor: "pointer",
                    }}
                  >
                    <i className={s.icono}></i>
                    <span>{s.titulo}</span>
                    <span
                      className="px-2 rounded-pill"
                      style={{ fontSize: "0.68rem", backgroundColor: activa ? "rgba(255,255,255,0.2)" : "#f1f5f9", color: activa ? "#fff" : "#475569" }}
                      title={s.id === "carros" ? "Carros" : "Tareas sin completar"}
                    >
                      {cantidad(s.id)}
                    </span>
                  </button>
                );
              })}
            </div>
            <div
              className="shadow-sm bg-white"
              style={{
                flex: "1 1 auto",
                minHeight: 0,
                overflowY: "auto",
                overflowX: "auto",
                border: "1px solid #cbd5e1",
                borderRadius: "0 0.5rem 0.5rem 0.5rem",
              }}
            >
              {solapa === "carros" ? tablaCarros() : tablaEquipos(solapa)}
            </div>
          </div>
        )}
      </Container>
    </div>
  );
}

export default ReunionSanPablo;
