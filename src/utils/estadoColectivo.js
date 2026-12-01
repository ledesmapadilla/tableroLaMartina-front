/**
 * El estado del service de un colectivo. Salió de ColectivosPreventivo el
 * 30/11/2026 para que el Dashboard cuente igual que la columna Estado.
 */

// Intervalo estandar de mantenimiento para colectivos (en kilometros)
export const DEFAULT_INTERVALO_KM = 10000;

// El aviso de "Proximo" arranca al ultimo 20% del intervalo, igual que en
// tractores (50 hs sobre 250), pero proporcional para que sirva con cualquiera.
export const MARGEN_AVISO = 0.2;


export function getEstadoColectivo(kmActuales, kmUltimoService, intervalo = DEFAULT_INTERVALO_KM) {
  if (typeof kmUltimoService !== "number" || isNaN(kmUltimoService)) {
    return {
      label: "Sin service",
      bg: "#f1f5f9",
      color: "#64748b",
    };
  }

  if (typeof kmActuales !== "number" || isNaN(kmActuales)) {
    return {
      label: "Al día",
      bg: "#dcfce7",
      color: "#166534",
    };
  }

  const kmProxService = kmUltimoService + intervalo;
  const diferencia = kmProxService - kmActuales;

  if (diferencia <= 0) {
    return {
      label: "Atrasado",
      bg: "#fee2e2",
      color: "#991b1b",
    };
  }

  if (diferencia <= intervalo * MARGEN_AVISO) {
    return {
      label: "Próximo",
      bg: "#fef3c7",
      color: "#92400e",
    };
  }

  return {
    label: "Al día",
    bg: "#dcfce7",
    color: "#166534",
  };
}
