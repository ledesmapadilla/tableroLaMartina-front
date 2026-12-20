import { useEffect, useRef, useState } from "react";
import { Button, Modal, Table } from "react-bootstrap";
import Swal from "sweetalert2";
import { api } from "../../services/api";
import { useAuth } from "../../context/AuthContext";

/**
 * Requerimientos para cosecha (20/12/2026): el modal de la tarjeta del mismo
 * nombre en las tarjetas de una cosecha de Reparaciones San Pablo (primero fue
 * una página; el usuario lo pidió en modal). Una fila por equipo con Cantidad,
 * Fecha límite y Observaciones. Gerente y superadmin la editan con el botón
 * Editar; cada celda se guarda al salir. Las fechas son aparte de las fechas
 * límite de reparación de cada tarjeta.
 */

// Los equipos de la tabla, en el orden que pidió el usuario (20/12/2026); los
// ids son los del back (EQUIPOS_REQUERIMIENTO).
const EQUIPOS = [
  { id: "manitous", titulo: "Manitou" },
  { id: "tolvas", titulo: "Tolvas" },
  { id: "colectivos", titulo: "Colectivos" },
  { id: "escaleras", titulo: "Escaleras" },
  { id: "carros-porta-escaleras", titulo: "Carros porta escaleras" },
  { id: "carros-porta-bines", titulo: "Carros porta bines" },
  { id: "carros-porta-bolsones", titulo: "Carros porta bolsones" },
];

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
const input = { fontSize: "0.7rem", padding: "0 4px", height: "22px", border: "1px solid #e2e8f0" };

const fallo = (err) => Swal.fire({ icon: "error", title: "No se pudo guardar", text: err.message, width: "300px" });

// La cantidad: entero, cero o más; vacío la borra. Se guarda al salir o con Enter.
function Cantidad({ valor, onGuardar, deshabilitado }) {
  const [texto, setTexto] = useState(valor == null ? "" : String(valor));
  const guardar = () => {
    const limpio = texto.trim();
    const nuevo = limpio === "" ? null : Number(limpio);
    if (nuevo !== null && (!Number.isInteger(nuevo) || nuevo < 0)) {
      Swal.fire({ icon: "warning", title: "Cantidad inválida", text: "Va un número entero, cero o más.", width: "300px", confirmButtonColor: "#1e293b" });
      setTexto(valor == null ? "" : String(valor));
      return;
    }
    if (nuevo !== valor) onGuardar(nuevo);
  };
  return (
    <input
      value={texto}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={guardar}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      disabled={deshabilitado}
      title={deshabilitado ? "Sin permiso para editar" : undefined}
      inputMode="numeric"
      className="form-control form-control-sm text-center mx-auto"
      style={{ ...input, width: "60px" }}
    />
  );
}

// La fecha límite (aaaa-mm-dd): se guarda al salir, así no se graba a medio
// escribir el año; vacía la borra.
function FechaLimite({ valor, onGuardar, deshabilitado }) {
  const [texto, setTexto] = useState(valor);
  const guardar = () => {
    if (texto !== valor) onGuardar(texto || null);
  };
  return (
    <input
      type="date"
      value={texto}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={guardar}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      disabled={deshabilitado}
      title={deshabilitado ? "Sin permiso para editar" : undefined}
      className="form-control form-control-sm text-center mx-auto"
      style={{ ...input, width: "120px" }}
    />
  );
}

// Las observaciones: Enter guarda, Shift+Enter baja de renglón.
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
      style={{ ...input, height: undefined, padding: "1px 4px", minHeight: "22px", resize: "vertical" }}
    />
  );
}


// Lo que se ve fuera de la edición: el dato, o la raya gris si falta.
const raya = <span style={{ color: "#cbd5e1" }}>—</span>;
const fechaCorta = (iso) => (iso ? iso.split("-").reverse().join("/") : "");

// Editan solo gerente y superadmin (20/12/2026), lo mismo que pide el back.
const ROLES_EDITAN = ["gerente", "superadmin"];

const COLOR = "#134e4a";

