import { useEffect, useState, useMemo } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Container, Card, Form, Button, Row, Col, Badge, Table, Modal } from "react-bootstrap";
import { nuevoWorkbook } from "../../helpers/excel";
import Swal from "sweetalert2";
import TractorIcon from "../shared/TractorIcon";
import LogoNavbar from "../shared/LogoNavbar";
import { CATEGORIA_COLORES, opcionesFiltroCategoria } from "../../utils/categoriasTractor";
import { usePermisos } from "../../context/permisos";
import { avanceDe } from "../../utils/avanceTrabajo";
import SesionUsuario from "../shared/SesionUsuario";
import BotonInformesCC from "../shared/BotonInformesCC";
import { SISTEMAS_MANITOU } from "../../utils/sistemasManitou";

// Una tarea de la Manitou en Reparaciones San Pablo (16/12/2026), con la
// forma de un trabajo del tractor para la tabla, los filtros y el Excel: el
// sistema es la categoría y la tarea, el diagnóstico. El estado sale del
// avance que carga el taller.
const desdeManitou = (f) => {
  const avance = f.avance ?? (f.chequeado ? 100 : 0);
  return {
    ...f,
    manitou: true,
    parte: SISTEMAS_MANITOU.find((s) => s.id === f.sistema)?.titulo || f.sistema,
    diagnostico: f.item,
    descripcion: f.descripcion,
    estado: avance >= 100 ? "Terminada" : avance > 0 ? "En proceso" : "Pendiente",
    avance,
    repuestosManitou: f.repuestos || [],
    repuestos: [],
  };
};

// Cuándo se hizo (16/12/2026): lo de la Manitou es de la reparación anual de
// su cosecha; lo de la tarjeta de reparaciones, durante la cosecha.
const momentoDe = (t) => (t.manitou ? `Reparación anual ${t.cosecha}` : "Cosecha");

// El detalle de reparación de una tarea de la Manitou, en un texto.
const detalleManitou = (t) =>
  (t.reparaciones || [])
    .map((r) => `${r.realizado ? "✔ " : ""}${r.detalle || ""}${r.notas ? ` (${r.notas})` : ""}`)
    .join(" | ");

// Formateo seguro de fechas sin desfase horario UTC
const formatF = (iso) => {
  if (!iso) return "-";
  const str = typeof iso === "string" ? iso.split("T")[0] : new Date(iso).toISOString().split("T")[0];
  const parts = str.split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return str;
};

