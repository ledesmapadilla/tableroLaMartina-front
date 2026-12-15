import { Fragment, useState } from "react";
import { useNavigate } from "react-router-dom";
import TractorIcon from "./TractorIcon";

/**
 * Grilla de tarjetas cuadradas de Reparaciones San Pablo, sin scroll.
 * Cada tarjeta: { id, titulo, bg, hoverBg, accentColor, tractor | icono }
 * y navega a `${base}/${id}`. `porFila` fija cuántas entran por fila;
 * `chicas` achica ícono, título y redondeo para tarjetas de la mitad.
 * `children` va arriba de la grilla, centrado con ella (un encabezado).
 * Una tarjeta puede ocupar `ancho` columnas y tener `alto` veces la altura
 * (09/10/2026, la de Presupuesto: ancho 2, alto 0.5); así el ícono va al
 * costado del título. Con `subtitulo` (10/10/2026, los responsables de cada
 * Manitou) va un renglón chico debajo del título. Con `etiqueta` ({ texto,
 * color }, 11/10/2026, el estado de cada Manitou) va una pastilla de color
 * al pie de la tarjeta; con `numero` (31/10/2026, su lugar en la espera) el
 * número va al lado, sin negrita. Con `avance` (21/10/2026, el de la reparación de
 * cada Manitou, de 0 a 100) va una barra con el % arriba de todo (pedido
 * así: más visible). Con `fechaLimite`
 * (28/10/2026, "dd/mm/aaaa") va otro renglón chico debajo del subtítulo;
 * `fechaEtiqueta` cambia el "Fecha límite" de adelante y `fechaAbajo` la
 * lleva al pie de la tarjeta.
 * `parejas` (31/10/2026, las tolvas): tarjetas más grandes, con el ícono y el
 * título en proporción. Ningún título cambia la altura de su tarjeta, y el
 * ícono y el título quedan a la misma altura en todas, con uno o dos renglones.
 * `ajustadas` (31/10/2026, General de Manitous): menos margen a los costados,
 * para que los títulos largos entren en dos renglones y las filas midan igual.
 * `compactas` (09/12/2026, las de cada colectivo): ícono y letras más chicos
 * y el alto fijo, que no depende de lo que tenga: cada renglón entra en una
 * línea y lo que sobra se corta con "…". Desde el 15/12/2026 cada cosa
 * tiene su lugar fijo, sin pisarse: el avance arriba, el ícono y el título
 * al centro, y al pie la fecha y abajo de ella el estado.
 */
