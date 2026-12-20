import { useEffect, useRef, useState } from "react";
import { Button, Form, Modal } from "react-bootstrap";
import Swal from "sweetalert2";
import { api } from "../../services/api";
import { prepararSubida, subirArchivo } from "../../services/archivos";
import SelectBuscador from "./SelectBuscador";
import { INFORMES } from "../../utils/informesMantenimiento";

/**
 * Informe de mantenimiento (20/12/2026): el modal del botón del mismo nombre
 * en Reparaciones de tractores, camionetas y colectivos. Se elige el CC (los
 * de la pantalla), la categoría y se adjunta un PDF o una foto; al guardar,
 * el archivo sube a Cloudinary y el informe queda en el historial del CC.
 *
 * `unidades`: [{ _id, nombre }], ya ordenadas. El padre lo monta al abrir.
 */
const COLOR = "#1e293b";
const rotulo = { fontSize: "0.8rem", fontWeight: 600, color: "#334155", marginBottom: "4px" };
// Los desplegables no van a todo el ancho del modal (20/12/2026, pedido del usuario).
const campo = { fontSize: "0.85rem", width: "260px", maxWidth: "100%" };

export default function ModalInformeMantenimiento({ onHide, tipo, unidades }) {
  const config = INFORMES[tipo];
  const [unidad, setUnidad] = useState("");
  const [categoria, setCategoria] = useState("");
  const [archivo, setArchivo] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const elegir = useRef(null);

  // La firma de subida se pide al abrir, así guardar no la espera.
  useEffect(() => {
    prepararSubida();
  }, []);

  // Lo que falta para guardar.
  const faltan = [!unidad && "el CC", !categoria && "la categoría", !archivo && "el informe adjunto"].filter(Boolean);

  const guardar = async () => {
    if (guardando) return;
    // Si falta algo, se avisa en vez de dejar el botón apagado (20/12/2026).
    if (faltan.length) {
      Swal.fire({
        icon: "warning",
        title: "Faltan datos",
        text: `Completá ${faltan.join(" y ")}.`,
        width: "320px",
        confirmButtonColor: "#1e293b",
      });
      return;
    }
    setGuardando(true);
    try {
      const subido = await subirArchivo(archivo, { achicar: true });
      await api.post("/informes-mantenimiento", { tipo, unidad, categoria, archivo: subido });
      onHide();
      Swal.fire({ icon: "success", title: "Guardado", text: "Informe de mantenimiento", timer: 1500, showConfirmButton: false, width: "300px" });
    } catch (err) {
      setGuardando(false);
      Swal.fire({ icon: "error", title: "No se pudo guardar", text: err.message, width: "300px" });
    }
  };

  return (
    <Modal show onHide={guardando ? undefined : onHide} centered contentClassName="border-0 shadow-lg rounded-4">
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
          <span>Informe de mantenimiento</span>
        </Modal.Title>
      </Modal.Header>
      <Modal.Body className="p-3 d-flex flex-column gap-3">
        <div>
          <div style={rotulo}>{config.rotuloCC}</div>
          {/* Se tipea y filtra por cualquier parte del texto (20/12/2026). */}
          <SelectBuscador
            opciones={unidades.map((u) => ({ valor: u._id, texto: u.nombre }))}
            valor={unidad}
            onChange={setUnidad}
            vacio={null}
            placeholder="Escribí para buscar…"
            disabled={guardando}
            className="form-control-sm"
            style={campo}
          />
        </div>
        <div>
          <div style={rotulo}>Categoría</div>
          <Form.Select size="sm" value={categoria} onChange={(e) => setCategoria(e.target.value)} disabled={guardando} style={campo}>
            <option value="">Elegí…</option>
            {config.categorias.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Form.Select>
        </div>
        <div>
          <div style={rotulo}>Informe</div>
          <input
            ref={elegir}
            type="file"
            accept="application/pdf,image/*"
            className="d-none"
            onChange={(e) => {
              setArchivo(e.target.files?.[0] || null);
              e.target.value = "";
            }}
          />
          <div className="d-flex align-items-center gap-2">
            <Button
              size="sm"
              variant="outline-secondary"
              onClick={() => elegir.current?.click()}
              disabled={guardando}
              className="rounded-3 d-inline-flex align-items-center gap-2"
              style={{ fontSize: "0.8rem", whiteSpace: "nowrap" }}
            >
              <i className="bi bi-paperclip"></i>
              <span>Adjuntar informe</span>
            </Button>
            <span
              className="text-truncate"
              style={{ fontSize: "0.8rem", color: archivo ? "#1e293b" : "#94a3b8" }}
              title={archivo?.name}
            >
              {archivo ? archivo.name : "PDF o foto"}
            </span>
          </div>
        </div>
      </Modal.Body>
      <Modal.Footer className="py-2">
        <Button size="sm" variant="secondary" onClick={onHide} disabled={guardando} style={{ fontSize: "0.8rem", backgroundColor: "#64748b", borderColor: "#64748b" }}>
          Cancelar
        </Button>
        <Button
          size="sm"
          onClick={guardar}
          disabled={guardando}
          style={{ fontSize: "0.8rem", backgroundColor: COLOR, borderColor: COLOR }}
        >
          {guardando ? "Guardando…" : "Guardar"}
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