export default function ModalRequerimientos({ show, onHide, cosecha }) {
  const { user } = useAuth();
  const puedeEditar = ROLES_EDITAN.includes(user?.rol);
  const [editando, setEditando] = useState(false);
  // El aviso de guardado sale una sola vez, al tocar Listo (20/12/2026): se
  // cuentan los cambios guardados mientras se edita y se espera a los que
  // siguen en camino (el último se manda al salir de la casilla, justo antes
  // del clic).
  const guardados = useRef(0);
  const pendientes = useRef([]);
  const terminar = async () => {
    setEditando(false);
    await Promise.allSettled(pendientes.current);
    pendientes.current = [];
    if (!guardados.current) return;
    guardados.current = 0;
    Swal.fire({ icon: "success", title: "Guardado", text: `Requerimientos para cosecha ${cosecha}`, timer: 1500, showConfirmButton: false, width: "300px" });
  };
  const [filas, setFilas] = useState({});
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);

  // Se trae cada vez que se abre (el padre lo monta al abrir), por si otro lo cambió.
  useEffect(() => {
    let vigente = true;
    api
      .get(`/ingresos-sanpablo/requerimientos?cosecha=${cosecha}`)
      .then((d) => vigente && setFilas(d && typeof d === "object" ? d : {}))
      .catch((err) => vigente && setError(err.message))
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [cosecha]);

  // Se ve enseguida y se guarda por detrás; si el back lo rechaza, avisa y
  // vuelve a lo que había.
  const guardar = (equipo, cambio) => {
    const antes = filas[equipo];
    setFilas((ant) => ({ ...ant, [equipo]: { ...ant[equipo], ...cambio } }));
    const pedido = api
      .put(`/ingresos-sanpablo/requerimientos/${equipo}`, { cosecha: Number(cosecha), ...cambio })
      .then((fila) => {
        setFilas((ant) => ({ ...ant, [equipo]: fila }));
        guardados.current += 1;
      })
      .catch((err) => {
        setFilas((ant) => ({ ...ant, [equipo]: antes }));
        fallo(err);
      });
    pendientes.current.push(pedido);
  };

  const editar = editando && puedeEditar;

  return (
    <Modal show={show} onHide={onHide} centered scrollable size="lg" contentClassName="border-0 shadow-lg rounded-4">
      <Modal.Header
        closeButton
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
          <i className="bi bi-clipboard-check-fill"></i>
          <span>Requerimientos para cosecha {cosecha}</span>
        </Modal.Title>
        {/* Editar: solo gerente y superadmin. Mientras se edita, cada celda se
            guarda al salir de ella; Listo vuelve a la vista. */}
        {puedeEditar && !cargando && !error && (
          <Button
            size="sm"
            onClick={() => (editando ? terminar() : setEditando(true))}
            className="rounded-3 px-3 ms-auto me-3 d-inline-flex align-items-center gap-2"
            style={{
              backgroundColor: editando ? "#15803d" : "#fff",
              borderColor: editando ? "#15803d" : "#fff",
              color: editando ? "#fff" : COLOR,
              fontSize: "0.78rem",
              fontWeight: 600,
            }}
          >
            <i className={editando ? "bi bi-check-lg" : "bi bi-pencil-fill"}></i>
            <span>{editando ? "Listo" : "Editar"}</span>
          </Button>
        )}
      </Modal.Header>
      <Modal.Body className="p-3">
        {cargando || error ? (
          <div className="text-center text-muted py-5" style={{ fontSize: "0.85rem" }}>
            {cargando ? "Cargando…" : `No se pudo cargar: ${error}`}
          </div>
        ) : (
          <div className="rounded-3 bg-white" style={{ border: "1px solid #cbd5e1", overflowX: "auto" }}>
            <Table className="mb-0 tabla-informe" style={{ width: "100%" }}>
              <thead>
                <tr>
                  <th style={{ ...th, width: "160px" }}>Equipo</th>
                  <th style={{ ...th, width: "70px", textAlign: "center" }}>Cantidad</th>
                  <th style={{ ...th, width: "130px", textAlign: "center" }}>Fecha límite</th>
                  <th style={th}>Observaciones</th>
                </tr>
              </thead>
              <tbody>
                {EQUIPOS.map((e) => {
                  const f = filas[e.id] || {};
                  const fecha = f.fechaLimite ? String(f.fechaLimite).slice(0, 10) : "";
                  return (
                    <tr key={e.id} className={editar ? "fila-editando" : undefined}>
                      <td style={{ ...td, fontWeight: 600, color: "#1b4332" }}>{e.titulo}</td>
                      <td style={{ ...td, textAlign: "center" }}>
                        {editar ? (
                          <Cantidad key={`${f.cantidad}`} valor={f.cantidad ?? null} onGuardar={(v) => guardar(e.id, { cantidad: v })} />
                        ) : f.cantidad == null ? (
                          raya
                        ) : (
                          f.cantidad
                        )}
                      </td>
                      <td style={{ ...td, textAlign: "center" }}>
                        {editar ? (
                          <FechaLimite key={fecha} valor={fecha} onGuardar={(v) => guardar(e.id, { fechaLimite: v })} />
                        ) : (
                          fechaCorta(fecha) || raya
                        )}
                      </td>
                      <td style={{ ...td, whiteSpace: "pre-wrap" }}>
                        {editar ? (
                          <Observaciones
                            key={f.observaciones || ""}
                            valor={f.observaciones || ""}
                            onGuardar={(v) => guardar(e.id, { observaciones: v })}
                          />
                        ) : (
                          f.observaciones || raya
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
        )}
      </Modal.Body>
    </Modal>
  );
}
