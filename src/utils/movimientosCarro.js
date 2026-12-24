// Las entradas y salidas de los carros porta escaleras en una cosecha
// (24/12/2026): un carro entra y sale las veces que haga falta, alternando.
// El back controla lo mismo (controlarMovimientoCarro) y con el mismo orden:
// por fecha y, el mismo día, por orden de carga.
const clave = (i) => `${String(i.fechaIngreso || "").slice(0, 10)} ${i.createdAt || ""}`;

// Los movimientos de un carro, del más viejo al más nuevo. Las nuevas y las
// bajas no son de ningún carro.
export const movimientosDeCarro = (ingresos, ccId) =>
  ingresos
    .filter((i) => i.cc?._id === ccId && !i.nuevas && !i.baja)
    .sort((a, b) => clave(a).localeCompare(clave(b)));

// El último: si es un retiro, el carro está afuera; si es una entrada, adentro.
export const ultimoMovimiento = (ingresos, ccId) => movimientosDeCarro(ingresos, ccId).at(-1) || null;

// Cada entrada con la salida que le sigue. Una salida sin entrada antes (un
// carro que quedó de la cosecha anterior) va sola.
export const vueltasDeCarro = (ingresos, ccId) => {
  const vueltas = [];
  for (const i of movimientosDeCarro(ingresos, ccId)) {
    const ultima = vueltas.at(-1);
    if (!i.retiro) vueltas.push({ entrada: i, salida: null });
    else if (ultima && !ultima.salida) ultima.salida = i;
    else vueltas.push({ entrada: null, salida: i });
  }
  return vueltas;
};
