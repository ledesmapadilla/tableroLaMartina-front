import { useEffect, useState } from "react";
import { api } from "../services/api";
import { SISTEMAS_CARRO_ESCALERAS, SISTEMAS_COLECTIVO, SISTEMAS_MANITOU, SISTEMAS_TOLVA, seccionManitou, unidadManitouValida, UNIDADES_MANITOU } from "./sistemasManitou";

/**
 * Lo que cambia entre las máquinas que se reparan con plantilla (31/10/2026).
 * General, cada unidad, sus sistemas, repuestos y presupuesto son las mismas
 * pantallas (ManitouGeneralSanPablo y las que abre) para las dos familias:
 *  - nombre, plural, general  cómo se llaman en los textos.
 *  - ruta     después de /reparaciones/sanpablo/:cosecha/.
 *  - seccion  la sección de los chequeos de una unidad.
 *  - sistemas sus tarjetas.
 *  - porFila  cuántas por fila en General.
 *  - parejas  ver TarjetasSanPablo.
 *  - anchoGeneral el de la grilla de General; sin él, el de las Manitou. Atado
 *             al alto de la pantalla para que entre sin scroll.
 *  - consulta lo que se suma a las direcciones de pesos, fechas y gasto real.
 *  - icono    el de Bootstrap; sin él, el tractor.
 *  - nuevaFila en General, las tarjetas que arrancan otra fila (índices de
 *             `sistemas`); con ella, el Presupuesto también va en la suya.
 *
 * Las tolvas salen del padrón de CC y se les puede cambiar el código: en la
 * dirección y en la sección van por el id del CC. Igual que en el back
 * (catalogos/tolvas.js).
 */
export const FAMILIA_MANITOU = {
  id: "manitou",
  nombre: "Manitou",
  plural: "Manitous",
  general: "Manitous General",
  ruta: "manitous",
  seccion: seccionManitou,
  sistemas: SISTEMAS_MANITOU,
  porFila: 4,
  consulta: "",
  color: "#047857",
  gradiente: "linear-gradient(135deg, #064e3b 0%, #047857 100%)",
  sombra: "0 6px 16px rgba(4, 120, 87, 0.35)",
};

export const FAMILIA_TOLVA = {
  id: "tolva",
  nombre: "Tolva",
  plural: "Tolvas",
  general: "Tolvas General",
  ruta: "tolvas/reparacion",
  seccion: (unidad) => (unidad === "general" ? "tolvas-general" : `tolva-${unidad}`),
  sistemas: SISTEMAS_TOLVA,
  porFila: 3,
  parejas: true,
  anchoGeneral: "calc(max(120px, min(190px, (100vh - 320px) / 2.5)) * 3 + 2rem)",
  consulta: "&familia=tolvas",
  extra: { familia: "tolvas" },
  equipo: "Tolva",
  icono: "bi bi-minecart-loaded",
  color: "#92400e",
  gradiente: "linear-gradient(135deg, #78350f 0%, #92400e 100%)",
  sombra: "0 6px 16px rgba(146, 64, 14, 0.35)",
};

// Los colectivos (09/12/2026), igual que las tolvas: del padrón, por id del
// CC. General de a 4 por fila, en dos filas (3 y 3) y el Presupuesto solo abajo.
export const FAMILIA_COLECTIVO = {
  id: "colectivo",
  nombre: "Colectivo",
  plural: "Colectivos",
  general: "Colectivos General",
  ruta: "colectivos",
  seccion: (unidad) => (unidad === "general" ? "colectivos-general" : `colectivo-${unidad}`),
  sistemas: SISTEMAS_COLECTIVO,
  porFila: 4,
  nuevaFila: [3],
  consulta: "&familia=colectivos",
  extra: { familia: "colectivos" },
  equipo: "Colectivo",
  icono: "bi bi-bus-front-fill",
  color: "#991b1b",
  gradiente: "linear-gradient(135deg, #7f1d1d 0%, #991b1b 100%)",
  sombra: "0 6px 16px rgba(153, 27, 27, 0.35)",
};

// Los carros porta escaleras (14/12/2026), igual que los colectivos: General
// con una sola tarjeta, Reparación, y el Presupuesto al lado. Sin el "S/N"
// (`sinCC`), que no es un carro.
export const FAMILIA_CARRO_ESCALERAS = {
  id: "carros-escaleras",
  nombre: "Carro",
  plural: "Carros",
  general: "Reparación carros General",
  ruta: "escaleras/reparacion",
  seccion: (unidad) => (unidad === "general" ? "carros-escaleras-general" : `carro-${unidad}`),
  sistemas: SISTEMAS_CARRO_ESCALERAS,
  porFila: 2,
  parejas: true,
  anchoGeneral: "calc(max(120px, min(190px, (100vh - 320px) / 2.5)) * 2 + 1rem)",
  consulta: "&familia=carros-escaleras",
  extra: { familia: "carros-escaleras" },
  equipo: "Carro porta escaleras",
  sinCC: ["S/N"],
  icono: "bi bi-truck-flatbed",
  color: "#15803d",
  gradiente: "linear-gradient(135deg, #14532d 0%, #15803d 100%)",
  sombra: "0 6px 16px rgba(21, 128, 61, 0.35)",
};

// Las unidades de la familia, con el C.C. de cada una: { id, cc }.
export const traerUnidades = async (familia) => {
  if (familia === FAMILIA_MANITOU) return UNIDADES_MANITOU.map((u) => ({ id: u, cc: u }));
  const data = await api.get("/centros-costo").catch(() => []);
  return (Array.isArray(data) ? data : [])
    .filter((c) => (c.equipo || "").trim() === familia.equipo && !familia.sinCC?.includes((c.cc || "").trim().toUpperCase()))
    .map((c) => ({ id: c._id, cc: c.cc }));
};

// El total del lugar en la espera ("2/6"): sus unidades.
export const totalEsperaDe = async (familia) => (await traerUnidades(familia)).length;

// Si la unidad de la dirección existe y cómo se muestra (su C.C.). Mientras se
// busca una tolva vale, con el nombre vacío.
export const useUnidadReparacion = (familia, unidad) => {
  const buscar = familia !== FAMILIA_MANITOU && unidad !== "general";
  const [tolva, setTolva] = useState({ id: null, cc: "", valida: true });

  useEffect(() => {
    if (!buscar) return;
    let vigente = true;
    api
      .get(`/centros-costo/${unidad}`)
      .then((c) => vigente && setTolva({ id: unidad, cc: c.cc, valida: (c.equipo || "").trim() === familia.equipo }))
      .catch(() => vigente && setTolva({ id: unidad, cc: "", valida: false }));
    return () => {
      vigente = false;
    };
  }, [buscar, unidad, familia]);

  if (!buscar) return { valida: familia !== FAMILIA_MANITOU || unidadManitouValida(unidad), nombre: unidad };
  return tolva.id === unidad ? { valida: tolva.valida, nombre: tolva.cc } : { valida: true, nombre: "" };
};
