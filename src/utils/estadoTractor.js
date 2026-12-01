/**
 * El estado del service de un tractor (Atrasado, Próximo, Al día, Sin
 * service, Parado). Salió de TractoresPreventivo el 30/11/2026 para que el
 * Dashboard cuente igual que la columna Estado.
 */

// Casi toda la flota cuenta horas, pero hay equipos que cuentan kilómetros
// (el CC 901 es un camión): cada unidad trae su intervalo de service estándar,
// las alternativas del formulario y el margen para avisar que está próximo.
export const UNIDADES = {
  hs: {
    etiqueta: "hs",
    nombre: "Horas",
    lectura: "Horómetro",
    intervalo: 250,
    margen: 50,
    opciones: [250, 500, 1000, 100],
  },
  km: {
    etiqueta: "km",
    nombre: "Kilómetros",
    lectura: "Kilometraje",
    intervalo: 10000,
    margen: 1000,
    opciones: [10000, 5000, 15000, 20000],
  },
};
export const unidadDe = (tractor) => UNIDADES[tractor?.unidad] || UNIDADES.hs;

// "416.540 km" / "2.450 hs", o una raya si no hay lectura.
export const conUnidad = (valor, unidad) =>
  typeof valor === "number" && !isNaN(valor)
    ? `${valor.toLocaleString("es-AR")} ${unidad.etiqueta}`
    : "—";

// Horas con las que hay que hacer la cuenta del service. Cuando hubo cambio de
// horómetro la lectura sola miente: hay que sumarle las horas de los anteriores.
export const horasDe = (obj) =>
  typeof obj?.acumuladas === "number" ? obj.acumuladas : obj?.horometro;

// Horas que traía la máquina cuando se puso el horómetro que tiene ahora: lo
// que hay que restarle a las acumuladas para leerlas en el horómetro nuevo.
export const baseDe = (obj) =>
  typeof obj?.acumuladas === "number" && typeof obj?.horometro === "number"
    ? obj.acumuladas - obj.horometro
    : 0;

/**
 * Lo que se muestra de cada tractor (01/10/2026). Las cuentas del service se
 * hacen en horas acumuladas.
 *
 * Un cambio de horómetro después del último service reinicia la cuenta
 * (28/10/2026): el próximo service toca al intervalo del horómetro nuevo,
 * contado desde 0. Ej.: service a 449 en el H1, cambio de horómetro, el
 * próximo toca a las 250 hs del H2. Sin service cargado pasa lo mismo: con un
 * cambio de horómetro, el próximo toca al intervalo del nuevo.
 */
export const lecturasDeFila = (hmObj, reg, intervalo) => {
  const hsActuales = horasDe(hmObj);
  const base = baseDe(hmObj);
  const hsDelService = typeof horasDe(reg) === "number" ? horasDe(reg) : null;
  const numeroActual = hmObj?.numeroHorometro || 1;
  const numeroService = reg?.numeroHorometro || 1;
  const reinicia = numeroActual > (hsDelService !== null ? numeroService : 1);
  // Desde dónde se cuenta: el service o, con un cambio después, el 0 del
  // horómetro nuevo (las horas que traía la máquina al ponerlo).
  const hsUltimoService = reinicia ? base : hsDelService;
  const hsProxService = hsUltimoService !== null ? hsUltimoService + intervalo : null;
  return {
    hsActuales,
    hsUltimoService,
    reinicia,
    hsProxService,
    base,
    lecturaActual: typeof hmObj?.horometro === "number" ? hmObj.horometro : hsActuales,
    proxEnActual:
      hsProxService !== null ? Math.round((hsProxService - base) * 100) / 100 : null,
    // Lo que marcaba el horómetro en el service y a cuánto le toca el
    // próximo (28/10/2026): en el horómetro del service o, si después se
    // cambió, al intervalo del nuevo. Es lo que se muestra; el estado se
    // calcula en horas acumuladas.
    lecturaService: typeof reg?.horometro === "number" ? reg.horometro : null,
    proxDelService: reinicia
      ? intervalo
      : typeof reg?.horometro === "number"
        ? Math.round((reg.horometro + intervalo) * 100) / 100
        : null,
    numeroProx: reinicia ? numeroActual : numeroService,
  };
};

export function getEstadoTractor(
  hsActuales,
  hsUltimoService,
  intervalo = UNIDADES.hs.intervalo,
  esParado = false,
  margen = UNIDADES.hs.margen
) {
  if (esParado) {
    return {
      label: "Parado",
      bg: "#fee2e2",
      color: "#991b1b",
    };
  }

  // Sin service cargado se marca igual que atrasado: es una alerta, no un
  // estado neutro.
  if (typeof hsUltimoService !== "number" || isNaN(hsUltimoService)) {
    return {
      label: "Sin service",
      bg: "#dc2626",
      color: "#ffffff",
    };
  }

  if (typeof hsActuales !== "number" || isNaN(hsActuales)) {
    return {
      label: "Al día",
      bg: "#dcfce7",
      color: "#166534",
    };
  }

  const hsProxService = hsUltimoService + intervalo;
  const diferencia = hsProxService - hsActuales;

  if (diferencia <= 0) {
    return {
      label: "Atrasado",
      bg: "#dc2626",
      color: "#ffffff",
    };
  }

  if (diferencia <= margen) {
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
