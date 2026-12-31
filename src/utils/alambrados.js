// El perímetro de los alambrados en San Pablo (31/12/2026).
//
// "Alambrados" se elige como un lote más, pero no está en el padrón ni tiene
// plantas que repartir. Con una tarea de herbicida se cargan las tancadas y
// las plantas salen de ahí: 2.500 por tancada. No se paga por lote terminado
// ni lleva círculo. La observación se escribe libre y el sistema le agrega al
// final las tancadas.
//
// El que manda es el backend (`src/catalogos/alambrados.js`): al guardar
// calcula las plantas y arma la observación.
export const LOTE_ALAMBRADOS = "Alambrados";
export const PLANTAS_POR_TANCADA = 2500;

const comparable = (t) =>
  (t || "").toString().normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "");

export const esLoteAlambrados = (lote) => comparable(lote) === "alambrados";
const esHerbicida = (tarea) => comparable(tarea).includes("herbicida");

export const sonAlambrados = ({ establecimiento, tarea, lote }) =>
  establecimiento === "san-pablo" && esLoteAlambrados(lote) && esHerbicida(tarea);

// Lo que va si no se escribe nada en observaciones.
export const OBSERVACION_ALAMBRADOS = "Perímetro alambrados";

// "(3 tancadas)": lo que el backend agrega al final de la observación.
export const textoTancadas = (tancadas) => {
  const t = Number(tancadas);
  if (!(t > 0)) return "";
  return `(${t.toLocaleString("es-AR", { maximumFractionDigits: 2 })} ${t === 1 ? "tancada" : "tancadas"})`;
};

// Lo que escribió la persona, para editarlo: sin las tancadas del final y
// vacío si era el texto que se pone solo.
export const observacionEscrita = (observacion) => {
  const texto = String(observacion || "").replace(/\s*\([\d.,]+ tancadas?\)\s*$/, "").trim();
  return texto === OBSERVACION_ALAMBRADOS ? "" : texto;
};