export default function TarjetasSanPablo({ tarjetas, base, porFila, maxWidth, chicas = false, iconoChico = false, parejas = false, ajustadas = false, compactas = false, children }) {
  const navigate = useNavigate();
  const [hoveredCard, setHoveredCard] = useState(null);
  const gap = chicas ? "1rem" : "1.75rem";
  // `iconoChico` (28/10/2026, las Manitou) achica solo el ícono.
  const caja = compactas ? "22px" : parejas ? "54px" : chicas ? "40px" : iconoChico ? "44px" : "64px";
  const icono = compactas ? "0.8rem" : parejas ? "1.75rem" : chicas ? "1.3rem" : iconoChico ? "1.45rem" : "2.1rem";
  // Un renglón que no estira la tarjeta: lo que no entra, con "…".
  const unRenglon = compactas ? { maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } : {};

  return (
    <div
      className="flex-grow-1 d-flex flex-column align-items-center justify-content-center p-4"
      style={{ overflow: "hidden" }}
    >
      {children}
      <div
        className="d-flex flex-wrap justify-content-center"
        style={{ gap, maxWidth, width: "100%" }}
      >
        {tarjetas.map((t) => {
          const isHovered = hoveredCard === t.id;
          const ancho = t.ancho ?? 1;
          const alto = t.alto ?? 1;
          const apaisada = ancho > alto;
          const ruta = `${base}/${t.id}`;
          return (
            <Fragment key={t.id}>
            {/* `nuevaFila` (20/11/2026, General de Colectivos): la tarjeta
                arranca otra fila aunque en la de arriba haya lugar. El corte
                no suma alto: los márgenes negativos se comen su gap. */}
            {t.nuevaFila && <div style={{ flexBasis: "100%", height: 0, margin: `calc(${gap} / -2) 0` }} />}
            <div
              className={`d-flex ${apaisada ? "flex-row gap-3 p-2" : `flex-column ${compactas ? "" : ajustadas ? "p-1" : parejas ? "p-2" : "p-3"}`} align-items-center justify-content-center text-center`}
              style={{
                background: isHovered ? t.hoverBg : t.bg,
                borderRadius: chicas ? "14px" : "20px",
                width: `calc((100% - ${porFila - 1} * ${gap}) / ${porFila} * ${ancho} + ${ancho - 1} * ${gap})`,
                aspectRatio: `${ancho} / ${alto}`,
                ...((parejas || ajustadas || compactas) && { minHeight: 0 }),
                // Arriba el lugar del avance y abajo el de la fecha y el estado.
                ...(compactas && { overflow: "hidden", padding: "16px 5px 30px" }),
                boxShadow: isHovered
                  ? `0 20px 36px -8px rgba(0, 0, 0, 0.45), 0 0 20px ${t.accentColor}40`
                  : "0 10px 25px -4px rgba(0, 0, 0, 0.25)",
                border: `1px solid ${isHovered ? t.accentColor : "rgba(255, 255, 255, 0.12)"}`,
                cursor: "pointer",
                transition: "all 0.22s cubic-bezier(0.4, 0, 0.2, 1)",
                transform: isHovered ? "translateY(-4px)" : "translateY(0)",
                color: "#ffffff",
                userSelect: "none",
                // Para la etiqueta, que va al pie.
                position: "relative",
              }}
              onClick={() => navigate(ruta)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && navigate(ruta)}
              onMouseEnter={() => setHoveredCard(t.id)}
              onMouseLeave={() => setHoveredCard(null)}
            >
              {/* Con `torta` (21/10/2026, la tarjeta General) el avance va en
                  una torta en lugar del ícono: amarillo lo hecho, el % al
                  centro. */}
              {t.torta && typeof t.avance === "number" ? (
                <div
                  className={`${compactas ? "mb-1" : chicas ? "mb-2" : "mb-3"} d-flex align-items-center justify-content-center`}
                  title={t.avanceTitulo}
                  style={{
                    width: compactas ? "44px" : chicas ? "72px" : "104px",
                    height: compactas ? "44px" : chicas ? "72px" : "104px",
                    flexShrink: 0,
                    borderRadius: "50%",
                    background: `conic-gradient(#facc15 0 ${Math.min(t.avance, 100)}%, rgba(255, 255, 255, 0.2) 0)`,
                    border: "1px solid rgba(255, 255, 255, 0.35)",
                    boxShadow: "0 6px 16px rgba(0, 0, 0, 0.25)",
                  }}
                >
                  {/* El agujero del centro, con el color de la tarjeta, para leer el %. */}
                  <div
                    className="d-flex align-items-center justify-content-center fw-bold"
                    style={{
                      width: "64%",
                      height: "64%",
                      borderRadius: "50%",
                      background: isHovered ? t.hoverBg : t.bg,
                      color: "#facc15",
                      fontSize: compactas ? "0.62rem" : chicas ? "0.9rem" : "1.2rem",
                      lineHeight: 1,
                    }}
                  >
                    {t.avance.toLocaleString("es-AR", { maximumFractionDigits: 1 })}%
                  </div>
                </div>
              ) : (
                <div
                  className={`${apaisada ? "" : compactas ? "mb-1" : chicas ? "mb-2" : "mb-3"} d-flex align-items-center justify-content-center`}
                  style={{
                    width: caja,
                    height: caja,
                    flexShrink: 0,
                    borderRadius: compactas ? "8px" : chicas ? "10px" : "16px",
                    backgroundColor: "rgba(255, 255, 255, 0.1)",
                    border: "1px solid rgba(255, 255, 255, 0.16)",
                    boxShadow: "0 6px 16px rgba(0, 0, 0, 0.15)",
                  }}
                >
                  {t.tractor ? (
                    <TractorIcon size={icono} color={t.accentColor} />
                  ) : (
                    <i className={t.icono} style={{ fontSize: icono, color: t.accentColor }}></i>
                  )}
                </div>
              )}
              <h3
                className="fw-bold mb-0 text-white"
                style={{
                  fontSize: compactas ? "0.7rem" : parejas ? "1.05rem" : chicas ? "0.9rem" : "1.2rem",
                  lineHeight: 1.25,
                  ...unRenglon,
                  ...(parejas && !apaisada && { minHeight: "2.5em" }),
                }}
              >
                {t.titulo}
              </h3>
              {t.subtitulo && (
                <div
                  className={`fw-semibold ${compactas ? "" : "mt-1"}`}
                  style={{ fontSize: compactas ? "0.52rem" : chicas ? "0.7rem" : "0.8rem", lineHeight: 1.2, color: t.accentColor, ...unRenglon }}
                  title={compactas ? t.subtitulo : undefined}
                >
                  {t.subtitulo}
                </div>
              )}
              {t.fechaLimite && (
                <div
                  className={`${t.fechaAbajo || compactas ? "" : "mt-3 "}text-nowrap`}
                  style={{
                    fontSize: compactas ? "0.52rem" : chicas ? "0.7rem" : "0.8rem",
                    ...unRenglon,
                    // Compactas: al pie, arriba del estado.
                    ...(compactas && {
                      position: "absolute",
                      bottom: "16px",
                      left: "50%",
                      transform: "translateX(-50%)",
                      maxWidth: "94%",
                    }),
                    lineHeight: 1.2,
                    color: "#fde68a",
                    // Al pie, sin correr el nombre del centro, como la etiqueta.
                    ...(t.fechaAbajo && {
                      position: "absolute",
                      bottom: chicas ? "10px" : "18px",
                      left: "50%",
                      transform: "translateX(-50%)",
                    }),
                  }}
                  title="Para cuándo tiene que estar reparada"
                >
                  <i className="bi bi-calendar-event me-1"></i>
                  {/* En las compactas, "Límite" a secas: "Fecha límite" no entraba. */}
                  {t.fechaEtiqueta ?? (compactas ? "Límite" : "Fecha límite")}: {t.fechaLimite}
                </div>
              )}
              {/* El avance de la reparación, arriba de todo y bien visible: la
                  barra con el % al lado. Como la etiqueta del pie, no corre el
                  nombre del centro. */}
              {typeof t.avance === "number" && !t.torta && (
                <div
                  className="d-flex align-items-center gap-2"
                  style={{
                    position: "absolute",
                    top: compactas ? "5px" : chicas ? "10px" : "16px",
                    left: "50%",
                    transform: "translateX(-50%)",
                    width: compactas ? "88%" : "84%",
                    ...(compactas && { gap: "4px" }),
                  }}
                  title={t.avanceTitulo}
                >
                  <div
                    style={{
                      flex: 1,
                      height: compactas ? "6px" : chicas ? "10px" : "14px",
                      borderRadius: "7px",
                      backgroundColor: "rgba(255, 255, 255, 0.22)",
                      border: "1px solid rgba(255, 255, 255, 0.35)",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.min(t.avance, 100)}%`,
                        height: "100%",
                        // Amarillo: resalta sobre el verde de las Manitou y el
                        // gris de General (el acento verde se perdía).
                        backgroundColor: "#facc15",
                        transition: "width 0.3s",
                      }}
                    />
                  </div>
                  <span className="fw-bold" style={{ fontSize: compactas ? "0.6rem" : chicas ? "0.95rem" : "1.25rem", lineHeight: 1, color: "#facc15" }}>
                    {t.avance.toLocaleString("es-AR", { maximumFractionDigits: 1 })}%
                  </span>
                </div>
              )}
              {t.etiqueta && (
                <span
                  className={`${t.etiqueta.numero ? "fw-normal" : "fw-bold"} ${compactas ? "" : "px-2 py-1 "}rounded-pill d-inline-flex align-items-center gap-1`}
                  style={{
                    // Al pie de la tarjeta, sin correr el nombre del centro.
                    position: "absolute",
                    bottom: compactas ? "4px" : chicas ? "8px" : "14px",
                    left: "50%",
                    transform: "translateX(-50%)",
                    whiteSpace: "nowrap",
                    backgroundColor: t.etiqueta.color,
                    color: "#fff",
                    fontSize: compactas ? "0.5rem" : chicas ? "0.66rem" : "0.74rem",
                    ...(compactas && { padding: "2px 5px" }),
                    lineHeight: 1,
                  }}
                >
                  <i className="bi bi-circle-fill" style={{ fontSize: "0.45rem" }}></i>
                  {t.etiqueta.numero ? `${t.etiqueta.texto} ${t.etiqueta.numero}` : t.etiqueta.texto}
                </span>
              )}
            </div>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
