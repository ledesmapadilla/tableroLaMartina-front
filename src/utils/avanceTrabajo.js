/**
 * El avance de una reparación (16/12/2026): el campo `avance` que carga el
 * taller en la tarea, con su fecha en `fechaAvance`. Los trabajos de antes no
 * lo tienen: el avance se escribía sobre uno de los dos campos que al crearse
 * guardan la falla reportada (`reparacion` y `descripcion`, iguales). Si ese
 * campo quedó distinto del otro, es un avance escrito; si no, no hay avance.
 *
 * `campoViejo` es donde lo escribía cada pantalla: "descripcion" en tractores
 * (el default) y "reparacion" en camionetas.
 */
export const avanceDe = (t, campoViejo = "descripcion") => {
  if (!t) return "";
  if (t.avance !== undefined && t.avance !== null) return t.avance;
  const otro = campoViejo === "descripcion" ? "reparacion" : "descripcion";
  const viejo = (t[campoViejo] || "").trim();
  return viejo && viejo !== (t[otro] || "").trim() ? t[campoViejo] : "";
};

// Para las camionetas, que escribían el avance en `reparacion`.
export const avanceCamionetaDe = (t) => avanceDe(t, "reparacion");
