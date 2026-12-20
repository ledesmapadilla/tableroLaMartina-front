import { CATEGORIAS_TRACTOR } from "./categoriasTractor";

/**
 * Informes de mantenimiento (20/12/2026): un PDF o una foto por CC y
 * categoría, que se cargan desde Reparaciones de tractores, camionetas y
 * colectivos y se ven en el historial del CC. Back: /api/informes-mantenimiento.
 */

// Las categorías de las reparaciones de camionetas, las mismas que ofrece su
// reporte de falla (ReparacionesCamioneta). Los colectivos no tienen
// reparaciones propias: usan estas.
const CATEGORIAS_CAMIONETA = [
  "Motor",
  "Embrague",
  "Frenos",
  "Suspensión / Dirección",
  "Tren Delantero",
  "Mecánica general",
  "Electricidad / Luces",
  "Neumáticos / Cubiertas",
  "Chapa / Carrocería",
  "Service Programado",
  "Otros",
];

// Por tipo: las categorías, quién carga (Editar en alguna de esas pantallas;
// el back pide lo mismo) y el nombre del CC (en camionetas, la patente).
export const INFORMES = {
  tractor: {
    categorias: CATEGORIAS_TRACTOR,
    cargan: ["tractores.reportar", "tractores.tareas"],
    borran: ["tractores.reportar", "tractores.tareas", "tractores.historial"],
    rotuloCC: "CC",
  },
  camioneta: {
    categorias: CATEGORIAS_CAMIONETA,
    cargan: ["camionetas.reportar", "camionetas.tareas"],
    borran: ["camionetas.reportar", "camionetas.tareas", "camionetas.historial"],
    rotuloCC: "CC / Patente",
  },
  colectivo: {
    categorias: CATEGORIAS_CAMIONETA,
    cargan: ["colectivos.reparaciones"],
    borran: ["colectivos.reparaciones"],
    rotuloCC: "CC",
  },
};

export const puedeAlguna = (puede, claves) => claves.some((c) => puede(c, "editar"));
