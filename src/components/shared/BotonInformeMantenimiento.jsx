import { useState } from "react";
import { usePermisos } from "../../context/permisos";
import { INFORMES, puedeAlguna } from "../../utils/informesMantenimiento";
import ModalInformeMantenimiento from "./ModalInformeMantenimiento";

/**
 * El botón "Informe de mantenimiento" (20/12/2026), al lado de Resumen General
 * en Reparaciones de tractores y camionetas, y arriba a la izquierda en la de
 * colectivos. Solo lo ve quien puede cargar informes de ese tipo; abre el
 * modal con los CC de la pantalla (`unidades`: [{ _id, nombre }]).
 */
export default function BotonInformeMantenimiento({ tipo, unidades }) {
  const { puede } = usePermisos();
  const [abierto, setAbierto] = useState(false);
  if (!puedeAlguna(puede, INFORMES[tipo].cargan)) return null;
  return (
    <>
      <button
        onClick={() => setAbierto(true)}
        className="btn d-inline-flex align-items-center gap-2 rounded-3 px-3 py-1.5 text-white"
        style={{
          background: "linear-gradient(135deg, #1e293b 0%, #334155 100%)",
          border: "1px solid rgba(255, 255, 255, 0.12)",
          boxShadow: "0 4px 12px rgba(0, 0, 0, 0.18)",
          fontSize: "0.82rem",
          fontWeight: "500",
        }}
      >
        <i className="bi bi-file-earmark-medical-fill" style={{ color: "#fbbf24", fontSize: "0.95rem" }}></i>
        <span>Cargar informe de mantenimiento</span>
      </button>
      {abierto && <ModalInformeMantenimiento tipo={tipo} unidades={unidades} onHide={() => setAbierto(false)} />}
    </>
  );
}
