import { useState } from "react";
import { Button } from "react-bootstrap";
import ModalInformesCC from "./ModalInformesCC";

/**
 * El botón del historial de un tractor o una camioneta que abre la lista de
 * sus informes de mantenimiento (20/12/2026), al lado del Excel.
 */
export default function BotonInformesCC({ tipo, unidad, nombre }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <Button
        size="sm"
        onClick={() => setAbierto(true)}
        className="d-inline-flex align-items-center gap-1.5 rounded-3 px-3 py-1.5 shadow-sm text-nowrap"
        style={{ fontSize: "0.82rem", backgroundColor: "#1e293b", borderColor: "#1e293b" }}
        title="Ver los informes de mantenimiento"
      >
        <i className="bi bi-file-earmark-medical-fill"></i>
        <span>Informes</span>
      </Button>
      {abierto && <ModalInformesCC tipo={tipo} unidad={unidad} nombre={nombre} onHide={() => setAbierto(false)} />}
    </>
  );
}
