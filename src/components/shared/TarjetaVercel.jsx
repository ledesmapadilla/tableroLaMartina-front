import { useEffect, useState } from "react";
import { api } from "../../services/api";

/**
 * La tarjeta chica de la página principal con lo consumido en Vercel
 * (14/12/2026): los últimos 30 días contra los límites del plan gratis, que
 * se miden así, corridos. Solo para el superadmin (/api/dashboard/vercel).
 * El back guarda la respuesta una hora. Active CPU no sale por la API de
 * Vercel: se mira en vercel.com › Settings › Usage.
 * Abajo, el tamaño de la base del Tablero contra los 512 MB del plan gratis
 * de MongoDB Atlas (14/12/2026). Ese límite es de todo el cluster, que
 * comparte con otras bases: es solo la parte del Tablero.
 * Al lado de cada dato, el mismo hace 7 días y en la fecha más vieja que se
 * compara (28/12/2026).
 */

const fmt = (n, unidad) =>
  unidad
    ? `${n.toLocaleString("es-AR", { maximumFractionDigits: 1 })} ${unidad}`
    : n.toLocaleString("es-AR", { maximumFractionDigits: 0 });

// Lo usado de cada límite: verde, amarillo desde el 60% y rojo desde el 85%.
const colorDe = (pct) =>
  pct >= 85 ? "#ef4444" : pct >= 60 ? "#f59e0b" : "#10b981";

// "AAAA-MM-DD" → "1/12/26".
const fmtDia = (dia) => {
  const [a, m, d] = dia.split("-");
  return `${Number(d)}/${Number(m)}/${a.slice(2)}`;
};

const fmtPct = (pct) => `${pct.toLocaleString("es-AR", { maximumFractionDigits: 1 })}%`;

// El dato de hoy y, a la derecha, los dos anteriores.
const COLUMNAS = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) 62px 62px",
  columnGap: "10px",
};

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

  // Vercel y MongoDB una al lado de la otra (14/12/2026).
  return (
    <div
      className="d-none d-md-flex align-items-start"
      style={{
        position: "absolute",
        left: "1rem",
        bottom: "1rem",
        gap: "14px",
        padding: "10px 12px",
        borderRadius: "12px",
        background: "rgba(15, 23, 42, 0.75)",
        border: "1px solid rgba(255, 255, 255, 0.14)",
        boxShadow: "0 6px 16px rgba(0, 0, 0, 0.3)",
        fontSize: "0.74rem",
      }}
    >
      <div
        style={{ width: "330px" }}
        title="Lo usado en los últimos 30 días contra el límite del plan gratis de Vercel. Si uno se pasa, esa función se pausa hasta que se cumplan 30 días."
      >
        <Titulo icono="bi bi-triangle-fill">Vercel · últimos 30 días</Titulo>

        {error && <div style={{ color: "#fca5a5" }}>{error}</div>}
        {!datos && !error && <div className="opacity-75">Cargando…</div>}
        {datos?.errorVercel && (
          <div style={{ color: "#fca5a5" }}>{datos.errorVercel}</div>
        )}

        {datos?.recursos.length > 0 && (
          <Encabezado hace7={datos.fechas?.hace7} viejo={datos.fechas?.viejo} />
        )}
        {datos?.recursos.map((r) => (
          <Fila key={r.id} r={r} hace7={r.hace7} viejo={r.viejo} />
        ))}

        {datos?.recursos.length > 0 && (
          <div className="opacity-50 mt-1" style={{ fontSize: "0.64rem" }}>
            Active CPU (4 hs): solo en vercel.com › Usage
          </div>
        )}
      </div>

      {datos?.base && (
        <div
          style={{
            width: "310px",
            paddingLeft: "14px",
            borderLeft: "1px solid rgba(255, 255, 255, 0.12)",
          }}
          title="El tamaño de la base del Tablero contra los 512 MB del plan gratis de MongoDB Atlas."
        >
          <Titulo icono="bi bi-database-fill">MongoDB · espacio</Titulo>
          <Encabezado hace7={datos.base.hace7?.fecha ?? datos.fechas?.hace7} viejo={datos.base.viejo?.fecha} />
          <Fila r={datos.base} hace7={datos.base.hace7?.usado} viejo={datos.base.viejo?.usado} />
          <div className="opacity-50" style={{ fontSize: "0.64rem" }}>
            El límite es de todo el cluster, compartido con otras bases
          </div>
        </div>
      )}
    </div>
  );
}

// El título de cada lado.
function Titulo({ icono, children }) {
  return (
    <div
      className="d-flex align-items-center gap-2 mb-2"
      style={{ fontWeight: 700, fontSize: "0.8rem" }}
    >
      <i className={icono} style={{ fontSize: "0.72rem" }}></i>
      <span>{children}</span>
    </div>
  );
}

// Los títulos de las columnas, cada una con su fecha.
function Encabezado({ hace7, viejo }) {
  return (
    <div className="opacity-75 mb-1" style={{ ...COLUMNAS, fontSize: "0.64rem", fontWeight: 600 }}>
      <span className="text-end">Hoy</span>
      <span className="text-end" title="7 días antes">{hace7 ? fmtDia(hace7) : "7 días antes"}</span>
      <span className="text-end" title="El dato más viejo">{viejo ? fmtDia(viejo) : "Más viejo"}</span>
    </div>
  );
}

// Un recurso: el dato de hoy con su barra y los dos anteriores.
function Fila({ r, hace7, viejo }) {
  return (
    <div style={COLUMNAS}>
      <Barra r={r} />
      <Anterior r={r} usado={hace7} />
      <Anterior r={r} usado={viejo} />
    </div>
  );
}

// El mismo dato en otra fecha: % y cuánto era. Sin dato, una raya.
function Anterior({ r, usado }) {
  if (usado === null || usado === undefined) {
    return <div className="text-end opacity-50" title="Sin dato de esa fecha">—</div>;
  }
  const pct = r.limite ? (100 * usado) / r.limite : 0;
  return (
    <div className="text-end">
      <div style={{ fontWeight: 700, color: colorDe(pct) }}>{fmtPct(pct)}</div>
      <div className="opacity-50" style={{ fontSize: "0.66rem", marginTop: "4px", whiteSpace: "nowrap" }}>
        {fmt(usado, r.unidad)}
      </div>
    </div>
  );
}

// Un recurso: nombre, %, barra y "tanto de tanto".
function Barra({ r }) {
  const pct = r.limite ? (100 * r.usado) / r.limite : 0;
  return (
    <div className="mb-1">
      <div className="d-flex justify-content-between">
        <span className="opacity-75">{r.nombre}</span>
        <span style={{ fontWeight: 700, color: colorDe(pct) }}>
          {fmtPct(pct)}
        </span>
      </div>
      <div
        style={{
          height: "4px",
          borderRadius: "2px",
          background: "rgba(255, 255, 255, 0.12)",
        }}
      >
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
}