const pesos = (n) =>
  (Number(n) || 0).toLocaleString("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  });


const estadoNormalizado = (estado) => {
  if (!estado) return "Pendiente";
  const lower = String(estado).toLowerCase().trim();
  if (lower === "terminado" || lower === "terminada") return "Terminada";
  if (lower === "en proceso") return "En proceso";
  return "Pendiente";
};

const GRUPOS = {
  1: { label: "Grupo 1", supervisor: "Jorge Rosas" },
  2: { label: "Grupo 2", supervisor: "Guillermo Bustos" },
  3: { label: "Grupo 3", supervisor: "Carlos Chumiento" },
  4: { label: "Grupo 4", supervisor: "Brandan Alejandro" },
  5: { label: "Grupo 5", supervisor: "Elio Rojas" },
  6: { label: "Berdina", supervisor: "Kevin" },
  7: { label: "San Pablo", supervisor: "Victor" },
  8: { label: "En desuso", supervisor: "" },
};

const bloque = "bg-white p-3 rounded-3 border mb-3 shadow-sm";

// La ficha de una tarea de la Manitou (16/12/2026): el detalle de reparación
// que se carga en Reparaciones San Pablo, con lo hecho, las notas y los
// repuestos.
function FichaManitou({ t }) {
  const color = t.avance >= 100 ? "#15803d" : t.avance > 0 ? "#b45309" : "#b91c1c";
  return (
    <div>
      <div className={bloque}>
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 border-bottom pb-2 mb-3">
          <div>
            <h5 className="fw-bold text-dark mb-0">{t.item}</h5>
            <span className="text-muted small">Primera reparación cargada el {formatF(t.fecha)}</span>
          </div>
          <span className="badge px-2.5 py-1 fw-semibold" style={{ backgroundColor: "#f8fafc", color, border: `1px solid ${color}` }}>
            Avance {t.avance}%
          </span>
        </div>
        <Row className="g-2 small text-secondary">
          <Col md={4}>
            <span className="fw-semibold text-dark d-block">Categoría:</span>
            <span>{t.parte}</span>
          </Col>
          <Col md={4}>
            <span className="fw-semibold text-dark d-block">Taller / Lugar:</span>
            <span>Reparaciones San Pablo › Manitous</span>
          </Col>
          <Col md={4}>
            <span className="fw-semibold text-dark d-block">Cosecha:</span>
            <span>{t.cosecha}</span>
          </Col>
        </Row>
        {t.descripcion && (
          <p className="text-secondary small mb-0 mt-2" style={{ whiteSpace: "pre-wrap" }}>
            {t.descripcion}
          </p>
        )}
      </div>

      <div className={bloque}>
        <h6 className="fw-bold text-dark mb-2 small">
          <i className="bi bi-tools me-1.5 text-success"></i>Detalle de reparación
        </h6>
        <div className="table-responsive rounded-3 border">
          <Table size="sm" className="mb-0 align-middle" style={{ fontSize: "0.8rem" }}>
            <thead className="table-light">
              <tr>
                <th style={{ width: "90px" }} className="text-center">Cargada</th>
                <th>Trabajo</th>
                <th style={{ width: "90px" }} className="text-center">Realizado</th>
              </tr>
            </thead>
            <tbody>
              {t.reparaciones.map((r) => (
                <tr key={r._id}>
                  <td className="text-center">{formatF(r.fecha)}</td>
                  <td>
                    <div className="fw-semibold" style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                      {r.detalle || "—"}
                    </div>
                    {r.notas && (
                      <div className="text-secondary" style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                        {r.notas}
                      </div>
                    )}
                  </td>
                  <td className="text-center">
                    {r.realizado ? (
                      <i className="bi bi-check-circle-fill text-success"></i>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      </div>

      {t.repuestosManitou.length > 0 && (
        <div className={bloque}>
          <h6 className="fw-bold text-dark mb-2 small">
            <i className="bi bi-box-seam me-1.5 text-warning"></i>Repuestos
          </h6>
          <div className="table-responsive rounded-3 border">
            <Table size="sm" className="mb-0 text-center align-middle" style={{ fontSize: "0.8rem" }}>
              <thead className="table-light">
                <tr>
                  <th className="text-start">Repuesto</th>
                  <th>Cant.</th>
                  <th>Pedido</th>
                </tr>
              </thead>
              <tbody>
                {t.repuestosManitou.map((r, i) => (
                  <tr key={i}>
                    <td className="text-start fw-semibold">{r.nombre_repuesto}</td>
                    <td>
                      {r.cant} {r.unidad}
                    </td>
                    <td>{r.pedido ? `N° ${r.nro_pedido ?? "—"}` : "Sin pedir"}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        </div>
      )}

      {t.observaciones && (
        <div className="bg-white p-3 rounded-3 border shadow-sm">
          <h6 className="fw-bold text-dark mb-1 small">
            <i className="bi bi-chat-text me-1.5 text-secondary"></i>Observaciones
          </h6>
          <p className="text-secondary small mb-0" style={{ whiteSpace: "pre-wrap" }}>
            {t.observaciones}
          </p>
        </div>
      )}
    </div>
  );
}

function HistorialTractor() {
  // Ver sin editar (tabla de Roles): el borrar queda a la vista pero
  // deshabilitado.
  const { puede } = usePermisos();
  const navigate = useNavigate();
  const { grupoId, tractorId } = useParams();
  // Una máquina en desuso es solo consulta: ni borrar ni ir al menú del tractor.
  const consulta = Number(grupoId) === 8;
  const sinEditar = consulta || !puede("tractores.historial", "editar");
  const { state } = useLocation();

  const [tractor, setTractor] = useState(null);
  const [trabajos, setTrabajos] = useState([]);
  const [cargando, setCargando] = useState(true);
  // Si figura en la lista de parados del back (trabajo abierto con máquina
  // parada, o Manitou en reparación en San Pablo).
  const [enListaParados, setEnListaParados] = useState(false);

  // Filtros
  const [busqueda, setBusqueda] = useState("");
  const [filtroCategoria, setFiltroCategoria] = useState("Todas");
  const opcionesCategoria = useMemo(() => opcionesFiltroCategoria(trabajos), [trabajos]);
  // Abre sin filtrar por estado (16/12/2026, pedido del usuario).
  const [filtroEstado, setFiltroEstado] = useState("Todas"); // 'Pendientes / En proceso' | 'Todas' | 'Terminada' | 'En proceso' | 'Pendiente'
  const [filtroTaller, setFiltroTaller] = useState("Todos"); // 'Todos' | 'Taller Propio' | 'Tercero'
  const [filtroSoloParadas, setFiltroSoloParadas] = useState(Boolean(state?.soloParadas || state?.maquinaParada));

  // Modal de Detalle
  const [trabajoSeleccionado, setTrabajoSeleccionado] = useState(null);
  const [showModal, setShowModal] = useState(false);

  const cargarDatos = () => {
    setCargando(true);
    Promise.all([
      fetch(`/api/tractores/${tractorId}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch(`/api/trabajos-tractor/tractor/${tractorId}`).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      // Si es una Manitou, también lo de Reparaciones San Pablo, de todas
      // las cosechas (16/12/2026).
      fetch(`/api/trabajos-tractor/tractor/${tractorId}/manitou`).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      // Parada también si es una Manitou en reparación en San Pablo (16/12/2026).
      fetch("/api/trabajos-tractor/parados/ids").then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ]).then(([trac, trabs, manitou, parados]) => {
      if (trac) setTractor(trac);
      setEnListaParados(Array.isArray(parados) && parados.includes(String(tractorId)));
      const todos = [
        ...(Array.isArray(trabs) ? trabs : []),
        ...(Array.isArray(manitou) ? manitou.map(desdeManitou) : []),
      ];
      const dia = (t) => String(t.fecha || "").slice(0, 10);
      todos.sort((a, b) => dia(b).localeCompare(dia(a)));
      setTrabajos(todos);
      setCargando(false);
    });
  };

  useEffect(() => {
    cargarDatos();
  }, [tractorId]);

  const rawCC = tractor?.cc || state?.cc || "CC —";
  const cleanCC = String(rawCC).replace(/^cc\s*/i, "").trim();
  const descripcion = tractor?.descripcion || state?.descripcion || "";
  const infoGrupo = GRUPOS[grupoId] || { label: state?.grupoLabel || `Grupo ${grupoId}`, supervisor: "—" };

  // Estado Parada vs Activa
  // Una en desuso nunca figura parada: no se pinta de rojo.
  const estaParada = useMemo(() => {
    if (consulta) return false;
    return (
      enListaParados ||
      trabajos.some((t) => t.maquinaParada && estadoNormalizado(t.estado) !== "Terminada")
    );
  }, [trabajos, consulta, enListaParados]);

  // Filtrado de Trabajos
  const trabajosFiltrados = useMemo(() => {
    return trabajos.filter((t) => {
      // Filtro por Estado
      if (filtroEstado === "Pendientes / En proceso" || filtroEstado === "Pendiente / En proceso") {
        const est = estadoNormalizado(t.estado);
        if (est !== "Pendiente" && est !== "En proceso") return false;
      } else if (filtroEstado !== "Todas") {
        const est = estadoNormalizado(t.estado);
        if (filtroEstado !== est) return false;
      }

      // Filtro por Categoría
      if (filtroCategoria !== "Todas") {
        const parte = t.parte || "Otros";
        if (parte !== filtroCategoria) return false;
      }

      // Filtro por Taller
      if (filtroTaller !== "Todos") {
        if (filtroTaller === "Taller Propio" && t.taller === "Tercero") return false;
        if (filtroTaller === "Tercero" && t.taller !== "Tercero") return false;
      }

      // Buscador por texto
      if (busqueda.trim()) {
        const q = busqueda.toLowerCase().trim();
        const enDiag = (t.diagnostico || "").toLowerCase().includes(q);
        const enRep = (t.reparacion || "").toLowerCase().includes(q);
        const enDesc = (t.descripcion || "").toLowerCase().includes(q);
        const enResp = (t.responsable || "").toLowerCase().includes(q);
        const enTaller = (t.nombreTaller || "").toLowerCase().includes(q);
        const enParte = (t.parte || "").toLowerCase().includes(q);
        const enRepuestos = (t.repuestos || []).some((r) =>
          (r.repuesto || "").toLowerCase().includes(q) || (r.proveedor || "").toLowerCase().includes(q)
        );
        const enManitou =
          detalleManitou(t).toLowerCase().includes(q) ||
          (t.repuestosManitou || []).some((r) => (r.nombre_repuesto || "").toLowerCase().includes(q));
        if (!enDiag && !enRep && !enDesc && !enResp && !enTaller && !enParte && !enRepuestos && !enManitou) {
          return false;
        }
      }

      return true;
    });
  }, [trabajos, filtroEstado, filtroCategoria, filtroTaller, busqueda]);

  const abrirDetalle = (t) => {
    setTrabajoSeleccionado(t);
    setShowModal(true);
  };

  // Eliminar trabajo
  const handleEliminarTrabajo = async (trabajoId) => {
    const result = await Swal.fire({
      title: "¿Eliminar registro?",
      text: "Esta acción no se puede deshacer.",
      icon: "warning",
      width: "320px",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      cancelButtonColor: "#64748b",
      confirmButtonText: "Sí, borrar",
      cancelButtonText: "Cancelar",
    });

    if (!result.isConfirmed) return;

    try {
      const res = await fetch(`/api/trabajos-tractor/${trabajoId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        Swal.fire({
          icon: "success",
          title: "Registro eliminado",
          width: "300px",
          timer: 1400,
          showConfirmButton: false,
        });
        cargarDatos();
      } else {
        Swal.fire({
          icon: "error",
          title: "Error",
          text: "No se pudo eliminar el registro.",
          width: "300px",
          confirmButtonColor: "#1e293b",
        });
      }
    } catch {
      Swal.fire({
        icon: "error",
        title: "Error",
        text: "Error de conexión con el servidor.",
        width: "300px",
        confirmButtonColor: "#1e293b",
      });
    }
  };

  // Exportar Excel
  const exportarExcel = async () => {
    const wb = await nuevoWorkbook();
    const ws = wb.addWorksheet("Historial Reparaciones");

    const titulo = `HISTORIAL DE REPARACIONES - TRACTOR CC ${cleanCC} ${descripcion ? `(${descripcion})` : ""}`;
    const fechaHoy = formatF(new Date().toISOString());

    const columnas = [
      "Fecha",
      "Momento",
      "Horómetro",
      "Categoría",
      "Diagnóstico",
      "Reparación",
      "Estado",
      "Taller",
      "Responsable",
      "Repuestos Utilizados",
      "Observaciones",
    ];

    ws.mergeCells(1, 1, 1, columnas.length);
    const celdaTitulo = ws.getCell("A1");
    celdaTitulo.value = titulo;
    celdaTitulo.font = { bold: true, size: 14, color: { argb: "FF000000" } };
    celdaTitulo.alignment = { horizontal: "center", vertical: "middle" };
    ws.getRow(1).height = 28;

    ws.mergeCells(2, 1, 2, 4);
    const celdaFecha = ws.getCell("A2");
    celdaFecha.value = `Fecha: ${fechaHoy}`;
    celdaFecha.font = { bold: true, size: 11, color: { argb: "FF000000" } };
    celdaFecha.alignment = { horizontal: "left", vertical: "middle" };
    ws.getRow(2).height = 18;

    ws.addRow([]);

    const filaEnc = ws.addRow(columnas);
    filaEnc.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF334155" } };
      cell.border = {
        top: { style: "thin", color: { argb: "FFA0A0A0" } },
        left: { style: "thin", color: { argb: "FFA0A0A0" } },
        bottom: { style: "medium", color: { argb: "FF808080" } },
        right: { style: "thin", color: { argb: "FFA0A0A0" } },
      };
    });
    ws.getRow(4).height = 20;

    const zebraFill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };

    trabajosFiltrados.forEach((t, idx) => {
      const repList = t.manitou
        ? t.repuestosManitou.map((r) => `${r.nombre_repuesto} (x${r.cant} ${r.unidad || ""})`.replace(" )", ")")).join(", ")
        : (t.repuestos || [])
            .map((r) => `${r.repuesto || "Repuesto"} (x${r.cantidad || 1}) - ${pesos(r.precio)}`)
            .join(", ");

      const tallerStr = t.manitou
        ? `Reparaciones San Pablo (cosecha ${t.cosecha})`
        : t.taller === "Tercero"
        ? `Tercero: ${t.nombreTaller || "Externo"}`
        : t.taller || "Taller Propio";

      const fila = ws.addRow([
        formatF(t.fecha),
        momentoDe(t),
        t.horometro ? `${t.horometro} hs` : "-",
        t.parte || "Mecánica general",
        t.diagnostico || t.descripcion || "-",
        (t.manitou ? detalleManitou(t) : t.reparacion || t.descripcion) || "-",
        estadoNormalizado(t.estado),
        tallerStr,
        t.responsable || "-",
        repList || "-",
        t.observaciones || "-",
      ]);

      const esParadaFila = !consulta && Boolean(t.maquinaParada || estaParada);

      if (esParadaFila) {
        fila.eachCell((cell) => {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEE2E2" } };
        });
      } else if (idx % 2 === 1) {
        fila.eachCell((cell) => {
          cell.fill = zebraFill;
        });
      }

      fila.eachCell((cell) => {
        cell.border = {
          top: { style: "thin", color: { argb: "FFE2E8F0" } },
          left: { style: "thin", color: { argb: "FFE2E8F0" } },
          bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
          right: { style: "thin", color: { argb: "FFE2E8F0" } },
        };
        cell.alignment = { vertical: "middle" };
      });
    });

    ws.columns = [
      { width: 14 }, // Fecha
      { width: 24 }, // Momento
      { width: 14 }, // Horómetro
      { width: 22 }, // Categoría
      { width: 35 }, // Diagnóstico
      { width: 35 }, // Reparación
      { width: 14 }, // Estado
      { width: 24 }, // Taller
      { width: 20 }, // Responsable
      { width: 35 }, // Repuestos
      { width: 30 }, // Observaciones
    ];

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Historial_Reparaciones_Tractor_CC_${cleanCC}_${fechaHoy.replace(/\//g, "-")}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        backgroundColor: "#f8f9fa",
        minHeight: "100%",
        overflowY: "auto",
      }}
    >
      {/* Barra de Cabecera Institucional */}
      <div
        className="d-flex align-items-center justify-content-between px-4 py-2 border-bottom shadow-sm flex-shrink-0"
        style={{ backgroundColor: "#1e293b", color: "#fff", height: "54px", position: "relative" }}
      >
        <LogoNavbar />
        <div className="d-flex align-items-center gap-3">
          <div
            className="rounded-3 d-flex align-items-center justify-content-center me-1"
            style={{
              width: "34px",
              height: "34px",
              backgroundColor: "#3b82f6",
              color: "#fff",
              fontSize: "1.15rem",
              boxShadow: "0 2px 8px rgba(59, 130, 246, 0.3)",
            }}
          >
            <i className="bi bi-clock-history"></i>
          </div>
          <div className="d-flex align-items-center gap-2">
            <span className="text-white fs-6">Historial</span>
            <span className="text-light opacity-75 small">•</span>
            <span
              className="badge px-3 py-1 fw-bold text-white shadow-sm"
              style={{
                backgroundColor: "#0f172a",
                border: "1px solid #475569",
                fontSize: "0.92rem",
                letterSpacing: "0.5px",
                borderRadius: "8px",
              }}
            >
              CC {cleanCC}
            </span>
            <span className="text-light opacity-75 small">• {infoGrupo.label}</span>
            {descripcion && <span className="text-light opacity-75 small">• {descripcion}</span>}
          </div>
        </div>

        {/* Botones de Navegación */}
        <div className="d-flex align-items-center gap-2">
          <button
            onClick={() => navigate(-1)}
            className="btn btn-sm btn-outline-light d-flex align-items-center gap-1.5 rounded-3 px-3 py-1"
            style={{ fontSize: "0.82rem" }}
          >
            <i className="bi bi-arrow-left"></i>
            <span>Volver</span>
          </button>
          <button
            onClick={() => navigate(`/tractores/grupo/${grupoId}/reparaciones/${tractorId}`)}
            className={`btn btn-sm btn-outline-light ${consulta ? "d-none" : "d-flex"} align-items-center gap-2 rounded-3 px-3 py-1`}
            style={{ fontSize: "0.82rem" }}
          >
            <TractorIcon size="1.05rem" color="#fff" />
            <span>Menú Tractor</span>
          </button>
          <button
            onClick={() => navigate(`/tractores/grupo/${grupoId}`)}
            className="btn btn-sm btn-outline-light d-flex align-items-center gap-2 rounded-3 px-3 py-1"
            style={{ fontSize: "0.82rem" }}
          >
            <i className="bi bi-grid-fill"></i>
            <span>{infoGrupo.label}</span>
          </button>
          <button
            onClick={() => navigate("/")}
            className="btn btn-sm btn-light text-dark d-flex align-items-center gap-1.5 rounded-3 px-3 py-1"
            style={{ fontSize: "0.82rem" }}
          >
            <i className="bi bi-house-door-fill"></i>
            <span>General</span>
          </button>

          {/* Quién está logueado: a la vista en toda la sección, igual que en
              Compras y Producción. La sesión es del proyecto entero. */}
          <span style={{ width: "1px", height: "24px", backgroundColor: "rgba(255,255,255,0.22)" }} />
          <SesionUsuario mostrarRol />
        </div>
      </div>

      {/* Cartel / Banner de Estado del Tractor Centrado en la Página */}
      {/* La en desuso lleva su cartel gris con dónde está guardada. */}
      {consulta ? (
        <div
          className="px-4 py-2 border-bottom flex-shrink-0 d-flex align-items-center justify-content-center gap-3"
          style={{ backgroundColor: "#f1f5f9", borderColor: "#cbd5e1" }}
        >
          <span className="fw-bold d-flex align-items-center gap-2" style={{ color: "#475569", fontSize: "0.88rem", letterSpacing: "0.3px" }}>
            <i className="bi bi-archive-fill" style={{ fontSize: "1.05rem" }}></i>
            EN DESUSO
          </span>
          <span className="d-flex align-items-center gap-1" style={{ color: "#334155", fontSize: "0.84rem" }}>
            <i className="bi bi-geo-alt-fill"></i>
            {tractor?.ubicacion || "Sin ubicación cargada"}
          </span>
        </div>
      ) : (
      <div
        className="px-4 py-2 border-bottom flex-shrink-0 d-flex align-items-center justify-content-center"
        style={{
          backgroundColor: estaParada ? "#fef2f2" : "#f0fdf4",
          borderColor: estaParada ? "#fecaca" : "#bbf7d0",
        }}
      >
        <div className="d-flex align-items-center gap-2">
          <i
            className={`bi ${estaParada ? "bi-exclamation-octagon-fill text-danger" : "bi-check-circle-fill text-success"}`}
            style={{ fontSize: "1.05rem" }}
          ></i>
          <span
            className="fw-bold"
            style={{
              color: estaParada ? "#991b1b" : "#166534",
              fontSize: "0.88rem",
              letterSpacing: "0.3px",
            }}
          >
            {estaParada ? "UNIDAD PARADA" : "UNIDAD ACTIVA / EN SERVICIO"}
          </span>
        </div>
      </div>
      )}

      {/* Tarjeta, filtros y tabla comparten el ancho: más angosto que la
          pantalla, centrado, para que la tabla no se estire de más. */}
      <Container fluid className="px-4 py-3" style={{ maxWidth: "1300px", margin: "0 auto" }}>
        {/* Arriba, solo el Excel a la derecha: el recuadro de tareas
            pendientes se sacó el 16/12/2026. */}
        <div className="d-flex align-items-center justify-content-end mb-3">
          {/* Botón Excel Arriba a la Derecha */}
          <div className="d-flex align-items-center gap-2">
            {/* Los informes de mantenimiento del tractor (20/12/2026). */}
            <BotonInformesCC tipo="tractor" unidad={tractorId} nombre={`CC ${tractor?.cc ?? ""}`} />
            <Button
              variant="success"
              size="sm"
              onClick={exportarExcel}
              disabled={trabajosFiltrados.length === 0}
              className="d-inline-flex align-items-center gap-1.5 rounded-3 px-3 py-1.5 shadow-sm"
              style={{ fontSize: "0.82rem", backgroundColor: "#15803d", borderColor: "#15803d" }}
              title="Exportar a Excel"
            >
              <i className="bi bi-file-earmark-excel-fill"></i>
              <span>Excel</span>
            </Button>
          </div>
        </div>

        {/* Barra de Filtros */}
        <Card
          className="shadow-sm border-0 rounded-3 px-3 py-2 bg-white"
          style={{ marginBottom: "18px" }}
        >
          <div className="d-flex align-items-center justify-content-between w-100 flex-nowrap gap-3">
            {/* Buscador de Texto */}
            <div style={{ width: "310px" }}>
              <div className="input-group input-group-sm">
                <span
                  className="input-group-text bg-light border-end-0 text-muted"
                  style={{ padding: "3px 9px", height: "32px" }}
                >
                  <i className="bi bi-search" style={{ fontSize: "0.8rem" }}></i>
                </span>
                <Form.Control
                  type="text"
                  placeholder="Buscar falla, repuesto, taller..."
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  className={`border-start-0 ps-0 ${busqueda ? "fw-bold filtro-activo" : ""}`}
                  style={{
                    fontSize: "0.82rem",
                    height: "32px",
                    padding: "3px 8px",
                    color: busqueda ? "#dc2626" : "#1e293b",
                    fontWeight: busqueda ? "700" : "normal",
                  }}
                />
                {busqueda && (
                  <button
                    className="btn btn-outline-secondary border-start-0 d-flex align-items-center justify-content-center"
                    type="button"
                    onClick={() => setBusqueda("")}
                    title="Limpiar búsqueda"
                    style={{ padding: "0 7px", height: "32px" }}
                  >
                    <i className="bi bi-x" style={{ fontSize: "0.9rem" }}></i>
                  </button>
                )}
              </div>
            </div>

            {/* Filtro por Categoría */}
            <div className="d-flex align-items-center gap-2">
              <span
                className="fw-bold text-dark small flex-shrink-0"
                style={{ fontSize: "0.8rem", letterSpacing: "0.1px" }}
              >
                Categoría:
              </span>
              <div className="input-group input-group-sm" style={{ width: "205px" }}>
                <Form.Select
                  size="sm"
                  value={filtroCategoria}
                  onChange={(e) => setFiltroCategoria(e.target.value)}
                  className={`rounded-3 ${filtroCategoria !== "Todas" ? "rounded-end-0 border-end-0 fw-bold filtro-activo" : ""}`}
                  style={{
                    fontSize: "0.82rem",
                    height: "32px",
                    padding: "3px 24px 3px 8px",
                    color: filtroCategoria !== "Todas" ? "#dc2626" : "#1e293b",
                    fontWeight: filtroCategoria !== "Todas" ? "700" : "normal",
                  }}
                >
                  {opcionesCategoria.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </Form.Select>
                {filtroCategoria !== "Todas" && (
                  <button
                    className="btn btn-outline-secondary border-start-0 d-flex align-items-center justify-content-center"
                    type="button"
                    onClick={() => setFiltroCategoria("Todas")}
                    title="Limpiar filtro categoría"
                    style={{ padding: "0 6px", height: "32px" }}
                  >
                    <i className="bi bi-x" style={{ fontSize: "0.9rem" }}></i>
                  </button>
                )}
              </div>
            </div>

            {/* Filtro por Taller */}
            <div className="d-flex align-items-center gap-2">
              <span
                className="fw-bold text-dark small flex-shrink-0"
                style={{ fontSize: "0.8rem", letterSpacing: "0.1px" }}
              >
                Taller:
              </span>
              <div className="input-group input-group-sm" style={{ width: "170px" }}>
                <Form.Select
                  size="sm"
                  value={filtroTaller}
                  onChange={(e) => setFiltroTaller(e.target.value)}
                  className={`rounded-3 ${filtroTaller !== "Todos" ? "rounded-end-0 border-end-0 fw-bold filtro-activo" : ""}`}
                  style={{
                    fontSize: "0.82rem",
                    height: "32px",
                    padding: "3px 24px 3px 8px",
                    color: filtroTaller !== "Todos" ? "#dc2626" : "#1e293b",
                    fontWeight: filtroTaller !== "Todos" ? "700" : "normal",
                  }}
                >
                  <option value="Todos">Todos</option>
                  <option value="Taller Propio">Taller Propio</option>
                  <option value="Tercero">Tercero</option>
                </Form.Select>
                {filtroTaller !== "Todos" && (
                  <button
                    className="btn btn-outline-secondary border-start-0 d-flex align-items-center justify-content-center"
                    type="button"
                    onClick={() => setFiltroTaller("Todos")}
                    title="Limpiar filtro taller"
                    style={{ padding: "0 6px", height: "32px" }}
                  >
                    <i className="bi bi-x" style={{ fontSize: "0.9rem" }}></i>
                  </button>
                )}
              </div>
            </div>

            {/* Filtro por Estado */}
            <div className="d-flex align-items-center gap-2">
              <span
                className="fw-bold text-dark small flex-shrink-0"
                style={{ fontSize: "0.8rem", letterSpacing: "0.1px" }}
              >
                Estado:
              </span>
              <div className="input-group input-group-sm" style={{ width: "205px" }}>
                <Form.Select
                  size="sm"
                  value={filtroEstado}
                  onChange={(e) => setFiltroEstado(e.target.value)}
                  className={`rounded-3 ${filtroEstado !== "Todas" ? "rounded-end-0 border-end-0 fw-bold filtro-activo" : ""}`}
                  style={{
                    fontSize: "0.82rem",
                    height: "32px",
                    padding: "3px 24px 3px 8px",
                    color: filtroEstado !== "Todas" ? "#dc2626" : "#1e293b",
                    fontWeight: filtroEstado !== "Todas" ? "700" : "normal",
                  }}
                >
                  <option value="Pendientes / En proceso">Pendientes / En proceso</option>
                  <option value="Todas">Todas</option>
                  <option value="Pendiente">Pendiente</option>
                  <option value="En proceso">En proceso</option>
                  <option value="Terminada">Terminada</option>
                </Form.Select>
                {filtroEstado !== "Todas" && (
                  <button
                    className="btn btn-outline-secondary border-start-0 d-flex align-items-center justify-content-center"
                    type="button"
                    onClick={() => setFiltroEstado("Todas")}
                    title="Limpiar filtro estado"
                    style={{ padding: "0 6px", height: "32px" }}
                  >
                    <i className="bi bi-x" style={{ fontSize: "0.9rem" }}></i>
                  </button>
                )}
              </div>
            </div>
          </div>
        </Card>

        {/* Tabla con el formato común del proyecto (clase .tabla-informe), el
            mismo que la Planilla General de Reparaciones de Tractores:
            encabezado verde, letra chica y filas finas. Las filas de una
            unidad parada van en rojo con la clase global tr-parada, que le
            gana al fondo de la tabla. */}
        <div
          className="shadow-sm bg-white"
          style={{
            borderRadius: "10px",
            border: "1px solid #cbd5e1",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              maxHeight: "calc(100vh - 310px)",
              minHeight: "260px",
              overflowY: "auto",
              overflowX: "auto",
            }}
          >
            <table className="tabla-informe align-middle mb-0" style={{ fontSize: "0.7rem", width: "100%" }}>
              <thead
                style={{
                  position: "sticky",
                  top: 0,
                  zIndex: 2,
                  backgroundColor: "#1b4332",
                  color: "#fff",
                }}
              >
                <tr className="fw-normal align-middle">
                  {[
                    { h: "Fecha", w: "90px" },
                    { h: "Momento", w: "140px" },
                    { h: "Categoría", w: "160px" },
                    { h: "Diagnóstico", min: "300px" },
                    { h: "Detalle", w: "80px" },
                  ].map(({ h, w, min }) => (
                    <th
                      key={h}
                      style={{
                        width: w,
                        minWidth: min,
                        backgroundColor: "#1b4332",
                        color: "#fff",
                        padding: "3px 5px",
                        fontSize: "0.66rem",
                        fontWeight: 600,
                        textAlign: "center",
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {cargando ? (
                  <tr>
                    <td colSpan={5} className="text-center py-4 text-muted">
                      <div className="spinner-border spinner-border-sm text-primary me-2" role="status"></div>
                      Cargando historial de reparaciones...
                    </td>
                  </tr>
                ) : trabajosFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-4 text-muted">
                      <i className="bi bi-inbox fs-2 d-block mb-2 text-secondary opacity-50"></i>
                      {busqueda ||
                      filtroCategoria !== "Todas" ||
                      filtroEstado !== "Todas" ||
                      filtroTaller !== "Todos"
                        ? "No se encontraron reparaciones con los filtros seleccionados."
                        : "Esta unidad no tiene reparaciones registradas en el historial."}
                    </td>
                  </tr>
                ) : (
                  trabajosFiltrados.map((t) => {
                    const estiloCat = CATEGORIA_COLORES[t.parte] || CATEGORIA_COLORES["Otros"];
                    const esParadaFila = !consulta && Boolean(t.maquinaParada || estaParada);

                    return (
                      <tr key={t._id} className={esParadaFila ? "tr-parada" : ""}>
                        {/* Fecha */}
                        <td className="fw-semibold text-dark text-center" style={{ padding: "2px 5px" }}>
                          {formatF(t.fecha)}
                        </td>

                        {/* Momento: reparación anual o cosecha */}
                        <td
                          className="text-center text-dark"
                          style={{ padding: "2px 5px" }}
                          title={t.manitou ? "Cargada en Reparaciones San Pablo › Manitous" : "Cargada en la tarjeta de reparaciones"}
                        >
                          {momentoDe(t)}
                        </td>

                        {/* Categoría */}
                        <td className="text-center" style={{ padding: "2px 5px" }}>
                          <span
                            className="badge fw-medium px-2 py-0.5"
                            style={{
                              backgroundColor: estiloCat.bg,
                              color: estiloCat.text,
                              border: `1px solid ${estiloCat.border}`,
                              fontSize: "0.68rem",
                              borderRadius: "5px",
                            }}
                          >
                            {t.parte || "Mecánica general"}
                          </span>
                        </td>

                        {/* Diagnóstico */}
                        <td style={{ padding: "2px 5px" }}>
                          <div className="d-flex align-items-center gap-1" style={{ minWidth: 0 }}>
                            <span
                              className="fw-medium text-dark text-truncate"
                              style={{ maxWidth: "520px" }}
                              title={t.diagnostico || t.descripcion || "—"}
                            >
                              {t.diagnostico || t.descripcion || "—"}
                            </span>
                            {!consulta && t.maquinaParada && (
                              <span
                                className="badge bg-danger-subtle text-danger border border-danger-subtle px-1 py-0 flex-shrink-0"
                                style={{ fontSize: "0.64rem" }}
                              >
                                <i className="bi bi-exclamation-triangle-fill me-1"></i>Parada
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Detalle: abre la ficha */}
                        <td className="text-center" style={{ padding: "2px 4px" }}>
                          <Button
                            variant="outline-dark"
                            size="sm"
                            className="py-0 px-2 d-inline-flex align-items-center gap-1 rounded-2"
                            style={{ fontSize: "0.68rem", height: "22px" }}
                            onClick={() => abrirDetalle(t)}
                          >
                            <i className="bi bi-eye"></i>Ver
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </Container>

      {/* Modal de Detalle Completo de la Reparación */}
      <Modal
        show={showModal}
        onHide={() => setShowModal(false)}
        size="lg"
        centered
        dialogClassName="rounded-4 overflow-hidden"
      >
        <Modal.Header
          closeButton
          closeVariant="white"
          data-bs-theme="dark"
          style={{ backgroundColor: "#1e293b", color: "#fff" }}
        >
          <Modal.Title className="fs-6 fw-semibold d-flex align-items-center gap-2">
            <i className="bi bi-file-earmark-text"></i>
            <span>Ficha de Reparación — Tractor CC {cleanCC}</span>
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-4" style={{ backgroundColor: "#f8fafc" }}>
          {trabajoSeleccionado?.manitou && <FichaManitou t={trabajoSeleccionado} />}
          {trabajoSeleccionado && !trabajoSeleccionado.manitou && (
            <div>
              {/* Bloque Superior de Información */}
              <div className="bg-white p-3 rounded-3 border mb-3 shadow-sm">
                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 border-bottom pb-2 mb-3">
                  <div>
                    <h5 className="fw-bold text-dark mb-0">
                      {trabajoSeleccionado.reparacion || trabajoSeleccionado.diagnostico || "Reparación sin título"}
                    </h5>
                    <span className="text-muted small">
                      Reportada el {formatF(trabajoSeleccionado.fecha)}
                    </span>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <span
                      className="badge px-2.5 py-1 fw-semibold"
                      style={{
                        backgroundColor:
                          estadoNormalizado(trabajoSeleccionado.estado) === "Terminada"
                            ? "#dcfce7"
                            : estadoNormalizado(trabajoSeleccionado.estado) === "En proceso"
                            ? "#fef3c7"
                            : "#fee2e2",
                        color:
                          estadoNormalizado(trabajoSeleccionado.estado) === "Terminada"
                            ? "#15803d"
                            : estadoNormalizado(trabajoSeleccionado.estado) === "En proceso"
                            ? "#b45309"
                            : "#b91c1c",
                        border: "1px solid #cbd5e1",
                      }}
                    >
                      {estadoNormalizado(trabajoSeleccionado.estado)}
                    </span>
                    {trabajoSeleccionado.maquinaParada && (
                      <span className="badge bg-danger text-white px-2 py-1">
                        <i className="bi bi-exclamation-triangle-fill me-1"></i>Unidad Parada
                      </span>
                    )}
                  </div>
                </div>

                <Row className="g-2 small text-secondary">
                  <Col md={3}>
                    <span className="fw-semibold text-dark d-block">Categoría:</span>
                    <span>{trabajoSeleccionado.parte || "Mecánica general"}</span>
                  </Col>
                  <Col md={3}>
                    <span className="fw-semibold text-dark d-block">Taller / Lugar:</span>
                    <span>
                      {trabajoSeleccionado.taller === "Tercero"
                        ? `Tercero (${trabajoSeleccionado.nombreTaller || "Externo"})`
                        : "Taller Propio"}
                    </span>
                  </Col>
                  <Col md={3}>
                    <span className="fw-semibold text-dark d-block">Responsable:</span>
                    <span>{trabajoSeleccionado.responsable || "—"}</span>
                  </Col>
                  <Col md={3}>
                    <span className="fw-semibold text-dark d-block">Horómetro:</span>
                    <span>{trabajoSeleccionado.horometro ? `${trabajoSeleccionado.horometro} hs` : "—"}</span>
                  </Col>
                </Row>
              </div>

              {/* Diagnóstico */}
              <div className="bg-white p-3 rounded-3 border mb-3 shadow-sm">
                <h6 className="fw-bold text-dark mb-1 small">
                  <i className="bi bi-clipboard2-pulse me-1.5 text-primary"></i>Diagnóstico Técnico
                </h6>
                <p className="text-secondary small mb-0" style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                  {trabajoSeleccionado.diagnostico || trabajoSeleccionado.descripcion || "Sin diagnóstico registrado."}
                </p>
              </div>

              {/* Descripción de la Falla / Motivo Original (si difiere de diagnóstico y reparación) */}
              {trabajoSeleccionado.descripcion &&
                trabajoSeleccionado.descripcion.trim() !== (trabajoSeleccionado.diagnostico || "").trim() &&
                trabajoSeleccionado.descripcion.trim() !== (trabajoSeleccionado.reparacion || "").trim() && (
                  <div className="bg-white p-3 rounded-3 border mb-3 shadow-sm">
                    <h6 className="fw-bold text-dark mb-1 small">
                      <i className="bi bi-card-text me-1.5 text-primary"></i>Descripción de la Falla / Motivo Original
                    </h6>
                    <p className="text-secondary small mb-0" style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                      {trabajoSeleccionado.descripcion}
                    </p>
                  </div>
              )}

              {/* Reparaciones Realizadas / Avance */}
              <div className="bg-white p-3 rounded-3 border mb-3 shadow-sm">
                <h6 className="fw-bold text-dark mb-1 small">
                  <i className="bi bi-tools me-1.5 text-success"></i>Detalle de Reparación Realizada / Avance
                </h6>
                <p className="text-secondary small mb-0" style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                  {avanceDe(trabajoSeleccionado) || "Sin avance registrado."}
                </p>
              </div>

              {/* Repuestos */}
              <div className="bg-white p-3 rounded-3 border mb-3 shadow-sm">
                <h6 className="fw-bold text-dark mb-2 small d-flex justify-content-between align-items-center">
                  <span>
                    <i className="bi bi-box-seam me-1.5 text-warning"></i>Repuestos e Insumos Utilizados
                  </span>
                  <span className="text-muted fw-normal" style={{ fontSize: "0.78rem" }}>
                    {trabajoSeleccionado.repuestos?.length || 0} ítems
                  </span>
                </h6>
                {trabajoSeleccionado.repuestos && trabajoSeleccionado.repuestos.length > 0 ? (
                  <div className="table-responsive rounded-3 border">
                    <Table size="sm" className="mb-0 text-center align-middle" style={{ fontSize: "0.8rem" }}>
                      <thead className="table-light">
                        <tr>
                          <th className="text-start">Repuesto</th>
                          <th>Cant.</th>
                          <th>Precio Unit.</th>
                          <th>Subtotal</th>
                          <th>Proveedor</th>
                          <th>Estado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {trabajoSeleccionado.repuestos.map((r, rIdx) => {
                          const cant = Number(r.cantidad) || 1;
                          const prec = Number(r.precio) || 0;
                          return (
                            <tr key={rIdx}>
                              <td className="text-start fw-semibold">{r.repuesto || "Repuesto"}</td>
                              <td>{cant}</td>
                              <td>{pesos(prec)}</td>
                              <td className="fw-bold">{pesos(cant * prec)}</td>
                              <td>{r.proveedor || "—"}</td>
                              <td>
                                <span className="badge bg-secondary-subtle text-secondary border">
                                  {r.estado || "Pedido"}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </Table>
                  </div>
                ) : (
                  <p className="text-muted small mb-0 fst-italic">No se registraron repuestos para esta reparación.</p>
                )}
              </div>

              {/* Observaciones */}
              {trabajoSeleccionado.observaciones && (
                <div className="bg-white p-3 rounded-3 border shadow-sm">
                  <h6 className="fw-bold text-dark mb-1 small">
                    <i className="bi bi-chat-text me-1.5 text-secondary"></i>Observaciones / Notas
                  </h6>
                  <p className="text-secondary small mb-0" style={{ whiteSpace: "pre-wrap" }}>
                    {trabajoSeleccionado.observaciones}
                  </p>
                </div>
              )}
            </div>
          )}
        </Modal.Body>
        <Modal.Footer className="bg-light">
          {/* Borrar va acá desde que la tabla quedó en cuatro columnas
              (16/12/2026). Lo de la Manitou se borra en Reparaciones San Pablo. */}
          {trabajoSeleccionado && !trabajoSeleccionado.manitou && (
            <Button
              variant="outline-danger"
              size="sm"
              className="rounded-3 px-3 me-auto d-inline-flex align-items-center gap-1"
              onClick={() => {
                setShowModal(false);
                handleEliminarTrabajo(trabajoSeleccionado._id);
              }}
              disabled={sinEditar}
              title={sinEditar ? "Sin permiso para editar" : "Eliminar del historial"}
            >
              <i className="bi bi-trash3"></i>Eliminar
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => setShowModal(false)} className="rounded-3 px-3">
            Cerrar
          </Button>
        </Modal.Footer>
      </Modal>
    </div>
  );
}

export default HistorialTractor;
