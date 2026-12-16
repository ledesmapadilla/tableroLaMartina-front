import { useState } from "react";
import { useNavigate } from "react-router-dom";
import SesionUsuario from "../shared/SesionUsuario";
import MenuAltas from "../shared/MenuAltas";
import TarjetaVercel from "../shared/TarjetaVercel";
import { usePermisos } from "../../context/permisos";
import { useAuth } from "../../context/AuthContext";
import { GRUPO } from "../../utils/permisosCatalogo";
import { grillaCentrada } from "../../utils/grillaTarjetas";

const secciones = [
  {
    id: "compras",
    titulo: "Compras",
    subtitulo: "Pedidos, proveedores y órdenes de pago",
    ruta: "/compras",
    permiso: GRUPO.compras,
    bg: "linear-gradient(135deg, #7a1828 0%, #9d2235 100%)",
    hoverBg: "linear-gradient(135deg, #4a0812 0%, #7a1828 100%)",
    accentColor: "#f59e0b",
    icono: "bi bi-cart-fill",
  },
  {
    id: "mantenimiento",
    titulo: "Mantenimiento",
    subtitulo: "Camionetas, tractores, colectivos y visitas",
    ruta: "/inicio",
    permiso: GRUPO.mantenimiento,
    bg: "linear-gradient(135deg, #1e293b 0%, #334155 100%)",
    hoverBg: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
    accentColor: "#3b82f6",
    icono: "bi bi-tools",
  },
  {
    id: "produccion",
    titulo: "Producción",
    subtitulo: "Seguimiento y control de producción",
    // Entra directo a los meses de certificados: es la única sección de
    // Producción que se usa todos los días.
    ruta: "/produccion",
    permiso: GRUPO.produccion,
    bg: "linear-gradient(135deg, #1b4332 0%, #2d6a4f 100%)",
    hoverBg: "linear-gradient(135deg, #081c15 0%, #1b4332 100%)",
    accentColor: "#10b981",
    icono: "bi bi-graph-up-arrow",
  },
  {
    id: "contable",
    titulo: "Contable",
    subtitulo: "Pagos, liquidaciones y cuentas",
    // Entra a la grilla de meses (la de los certificados); cada mes tiene su
    // Excel mensual (05/11/2026).
    ruta: "/contable",
    permiso: GRUPO.contable,
    // El cian de "Contable - Pagos" de los informes de Producción.
    bg: "linear-gradient(135deg, #164e63 0%, #0e7490 100%)",
    hoverBg: "linear-gradient(135deg, #083344 0%, #164e63 100%)",
    accentColor: "#22d3ee",
    icono: "bi bi-calculator-fill",
  },
];

