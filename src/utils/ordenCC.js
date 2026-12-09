// Los CC son casi todos numéricos ("02", "104", "198"), pero se guardan como
// texto: ordenados como strings quedaría "104" antes que "02". Acá los
// numéricos van primero y en orden numérico, y los que tienen letras
// (patentes, "T-04") después, alfabéticamente.
export const compararCC = (a, b) => {
  const x = (a || "").trim();
  const y = (b || "").trim();

  const xEsNumero = /^\d+$/.test(x);
  const yEsNumero = /^\d+$/.test(y);

  if (xEsNumero && yEsNumero) return Number(x) - Number(y);
  if (xEsNumero) return -1;
  if (yEsNumero) return 1;

  return x.localeCompare(y, "es", { numeric: true, sensitivity: "base" });
};

// Los carros (porta escaleras, bines, bolsones): los que tienen letra van
// según su número, el 8C después del 8 y no al final como en compararCC
// (29/10/2026 en Reparación carros; en todos los listados desde el 09/12/2026).
export const compararCarros = (a, b) => {
  const x = /^(\d+)\s*(.*)$/.exec((a || "").trim());
  const y = /^(\d+)\s*(.*)$/.exec((b || "").trim());
  if (!x || !y) return compararCC(a, b);
  return Number(x[1]) - Number(y[1]) || x[2].localeCompare(y[2], "es", { sensitivity: "base" });
};

// El "S/N" del padrón no es un carro: es lo que se elige en un retiro sin
// carro. No va en los listados de carros.
export const esSinNumero = (cc) => String(cc || "").trim().toUpperCase() === "S/N";
