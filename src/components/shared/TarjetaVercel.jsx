import { useEffect, useState } from "react";
import { api } from "../../services/api";

/**
 * La tarjeta chica de la página principal con lo consumido en Vercel
 * (14/12/2026): los últimos 30 días contra los límites del plan gratis, que
 * se miden así, corridos. Solo para el superadmin (/api/dashboard/vercel).
 * El back guarda la respuesta una hora. Active CPU no sale por la API de
 * Vercel: se mira en vercel.com › Settings › Usage.
 */

const fmt = (n, unidad) =>
  unidad
    ? `${n.toLocaleString("es-AR", { maximumFractionDigits: 1 })} ${unidad}`
    : n.toLocaleString("es-AR", { maximumFractionDigits: 0 });

// Lo usado de cada límite: verde, amarillo desde el 60% y rojo desde el 85%.
const colorDe = (pct) => (pct >= 85 ? "#ef4444" : pct >= 60 ? "#f59e0b" : "#10b981");

export default function TarjetaVercel() {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let vigente = true;
    api
      .get("/dashboard/vercel")
      .then((d) => vigente && setDatos(d))
      .catch((e) => vigente && setError(e.message));
    return () => {
      vigente = false;
    };
  }, []);

  return (
    <div
      className="d-none d-md-block"
      style={{
        position: "absolute",
        left: "1rem",
        bottom: "1rem",
        width: "230px",
        padding: "10px 12px",
        borderRadius: "12px",
        background: "rgba(15, 23, 42, 0.75)",
        border: "1px solid rgba(255, 255, 255, 0.14)",
        boxShadow: "0 6px 16px rgba(0, 0, 0, 0.3)",
        fontSize: "0.74rem",
      }}
      title="Lo usado en los últimos 30 días contra el límite del plan gratis de Vercel. Si uno se pasa, esa función se pausa hasta que se cumplan 30 días."
    >
      <div className="d-flex align-items-center gap-2 mb-2" style={{ fontWeight: 700, fontSize: "0.8rem" }}>
        <i className="bi bi-triangle-fill" style={{ fontSize: "0.7rem" }}></i>
        <span>Vercel · últimos 30 días</span>
      </div>

      {error && <div style={{ color: "#fca5a5" }}>{error}</div>}
      {!datos && !error && <div className="opacity-75">Cargando…</div>}

      {datos?.recursos.map((r) => {
        const pct = r.limite ? (100 * r.usado) / r.limite : 0;
        return (
          <div key={r.id} className="mb-1">
            <div className="d-flex justify-content-between">
              <span className="opacity-75">{r.nombre}</span>
              <span style={{ fontWeight: 700, color: colorDe(pct) }}>
                {pct.toLocaleString("es-AR", { maximumFractionDigits: 1 })}%
              </span>
            </div>
            <div style={{ height: "4px", borderRadius: "2px", background: "rgba(255, 255, 255, 0.12)" }}>
              <div
                style={{
                  width: `${Math.min(100, pct)}%`,
                  height: "100%",
                  borderRadius: "2px",
                  background: colorDe(pct),
                }}
              />
            </div>
            <div className="opacity-50" style={{ fontSize: "0.66rem" }}>
              {fmt(r.usado, r.unidad)} de {fmt(r.limite, r.unidad)}
            </div>
          </div>
        );
      })}

      {datos && (
        <div className="opacity-50 mt-1" style={{ fontSize: "0.64rem" }}>
          Active CPU (4 hs): solo en vercel.com › Usage
        </div>
      )}
    </div>
  );
}
