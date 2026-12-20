import { useEffect, useRef, useState } from "react";
import { Button, Modal, Table } from "react-bootstrap";
import Swal from "sweetalert2";
import { api } from "../../services/api";
import { prepararSubida, subirArchivo } from "../../services/archivos";
import { usePermisos } from "../../context/permisos";
import { INFORMES, puedeAlguna } from "../../utils/informesMantenimiento";

/**
 * Los informes de mantenimiento de un CC (20/12/2026): la lista que se abre
 * desde su historial (tractores y camionetas) o tocando su tarjeta
 * (colectivos, que no tienen historial). El último primero; cada uno se abre
 * en otra pestaña. Con permiso se editan (el lápiz pone la fila en edición:
 * categoría y cambiar el archivo) y se borran. El padre lo monta al abrir.
 */
const COLOR = "#1e293b";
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
const input = { fontSize: "0.7rem", padding: "0 4px", height: "22px" };
// Solo el día, sin la hora (20/12/2026, pedido del usuario): dd/mm/aaaa.
const fechaHora = (iso) => new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });

// El link al archivo de un informe.
function LinkArchivo({ archivo }) {
  return (
    <a
      href={archivo?.url}
      target="_blank"
      rel="noopener noreferrer"
      className="d-inline-flex align-items-center gap-1 text-decoration-none"
      title="Abrir el informe"
    >
      <i className={archivo?.tipo === "image" ? "bi bi-image" : "bi bi-file-earmark-pdf-fill"}></i>
      <span>{archivo?.nombre || "Ver"}</span>
    </a>
  );
}