function PaginaPrincipal() {
  const navigate = useNavigate();
  const { puede } = usePermisos();
  const { user } = useAuth();
  const [hoveredCard, setHoveredCard] = useState(null);
  // La grilla se arma con las tarjetas que se ven, no con las que hay: así
  // quedan centradas sean una, dos, tres o cuatro (utils/grillaTarjetas.js).
  // Las cuatro van en una sola fila: en dos no entran sin scroll.
  const visibles = secciones.filter((s) => !s.permiso || puede(s.permiso));

  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        height: "100%",
        maxHeight: "100vh",
        overflow: "hidden",
        background: "linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #334155 100%)",
        color: "#ffffff",
        userSelect: "none",
        position: "relative",
      }}
    >
      {/* Arriba a la derecha, las altas (el mismo botón que en los navbars) y
          la sesión, que es del proyecto: se cierra desde acá, sin entrar a
          ninguna sección. */}
      <div className="d-flex justify-content-end align-items-center gap-3 px-4 pt-3 flex-shrink-0">
        {/* El dashboard de las cuatro secciones (30/11/2026), con el mismo
            aspecto que el botón Altas. Lo ve quien tenga el Dashboard en la
            tabla de Roles (16/12/2026). */}
        {puede("dashboard.ver") && (
        <button
          type="button"
          onClick={() => navigate("/dashboard")}
          className="btn btn-sm d-flex align-items-center gap-2 rounded-3 px-3 py-1 text-white"
          style={{ backgroundColor: "transparent", border: "1px solid rgba(255, 255, 255, 0.22)", fontWeight: 600, fontSize: "0.86rem" }}
        >
          <i className="bi bi-grid-1x2-fill"></i>
          <span>Dashboard</span>
        </button>
        )}
        <MenuAltas
          colores={{ activo: "rgba(255, 255, 255, 0.15)", acento: "#334155", marca: "#0f172a", marcaFondo: "#f1f5f9" }}
        />
        <SesionUsuario mostrarRol />
      </div>

      {/* Cabecera */}
      <div className="d-flex flex-column align-items-center flex-shrink-0">
        <img
          src="/logo-la-martina.jpg"
          alt="Logo La Martina"
          height="58"
          style={{
            maskImage:
              "linear-gradient(to right, transparent 0%, black 18%, black 82%, transparent 100%), linear-gradient(to bottom, transparent 0%, black 10%, black 90%, transparent 100%)",
            WebkitMaskImage:
              "linear-gradient(to right, transparent 0%, black 18%, black 82%, transparent 100%), linear-gradient(to bottom, transparent 0%, black 10%, black 90%, transparent 100%)",
            maskComposite: "intersect",
            WebkitMaskComposite: "destination-in",
          }}
        />
      </div>

      {/* Tarjetas */}
      <div className="flex-grow-1 d-flex align-items-center justify-content-center p-4">
        <div style={{ ...grillaCentrada(visibles.length, { ancho: 300, maxColumnas: 4 }), gap: "1.75rem" }}>
          {visibles.map((s) => {
            const isHovered = hoveredCard === s.id;
            return (
              <div
                key={s.id}
                className="d-flex flex-column align-items-center justify-content-center p-4 text-center"
                style={{
                  background: isHovered ? s.hoverBg : s.bg,
                  borderRadius: "20px",
                  height: "calc(100vh - 230px)",
                  minHeight: "230px",
                  maxHeight: "320px",
                  boxShadow: isHovered
                    ? `0 18px 32px -8px rgba(0, 0, 0, 0.45), 0 0 18px ${s.accentColor}40`
                    : "0 8px 20px -4px rgba(0, 0, 0, 0.25)",
                  border: `1px solid ${isHovered ? s.accentColor : "rgba(255, 255, 255, 0.12)"}`,
                  cursor: "pointer",
                  transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
                  transform: isHovered ? "translateY(-4px) scale(1.015)" : "translateY(0) scale(1)",
                  color: "#ffffff",
                }}
                onClick={() => navigate(s.ruta)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === "Enter" && navigate(s.ruta)}
                onMouseEnter={() => setHoveredCard(s.id)}
                onMouseLeave={() => setHoveredCard(null)}
              >
                <div
                  className="mb-3 d-flex align-items-center justify-content-center"
                  style={{
                    width: "72px",
                    height: "72px",
                    borderRadius: "18px",
                    backgroundColor: "rgba(255, 255, 255, 0.1)",
                    border: "1px solid rgba(255, 255, 255, 0.16)",
                    boxShadow: "0 4px 12px rgba(0, 0, 0, 0.15)",
                  }}
                >
                  <i className={s.icono} style={{ fontSize: "2.5rem", color: s.accentColor }}></i>
                </div>

                <h3 className="h3 fw-bold mb-2 text-white">{s.titulo}</h3>

                <p className="small mb-0 text-light opacity-75 px-2" style={{ fontSize: "0.86rem" }}>
                  {s.subtitulo}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Lo consumido en Vercel (14/12/2026), abajo a la izquierda. Solo el superadmin. */}
      {user?.rol === "superadmin" && <TarjetaVercel />}
    </div>
  );
}

export default PaginaPrincipal;