export default function ModalInformesCC({ onHide, tipo, unidad, nombre }) {
  const { puede } = usePermisos();
  const config = INFORMES[tipo];
  const puedeEditar = puedeAlguna(puede, config.borran);
  const [informes, setInformes] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);
  // La fila en edición: { id, categoria, archivo (File nuevo o null) }.
  const [edicion, setEdicion] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const elegir = useRef(null);

  useEffect(() => {
    let vigente = true;
    api
      .get(`/informes-mantenimiento?tipo=${tipo}&unidad=${unidad}`)
      .then((d) => vigente && setInformes(Array.isArray(d) ? d : []))
      .catch((err) => vigente && setError(err.message))
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [tipo, unidad]);

  // Con permiso, la firma de subida se pide al abrir, por si se cambia un archivo.
  useEffect(() => {
    if (puedeEditar) prepararSubida();
  }, [puedeEditar]);

  const empezar = (inf) => setEdicion({ id: inf._id, categoria: inf.categoria, archivo: null });

  const guardar = async (inf) => {
    if (!edicion || guardando) return;
    if (!edicion.categoria) {
      Swal.fire({ icon: "warning", title: "Faltan datos", text: "Completá la categoría.", width: "320px", confirmButtonColor: "#1e293b" });
      return;
    }
    const cambio = {};
    if (edicion.categoria !== inf.categoria) cambio.categoria = edicion.categoria;
    setGuardando(true);
    try {
      if (edicion.archivo) cambio.archivo = await subirArchivo(edicion.archivo, { achicar: true });
      if (Object.keys(cambio).length) {
        const nuevo = await api.put(`/informes-mantenimiento/${inf._id}`, cambio);
        setInformes((ant) => ant.map((i) => (i._id === inf._id ? nuevo : i)));
      }
      setEdicion(null);
      // El aviso sale siempre al guardar la edición (20/12/2026), también si
      // no se cambió nada, para que se vea que la fila quedó guardada.
      Swal.fire({
        icon: "success",
        title: "Informe actualizado",
        text: [inf.categoria !== edicion.categoria && `Categoría: ${edicion.categoria}`, edicion.archivo && `Archivo: ${edicion.archivo.name}`]
          .filter(Boolean)
          .join(" · ") || "Sin cambios",
        timer: 1500,
        showConfirmButton: false,
        width: "300px",
      });
    } catch (err) {
      Swal.fire({ icon: "error", title: "No se pudo guardar", text: err.message, width: "300px" });
    } finally {
      setGuardando(false);
    }
  };

  const borrar = async (inf) => {
    const { isConfirmed } = await Swal.fire({
      icon: "warning",
      title: "¿Borrar el informe?",
      text: "Esta acción no se puede deshacer.",
      width: "320px",
      showCancelButton: true,
      confirmButtonText: "Sí, borrar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
    });
    if (!isConfirmed) return;
    try {
      await api.delete(`/informes-mantenimiento/${inf._id}`);
      setInformes((ant) => ant.filter((i) => i._id !== inf._id));
      Swal.fire({ icon: "success", title: "Borrado", timer: 1500, showConfirmButton: false, width: "300px" });
    } catch (err) {
      Swal.fire({ icon: "error", title: "No se pudo borrar", text: err.message, width: "300px" });
    }
  };

  const columnas = puedeEditar ? 5 : 4;
  const boton = (icono, titulo, onClick, color, disabled = false) => (
    <Button size="sm" variant="link" className="p-0" style={{ color }} onClick={onClick} title={titulo} disabled={disabled}>
      <i className={icono}></i>
    </Button>
  );

  return (
    <Modal show onHide={guardando ? undefined : onHide} centered scrollable size="lg" contentClassName="border-0 shadow-lg rounded-4">
      <Modal.Header
        closeButton={!guardando}
        closeVariant="white"
        style={{
          backgroundColor: COLOR,
          color: "#fff",
          borderTopLeftRadius: "1rem",
          borderTopRightRadius: "1rem",
          borderBottom: "1px solid rgba(255,255,255,0.1)",
        }}
      >
        <Modal.Title className="fs-6 fw-normal d-flex align-items-center gap-2 text-white">
          <i className="bi bi-file-earmark-medical-fill"></i>
          <span>Informes de mantenimiento · {nombre}</span>
        </Modal.Title>
      </Modal.Header>
      <Modal.Body className="p-3">
        {/* El selector de archivo de la fila en edición. */}
        <input
          ref={elegir}
          type="file"
          accept="application/pdf,image/*"
          className="d-none"
          onChange={(e) => {
            const archivo = e.target.files?.[0] || null;
            e.target.value = "";
            if (archivo) setEdicion((ant) => (ant ? { ...ant, archivo } : ant));
          }}
        />
        <div className="rounded-3 bg-white" style={{ border: "1px solid #cbd5e1", overflowX: "auto" }}>
          <Table className="mb-0 tabla-informe" style={{ width: "100%" }}>
            <thead>
              <tr>
                <th style={{ ...th, width: "85px", textAlign: "center" }}>Fecha</th>
                <th style={{ ...th, width: "170px" }}>Categoría</th>
                <th style={th}>Informe</th>
                <th style={{ ...th, width: "140px" }}>Cargó</th>
                {puedeEditar && <th style={{ ...th, width: "60px" }}></th>}
              </tr>
            </thead>
            <tbody>
              {cargando || error || !informes.length ? (
                <tr>
                  <td colSpan={columnas} className="text-center text-muted py-4" style={td}>
                    {cargando ? "Cargando…" : error ? `No se pudo cargar: ${error}` : "No hay informes cargados"}
                  </td>
                </tr>
              ) : (
                informes.map((inf) => {
                  const enEdicion = edicion?.id === inf._id;
                  return (
                    <tr key={inf._id} className={enEdicion ? "fila-editando" : undefined}>
                      <td style={{ ...td, textAlign: "center" }}>{fechaHora(inf.createdAt)}</td>
                      <td style={td}>
                        {enEdicion ? (
                          <select
                            value={edicion.categoria}
                            onChange={(e) => setEdicion((ant) => ({ ...ant, categoria: e.target.value }))}
                            disabled={guardando}
                            className="form-select form-select-sm"
                            style={input}
                          >
                            {/* Si la categoría ya no está en la lista, igual se ofrece. */}
                            {/* Sin categoría (los de antes del 20/12/2026) arranca en "Elegí…". */}
                            {[...new Set([inf.categoria, ...config.categorias])].map((c) => (
                              <option key={c} value={c} disabled={!c}>
                                {c || "Elegí…"}
                              </option>
                            ))}
                          </select>
                        ) : (
                          inf.categoria || raya
                        )}
                      </td>
                      <td style={td}>
                        {enEdicion ? (
                          <div className="d-flex align-items-center gap-2">
                            <Button
                              size="sm"
                              variant="outline-secondary"
                              onClick={() => elegir.current?.click()}
                              disabled={guardando}
                              className="d-inline-flex align-items-center gap-1 py-0 px-2"
                              style={{ fontSize: "0.68rem", whiteSpace: "nowrap" }}
                            >
                              <i className="bi bi-paperclip"></i>
                              <span>Cambiar archivo</span>
                            </Button>
                            {edicion.archivo ? (
                              <span className="text-truncate" style={{ maxWidth: "180px" }} title={edicion.archivo.name}>
                                {edicion.archivo.name}
                              </span>
                            ) : (
                              <LinkArchivo archivo={inf.archivo} />
                            )}
                          </div>
                        ) : (
                          <LinkArchivo archivo={inf.archivo} />
                        )}
                      </td>
                      <td style={td}>{inf.cargadoPor || raya}</td>
                      {puedeEditar && (
                        <td style={{ ...td, textAlign: "center", whiteSpace: "nowrap" }}>
                          {enEdicion ? (
                            guardando ? (
                              <span className="spinner-border spinner-border-sm text-secondary" role="status"></span>
                            ) : (
                              <span className="d-inline-flex gap-2">
                                {boton("bi bi-check-lg", "Guardar", () => guardar(inf), "#15803d")}
                                {boton("bi bi-x-lg", "Cancelar", () => setEdicion(null), "#64748b")}
                              </span>
                            )
                          ) : (
                            <span className="d-inline-flex gap-2">
                              {boton("bi bi-pencil-fill", "Editar el informe", () => empezar(inf), "#1e293b", !!edicion)}
                              {boton("bi bi-trash3", "Borrar el informe", () => borrar(inf), "#dc2626", !!edicion)}
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </Table>
        </div>
      </Modal.Body>
    </Modal>
  );
}
