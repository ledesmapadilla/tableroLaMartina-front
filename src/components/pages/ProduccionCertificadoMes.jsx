import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import Swal from "sweetalert2";
import { Container, Table, Button, Form, Card, Modal } from "react-bootstrap";
import { nuevoWorkbook } from "../../helpers/excel";
import SelectBuscador from "../shared/SelectBuscador";
import ModalIngresoGasoil from "../compras/ModalIngresoGasoil";
import ModalGuiaTareas from "./ModalGuiaTareas";
import { campoDeEstablecimiento } from "../compras/camposGasoil";
import { usePermisos } from "../../context/permisos";
import { partesEnAltoRendimiento } from "../../utils/altoRendimiento";
import { CLIENTE_POR_DEFECTO, claveCliente, useClientes, opcionesDeClientes } from "../../utils/clientes";

// El cliente de los lotes que empiezan con "Country Altos San Pablo" (10/11/2026).
const CLIENTE_COUNTRY = "Altos de San Pablo";
import { guardarConReglaHorometro, etiquetaFuente } from "../../utils/horometro";
import { useSinGuardar } from "../../utils/sinGuardar";
import {
  desviosDelParte,
  mapaDeAdmisibles,
  SEMAFORO,
  textoDesvio,
  DESVIO_AMARILLO,
  DESVIO_ROJO,
} from "../../utils/desvios";
import {
  LOTE_ALAMBRADOS,
  OBSERVACION_ALAMBRADOS,
  esLoteAlambrados,
  sonAlambrados,
  textoTancadas,
  observacionEscrita,
} from "../../utils/alambrados";

const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

const FORM_VACIO = {
  fecha: "",
  persona: "",
  cc: "",
  // El cliente define con qué precio de Variables se paga la tarea
  // (04/10/2026). Viene puesto en Citrusvil.
  cliente: CLIENTE_POR_DEFECTO,
  horaIngreso: "",
  horaEgreso: "",
  // El segundo tramo del día, solo en San Pablo.
  horaIngreso2: "",
  horaEgreso2: "",
  horomIngreso: "",
  horomSalida: "",
  lote: "",
  // Si el trabajo quedó terminado; arranca en proceso.
  terminado: false,
  // Los lotes que se suman al primero cuando en el día se hizo más de uno
  // (07/10/2026), cada uno con su estado: [{ lote, terminado }].
  otrosLotes: [],
  observacion: "",
  tarea: "",
  cantidad: "",
  // Las tancadas del perímetro de los alambrados (31/12/2026): se cargan en
  // Cantidad y las plantas las calcula el backend.
  tancadas: "",
  combustible: "",
  turbo: "",
  combTurbo: "",
  // El ayudamemoria de la mañana (30/09/2026): se guarda con lo que se sabe
  // hasta ahí, sin validar, y se completa al terminar la jornada.
  provisorio: false,
  // Colchón de horas (08/11/2026): el círculo "Colch. Hs.", solo en Horas La
  // Martina. Prendido, las observaciones son obligatorias.
  colchonHs: false,
};

// Los avisos de esta pantalla van chicos: la carga es rápida y repetitiva, y
// un cartel grande tapa la planilla en cada parte que se guarda.
const avisar = (opciones) =>
  Swal.fire({
    width: "330px",
    padding: "0.85rem",
    customClass: { popup: "swal-compacto" },
    ...opciones,
  });

const soloFecha = (iso) => (iso || "").slice(0, 10);

// Horómetro que no anda (03/11/2026). Devuelve, por parte, los motivos por los
// que se sospecha; sin motivos el CC va normal. Se marca cuando:
//  - entrada y salida son iguales;
//  - la salida es la misma que la del parte anterior de ese CC (no avanzó de
//    un día al siguiente);
//  - el horómetro dio 1 hora y el total de horas del parte se aleja más de 3.
// Sin alguno de los dos valores no hay con qué comparar y no se marca.
const DIFERENCIA_MAXIMA_HS = 3;
const vacioHorom = (v) => v === null || v === undefined || v === "";

const motivosHorometro = (partes) => {
  const motivos = new Map();
  const sumar = (p, texto) => motivos.set(p._id, [...(motivos.get(p._id) || []), texto]);

  const porCC = new Map();
  for (const p of partes) {
    const cc = p.cc?._id || p.cc;
    if (!cc || vacioHorom(p.horomIngreso) || vacioHorom(p.horomSalida)) continue;
    const entrada = Number(p.horomIngreso);
    const salida = Number(p.horomSalida);

    if (entrada === salida) sumar(p, "Marca lo mismo a la entrada y a la salida");

    const horasCC = calcularHorasCC(entrada, salida);
    const total = Number(p.totalHoras) || 0;
    if (horasCC === 1 && Math.abs(total - horasCC) > DIFERENCIA_MAXIMA_HS) {
      sumar(p, `Dio 1 hora contra ${total} hs de jornada`);
    }

    if (!porCC.has(cc)) porCC.set(cc, []);
    porCC.get(cc).push(p);
  }

  // El orden es el de la máquina: por fecha y, en el mismo día, por la hora de
  // entrada del parte.
  for (const lista of porCC.values()) {
    lista.sort(
      (a, b) =>
        soloFecha(a.fecha).localeCompare(soloFecha(b.fecha)) ||
        (a.horaIngreso || "").localeCompare(b.horaIngreso || "")
    );
    for (let i = 1; i < lista.length; i++) {
      const anterior = lista[i - 1];
      if (Number(lista[i].horomSalida) === Number(anterior.horomSalida)) {
        sumar(lista[i], `Repite la salida del parte del ${formatFecha(anterior.fecha)}`);
      }
    }
  }
  return motivos;
};

// Corte grueso entre los tres bloques de la planilla: el turno, lo que pasó en
// el centro de costo y el detalle de la tarea. Va por clase porque index.css
// pisa los bordes de th/td con !important.
const SEP = "sep-bloque";

// Las columnas de texto largo (personal, cliente, lote, observaciones y
// tarea) parten en renglones en vez de ensanchar la tabla: así entra en el
// ancho de la pantalla sin scroll lateral (24/09/2026).
const AJUSTA = { whiteSpace: "normal", wordBreak: "break-word", minWidth: "70px" };

// Los nombres van dentro del html del cartel: se escapan.
const escaparHtml = (texto) =>
  String(texto ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const nfDesvio = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

// Cada tipo de desvío con su ícono (27/09/2026): el surtidor para el consumo
// y el triángulo para el rendimiento, así se distinguen de un vistazo.
const TIPOS_DE_DESVIO = {
  consumo: { icono: "bi-fuel-pump-fill", titulo: "Desvío de consumo" },
  rendimiento: { icono: "bi-exclamation-triangle-fill", titulo: "Desvío de rendimiento" },
};

/**
 * Los avisos al lado del personal cuando el parte se desvió del admisible de
 * su tarea (27/09/2026), con el mismo criterio que el informe del mes: uno
 * por tipo (consumo y rendimiento), cada uno rojo o amarillo según su peor
 * desvío. Al tocarlo se detalla cada desvío de ese tipo con su admisible.
 */
const AlertaDesvio = ({ parte, desvios }) => (
  <>
    {Object.keys(TIPOS_DE_DESVIO).map((tipo) => {
      const delTipo = desvios.filter((d) => d.tipo === tipo);
      return delTipo.length ? <IconoDesvio key={tipo} parte={parte} desvios={delTipo} tipo={tipo} /> : null;
    })}
  </>
);

const IconoDesvio = ({ parte, desvios, tipo }) => {
  const { icono, titulo } = TIPOS_DE_DESVIO[tipo];
  const peor = desvios[0].color;
  const ver = () => {
    const filas = desvios
      .map(
        (d) => `
        <tr>
          <td style="text-align:left;padding:5px 8px;border-bottom:1px solid #e2e8f0">
            <div style="font-weight:600">${escaparHtml(d.medida)}</div>
            ${d.nota ? `<div style="color:#64748b;font-size:0.72rem;line-height:1.35;margin-top:2px">${escaparHtml(d.nota)}</div>` : ""}
          </td>
          <td style="padding:5px 8px;white-space:nowrap;text-align:center;border-bottom:1px solid #e2e8f0"><b>${nfDesvio.format(d.real)}</b> ${escaparHtml(d.unidad)}</td>
          <td style="padding:5px 8px;white-space:nowrap;text-align:center;border-bottom:1px solid #e2e8f0">${nfDesvio.format(d.admisible)} ${escaparHtml(d.unidad)}</td>
          <td style="padding:5px 8px;white-space:nowrap;text-align:center;border-bottom:1px solid #e2e8f0">
            <span style="padding:1px 8px;border-radius:999px;font-weight:700;
              background:${SEMAFORO[d.color].backgroundColor};color:${SEMAFORO[d.color].color}">
              ${textoDesvio(d.desvio)}
            </span>
          </td>
        </tr>`
      )
      .join("");
    Swal.fire({
      icon: "warning",
      iconColor: SEMAFORO[peor].color,
      title: titulo,
      // Ancho para que la explicación de cada desvío entre en pocos renglones;
      // en un celular ocupa casi toda la pantalla.
      width: "min(820px, 96vw)",
      html: `
        <div style="font-size:0.84rem;line-height:1.45;text-align:left">
          <div style="margin-bottom:.5rem">
            <b>${escaparHtml(parte.persona?.apellidoNombre || "")}</b> —
            ${escaparHtml(parte.tarea?.tarea || "")}
            ${parte.cc?.cc ? ` · CC ${escaparHtml(parte.cc.cc)}` : ""}
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:0.8rem">
            <thead>
              <tr style="background:#1b4332;color:#fff">
                <th style="text-align:left;padding:5px 8px;width:55%">Medida</th>
                <th style="padding:5px 8px;text-align:center">Real</th>
                <th style="padding:5px 8px;text-align:center">Admisible</th>
                <th style="padding:5px 8px;text-align:center">Desvío</th>
              </tr>
            </thead>
            <tbody>${filas}</tbody>
          </table>
          <div style="color:#64748b;font-size:0.72rem;margin-top:.6rem">
            Amarillo: más del ${DESVIO_AMARILLO} % en contra · Rojo: más del ${DESVIO_ROJO} % en contra.
            ${
              tipo === "consumo"
                ? "En contra es gastar de más. El gasoil que se carga al llenar el tanque es lo que la máquina gastó desde el llenado anterior: por eso el consumo se mide entre dos llenados y no por día."
                : "En contra es producir de menos."
            }
          </div>
        </div>`,
      confirmButtonText: "Cerrar",
      confirmButtonColor: "#1b4332",
    });
  };
  return (
    <i
      role="button"
      tabIndex={0}
      className={`bi ${icono} ms-1`}
      style={{ color: peor === "rojo" ? "#dc2626" : "#eab308", cursor: "pointer" }}
      title={`${titulo}: toque para ver el detalle`}
      onClick={ver}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && ver()}
    ></i>
  );
};

const hoyStr = () => {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
};

const formatFecha = (iso) => {
  const [a, m, d] = soloFecha(iso).split("-");
  return d ? `${d}/${m}/${a}` : "—";
};

// Mismo cálculo que hace el backend, para mostrar el total mientras se carga.
// "HH:mm" -> minutos desde la medianoche. Devuelve null si no es una hora.
const aMinutos = (h) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec((h || "").trim());
  if (!m) return null;
  const hs = Number(m[1]);
  const min = Number(m[2]);
  return hs > 23 || min > 59 ? null : hs * 60 + min;
};

// Los minutos de un tramo. Si el egreso es anterior al ingreso el turno cruzó
// la medianoche (22:00 → 06:00 son 8 horas, no -16).
const minutosDelTramo = (ingreso, egreso) => {
  const i = aMinutos(ingreso);
  const e = aMinutos(egreso);
  if (i === null || e === null) return 0;
  return e >= i ? e - i : 1440 - i + e;
};

const calcularHoras = (ingreso, egreso) =>
  Math.round((minutosDelTramo(ingreso, egreso) / 60) * 100) / 100;

/**
 * Los dos tramos del día no se pueden pisar: el segundo arranca cuando terminó
 * el primero. Es la misma cuenta que hace el backend (`tramosSeSolapan` en
 * partes.controller.js): todo se mide desde la Entrada 1, así también vale
 * para un turno que cruzó la medianoche.
 *
 * Con la Salida 1 sin cargar no hay nada que controlar: ese tramo todavía no
 * dura nada.
 */
const AVISO_SOLAPE = "El segundo tramo se pisa con el primero: la Entrada 2 tiene que ser posterior a la Salida 1";

// Dos nombres de lote son el mismo si coinciden sus letras y números: "L 12",
// "l12" y "L-12" son el mismo lote. Es la misma regla del padrón y del backend.
const comparable = (valor) =>
  (valor || "")
    .toString()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

// La tarea del círculo "Colch. Hs." (08/11/2026), por el nombre: "Horas La
// Martina" escrita de cualquier manera. El back controla lo mismo.
const esHorasLaMartina = (nombre) => comparable(nombre) === "horaslamartina";

// La cantidad de un parte con Colch. Hs.: fondo amarillo y letra roja solo
// detrás del número, no en toda la celda, como el resto de los destacados.
const ESTILO_COLCHON = { color: "#dc2626", fontWeight: 700, backgroundColor: "#fef08a" };

/**
 * El desmalezado va con la unidad en la que está medido el lote (23/09/2026):
 * un lote en hectáreas se desmaleza "x Ha" y no "Mecánico", y uno en plantas
 * al revés. Un lote sin medida o fuera del padrón no se controla. Devuelve
 * `{ lote, tarea, medida, correcta }` o null si está bien. Es la misma regla
 * de `desmalezadoFueraDeUnidad` en el backend.
 */
const desmalezadoFueraDeUnidad = ({ lote, tarea }, lotes, tareas) => {
  const delPadron = tareas.find((t) => t._id === tarea);
  if (!delPadron || !comparable(delPadron.tarea).includes("desmalezado")) return null;
  const buscado = comparable(lote);
  const delLote = buscado && lotes.find((l) => comparable(l.nombre) === buscado);
  if (!delLote) return null;

  const enHectareas = delLote.hectareas != null && delLote.plantas == null;
  const enPlantas = delLote.plantas != null && delLote.hectareas == null;
  const unidad = comparable(delPadron.unidad);
  const tareaEnHectareas = unidad.startsWith("hectarea") || unidad === "ha";
  const tareaEnPlantas = unidad.startsWith("planta");

  if (enHectareas && tareaEnPlantas) {
    return { lote: delLote.nombre, tarea: delPadron.tarea, medida: "hectáreas", correcta: "desmalezado x Ha" };
  }
  if (enPlantas && tareaEnHectareas) {
    return { lote: delLote.nombre, tarea: delPadron.tarea, medida: "plantas", correcta: "desmalezado mecánico" };
  }
  return null;
};

/**
 * Varios lotes en un parte tienen que estar medidos en la misma unidad
 * (04/11/2026): plantas con plantas, hectáreas con hectáreas. Devuelve
 * `{ enPlantas, enHectareas }` si se mezclan, o null. Un lote sin medida o
 * fuera del padrón no se controla. Es la misma regla de
 * `lotesConMedidasMezcladas` en el backend.
 */
const lotesMezclados = (elegidos, lotes) => {
  if (elegidos.length < 2) return null;
  const enPlantas = [];
  const enHectareas = [];
  elegidos.forEach(({ lote }) => {
    const delLote = lotes.find((l) => comparable(l.nombre) === comparable(lote));
    if (!delLote) return;
    if (delLote.plantas != null && delLote.hectareas == null) enPlantas.push(delLote.nombre);
    if (delLote.hectareas != null && delLote.plantas == null) enHectareas.push(delLote.nombre);
  });
  return enPlantas.length && enHectareas.length ? { enPlantas, enHectareas } : null;
};

// El aviso de lotes mezclados: sugiere un parte por unidad.
const avisarLotesMezclados = ({ enPlantas, enHectareas }) => {
  const lista = (nombres) => nombres.map((n) => `<b>${escaparHtml(n)}</b>`).join(", ");
  avisar({
    icon: "error",
    title: "Lotes con distinta unidad",
    html: `
      <div style="text-align:left;font-size:0.84rem;line-height:1.5">
        <div>No se pueden poner juntos lotes en plantas y en hectáreas.</div>
        <div style="margin-top:.4rem">Cargá la tarea en filas separadas, una por unidad:</div>
        <div style="margin-top:.3rem">• Plantas: ${lista(enPlantas)}</div>
        <div>• Hectáreas: ${lista(enHectareas)}</div>
      </div>`,
  });
};

// Días entre dos días ("AAAA-MM-DD"). Se comparan como mediodía UTC para que
// no los mueva ningún horario de verano.
const diasEntre = (desde, hasta) =>
  Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86400000);

// Hasta cuántos días después del cierre se avisa. Más adelante es una segunda
// pasada y no hay nada que revisar (22/09/2026).
const DIAS_DE_AVISO = 3;

/**
 * El cierre de un lote que ya se dio por terminado con esa misma tarea, si lo
 * que se está cargando cae **dentro de los tres días siguientes**. Terminado un
 * lote no se vuelve a trabajar en él: al otro día es casi siempre un error de
 * carga, y eso es lo que se avisa. Un mes después es una segunda pasada normal,
 * que además se paga aparte, así que no se dice nada (22/09/2026).
 *
 * Se avisa en vez de no dejar guardar porque incluso al día siguiente puede ser
 * un remate legítimo del lote.
 */
/**
 * Los lotes de un parte, cada uno con su estado. Un parte de varios lotes
 * (07/10/2026) los trae en `lotes`; uno común tiene el suyo en `lote`. Es la
 * misma regla de `lotesDelParte` en el backend.
 */
const lotesDelParte = (p) => {
  if (Array.isArray(p?.lotes) && p.lotes.length) return p.lotes;
  return (p?.lote || "").trim() ? [{ lote: p.lote, terminado: Boolean(p.terminado) }] : [];
};

// En herbicida, desmalezado (10/12/2026) y pulverizado con arco (24/12/2026)
// el lote es obligatorio. Si no
// corresponde ninguno se elige "-", que es una opción más de la lista.
const SIN_LOTE = "-";
const TAREAS_CON_LOTE_OBLIGATORIO = ["herbicida", "desmalezado", "pulverizado con arco"];
const pideLote = (nombreTarea) => {
  const limpio = (nombreTarea || "").toString().normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return TAREAS_CON_LOTE_OBLIGATORIO.some((t) => limpio.includes(t));
};

// Los lotes del formulario: el primero y los que se sumaron, sin los vacíos.
const lotesDelForm = (form) =>
  [{ lote: form.lote, terminado: form.terminado }, ...(form.otrosLotes || [])].filter((l) =>
    String(l.lote || "").trim()
  );

/**
 * Si el lote de una jornada ya está completo (07/10/2026): hay un cierre de ese
 * lote con esa tarea el mismo día o después. `cierres` trae el último cierre de
 * cada lote, y toda jornada hasta ese día cae en un grupo ya terminado.
 */
const loteCompleto = (lote, tarea, fecha, cierres) => {
  const buscado = comparable(lote);
  if (!buscado || !tarea || !fecha) return false;
  const dia = String(fecha).slice(0, 10);
  return cierres.some(
    (c) => comparable(c.lote) === buscado && String(c.tarea) === String(tarea) && c.fecha >= dia
  );
};

const cierreDelLote = ({ lote, tarea, fecha }, cierres) => {
  const buscado = comparable(lote);
  if (!buscado || !tarea || !fecha) return null;
  const cierre = cierres.find(
    (c) => comparable(c.lote) === buscado && String(c.tarea) === String(tarea)
  );
  if (!cierre) return null;
  const dias = diasEntre(cierre.fecha, fecha.slice(0, 10));
  return dias > 0 && dias <= DIAS_DE_AVISO ? { ...cierre, dias } : null;
};

const tramosSeSolapan = ({ horaIngreso, horaEgreso, horaIngreso2, horaEgreso2 }) => {
  const inicio1 = aMinutos(horaIngreso);
  const inicio2 = aMinutos(horaIngreso2);
  if (inicio1 === null || inicio2 === null) return false;

  // Tampoco puede arrancar antes que el primero: eso es la jornada cargada al
  // revés. La única vez que vale es cuando el primero cruzó la medianoche,
  // porque ahí las 03:00 del segundo son más tarde que las 22:00 del primero.
  const fin1 = aMinutos(horaEgreso);
  const cruzaMedianoche = fin1 !== null && fin1 < inicio1;
  if (!cruzaMedianoche && inicio2 < inicio1) return true;

  // Cuánto después de la Entrada 1 arranca el segundo tramo.
  const despues = (inicio2 - inicio1 + 1440) % 1440;
  if (despues < minutosDelTramo(horaIngreso, horaEgreso)) return true;

  // Y no puede dar la vuelta al reloj y pisar al primero por el otro lado.
  return despues + minutosDelTramo(horaIngreso2, horaEgreso2) > 1440;
};

const calcularHorasCC = (ingreso, salida) => {
  const i = Number(ingreso);
  const s = Number(salida);
  if (!Number.isFinite(i) || !Number.isFinite(s) || s <= i) return 0;
  return Math.round((s - i) * 100) / 100;
};

/**
 * Desplegable de filtro con el formato del resto del proyecto: se pinta en
 * rojo cuando está activo y suma una cruz para limpiarlo.
 *
 * Va sobre `SelectBuscador` y no sobre un `<select>` nativo porque el nativo
 * solo salta a la opción que EMPIEZA con lo tipeado: acá las listas de
 * personal y de tareas son largas y se buscan por cualquier parte del texto.
 *
 * Adentro, "sin filtro" es el string `vacio` ("Todos" / "Todas"); el buscador
 * usa "" para eso, así que se traduce en el borde.
 */
const FiltroSelect = ({ etiqueta, ancho, valor, vacio, onChange, opciones }) => {
  const activo = valor !== vacio;
  return (
    // minWidth 0 para que el filtro pueda achicarse: si no, el ancho mínimo
    // del select empuja la fila y los últimos filtros bajan a un segundo
    // renglón.
    <div className="d-flex align-items-center gap-1" style={{ minWidth: 0 }}>
      <span className="fw-bold text-dark small flex-shrink-0" style={{ fontSize: "0.75rem" }}>
        {etiqueta}:
      </span>
      <div className="d-flex align-items-center" style={{ width: ancho, minWidth: 0 }}>
        <div style={{ flex: "1 1 auto", minWidth: 0 }}>
          <SelectBuscador
            opciones={opciones.map(([id, texto]) => ({ valor: id, texto }))}
            valor={activo ? valor : ""}
            onChange={(v) => onChange(v || vacio)}
            vacio={vacio}
            placeholder={vacio}
            className={`rounded-3 ${activo ? "rounded-end-0 border-end-0 fw-bold filtro-activo" : ""}`}
            style={{
              fontSize: "0.82rem",
              height: "32px",
              padding: "3px 24px 3px 8px",
              color: activo ? "#dc2626" : "#1e293b",
              fontWeight: activo ? "700" : "normal",
            }}
          />
        </div>
        {activo && (
          <button
            className="btn btn-sm btn-outline-secondary border-start-0 rounded-start-0 d-flex align-items-center justify-content-center flex-shrink-0"
            type="button"
            onClick={() => onChange(vacio)}
            title={`Limpiar filtro ${etiqueta.toLowerCase()}`}
            style={{ padding: "0 6px", height: "32px" }}
          >
            <i className="bi bi-x" style={{ fontSize: "0.9rem" }}></i>
          </button>
        )}
      </div>
    </div>
  );
};

/**
 * La planilla de carga de partes de un mes.
 *
 * Es la misma para los dos campos: cambia el establecimiento con el que se
 * piden y se guardan los partes y el período. En San Pablo el día se corta al
 * mediodía, así que el turno tiene dos tramos (`dosTurnos`) y el trabajo se
 * marca como en proceso o terminado (`conEstado`). Berdina (la clave
 * `caspinchango`) no lleva ninguna de las dos cosas (17/09/2026).
 */
/**
 * El círculo de estado del trabajo: verde con la tilde si está terminado, rojo
 * con la cruz si sigue en proceso. Es el mismo de Reparaciones San Pablo.
 */
function CirculoEstado({
  terminado,
  onClick,
  deshabilitado = false,
  tamano = 20,
  inactivo = false,
  // En la tabla el círculo solo muestra cómo está: el estado se cambia
  // editando el parte (18/09/2026). Va como span y no como botón apagado para
  // que se lea igual de bien que el resto de la fila.
  soloLectura = false,
  // El lote ya se completó en otra jornada (07/10/2026): esta quedó en proceso
  // pero el lote está terminado, así que va en gris y no en rojo.
  completo = false,
}) {
  const color = inactivo ? "#cbd5e1" : terminado ? "#15803d" : completo ? "#94a3b8" : "#dc2626";
  const estado = inactivo
    ? "Esta tarea no lleva estado"
    : terminado
      ? "Terminado"
      : completo
        ? "Lote completo: lo terminó otra jornada"
        : "En proceso";
  // El lote completo va sin relleno: solo el borde y la cruz en gris.
  const hueco = completo && !terminado && !inactivo;
  const estilo = {
    width: `${tamano}px`,
    height: `${tamano}px`,
    borderRadius: "50%",
    border: `2px solid ${color}`,
    backgroundColor: hueco ? "transparent" : color,
    color: hueco ? color : "#fff",
    cursor: deshabilitado || inactivo || soloLectura ? "default" : "pointer",
    opacity: deshabilitado && !inactivo ? 0.6 : 1,
    flexShrink: 0,
  };
  const tilde = (
    <i
      className={`bi ${terminado ? "bi-check-lg" : "bi-x-lg"}`}
      style={{ fontSize: `${tamano * (terminado ? 0.65 : 0.5)}px`, lineHeight: 1 }}
    ></i>
  );

  if (soloLectura) {
    return (
      <span
        title={inactivo ? estado : `${estado} — se cambia editando el parte`}
        className="d-inline-flex align-items-center justify-content-center p-0"
        style={estilo}
      >
        {tilde}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={deshabilitado}
      title={estado}
      className="d-inline-flex align-items-center justify-content-center p-0"
      style={estilo}
    >
      {tilde}
    </button>
  );
}

function ProduccionCertificadoMes({
  establecimiento = "caspinchango",
  dosTurnos = false,
  conEstado = false,
  // El lote sale del padrón de Variables › Lotes en vez de escribirse a mano.
  conPadronDeLotes = false,
  // Tareas que llevan estado (en proceso / terminado). Vacío, lo llevan todas
  // las de la pantalla que tenga `conEstado`.
  tareasConEstado = [],
  tareasDestacadas = [],
  // Tareas que se cargan sin cantidad: alcanza con que el nombre las contenga
  // ("desmalezado" toma todos los desmalezados). Vacío, la cantidad es
  // obligatoria siempre.
  tareasSinCantidad = [],
}) {
  const { anio, mes } = useParams();
  const navigate = useNavigate();
  const { puede } = usePermisos();

  // Carga gasoil: el formulario de ingreso de Compras › Gasoil, abierto acá.
  const campoGasoilDeEstab = campoDeEstablecimiento(establecimiento);
  const [cargandoGasoil, setCargandoGasoil] = useState(false);
  const { pathname } = useLocation();
  // Todas las llamadas de partes y de períodos van con el establecimiento.
  const qEstab = `establecimiento=${establecimiento}`;
  const [periodo, setPeriodo] = useState({ desde: "", hasta: "" });
  const [cerrado, setCerrado] = useState(false);
  const [fechaCierre, setFechaCierre] = useState(null);
  const [partes, setPartes] = useState([]);
  // Los valores admisibles por tarea: con ellos se marca el parte cuyo día se
  // desvió (27/09/2026). Son los mismos para todos los campos y meses.
  const [admisibles, setAdmisibles] = useState(new Map());
  useEffect(() => {
    fetch("/api/admisibles")
      .then((res) => (res.ok ? res.json() : []))
      .then((lista) => setAdmisibles(mapaDeAdmisibles(lista)))
      .catch(() => setAdmisibles(new Map()));
  }, []);
  // Los precios del campo: con ellos se marca la cantidad de los días de alto
  // rendimiento (02/10/2026).
  const [variables, setVariables] = useState([]);
  useEffect(() => {
    fetch(`/api/variables?establecimiento=${establecimiento}`)
      .then((res) => (res.ok ? res.json() : []))
      .then((lista) => setVariables(Array.isArray(lista) ? lista : []))
      .catch(() => setVariables([]));
  }, [establecimiento]);
  // Los partes de los días de alto rendimiento: la misma cuenta del informe.
  const enAltoRendimiento = useMemo(
    () => partesEnAltoRendimiento(partes, variables, establecimiento),
    [partes, variables, establecimiento]
  );
  const [personal, setPersonal] = useState([]);
  // "Uso interno" es un renglón del padrón de personal con la marca
  // `usoInterno` (27/10/2026).
  const esUsoInterno = (id) => Boolean(id) && personal.some((p) => p._id === id && p.usoInterno);
  const [centros, setCentros] = useState([]);
  const [tareas, setTareas] = useState([]);
  const [lotes, setLotes] = useState([]);
  // Los lotes que ya se dieron por terminados, con la tarea y la fecha del
  // cierre: `[{ lote, tarea, fecha }]`.
  const [cierresDeLotes, setCierresDeLotes] = useState([]);
  // El cursor está en Cantidad: con los alambrados muestra el cartel de las
  // tancadas (31/12/2026).
  const [enCantidad, setEnCantidad] = useState(false);

  const [busqueda, setBusqueda] = useState("");
  const [filtroFecha, setFiltroFecha] = useState("");
  const [filtroPersona, setFiltroPersona] = useState("Todos");
  const [filtroTarea, setFiltroTarea] = useState("Todas");
  // La guía de tareas (04/11/2026), del "?" al lado de Tarea en la carga.
  const [verGuiaTareas, setVerGuiaTareas] = useState(false);
  const [filtroCC, setFiltroCC] = useState("Todos");
  const [filtroTurbo, setFiltroTurbo] = useState("Todos");
  // Arranca en "Todos": filtrar por un cliente escondería los partes del otro.
  const [filtroCliente, setFiltroCliente] = useState("Todos");
  // Solo los partes con alarma de desvío (consumo o rendimiento), 27/09/2026.
  const [soloAlarmas, setSoloAlarmas] = useState(false);
  // Solo los partes provisorios, los que quedan por completar (30/09/2026).
  const [soloProvisorios, setSoloProvisorios] = useState(false);

  const [form, setForm] = useState(FORM_VACIO);
  const [editando, setEditando] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const refPersona = useRef(null);

  // Un parte a medio cargar o en edición frena la recarga sola por versión
  // nueva. La fecha y el cliente no cuentan: quedan puestos entre parte y parte.
  useSinGuardar(
    Boolean(editando) ||
      Object.entries(form).some(
        ([campo, valor]) =>
          !["fecha", "cliente", "terminado", "provisorio"].includes(campo) && String(valor ?? "").trim() !== ""
      )
  );

  // Último pedido del horómetro de entrada ("cc|fecha"): una respuesta vieja
  // no pisa lo que ya cambió en pantalla.
  const ccPedido = useRef(null);
  // El valor que puso el sistema en Horóm. entra. Si el que está en el campo
  // es otro, lo escribió una persona y no se toca.
  const horomAuto = useRef("");
  // De dónde salió ese valor ({ horometro, fecha, fuente, campo }): puede ser
  // de otro parte, pero también de un service, una reparación o una visita.
  const [origenHorom, setOrigenHorom] = useState(null);
  const [ccTexto, setCcTexto] = useState("");

  const titulo = `${MESES[Number(mes) - 1] || ""} ${anio}`;
  // Clave del certificado ("2026-08"): marca los partes con fecha posterior al
  // cierre que se dejaron en este mes con una explicación.
  const clavePeriodo = `${anio}-${String(mes).padStart(2, "0")}`;
  const nombreMes = MESES[Number(mes) - 1] || "";
  const mesSiguiente = MESES[Number(mes) % 12] || "";

  // ── carga de datos ────────────────────────────────────────────────
  const cargarPeriodo = async () => {
    try {
      const res = await fetch(`/api/periodos/${anio}/${mes}?${qEstab}`);
      const data = await res.json();
      const estaCerrado = Boolean(data.cerrado);
      setCerrado(estaCerrado);
      setFechaCierre(soloFecha(data.fechaCierre) || null);
      // El "hasta" es la fecha de cierre (por defecto el 25), también con la
      // certificación abierta: nada posterior entra en este mes salvo que se
      // lo deje con una explicación.
      const rango = { desde: soloFecha(data.desde), hasta: soloFecha(data.hasta) };
      setPeriodo(rango);
      return rango;
    } catch {
      return null;
    }
  };

  const cargarPartes = async (rango) => {
    if (!rango?.desde || !rango?.hasta) return;
    try {
      const res = await fetch(
        `/api/partes?desde=${rango.desde}&hasta=${rango.hasta}&periodo=${clavePeriodo}&${qEstab}`
      );
      const data = res.ok ? await res.json() : [];
      setPartes(Array.isArray(data) ? data : []);
    } catch {
      setPartes([]);
    }
  };

  // El consumo entre cargas de cada parte (27/09/2026), para el triángulo de
  // desvíos. Guardar, editar o borrar un parte puede mover los tramos de su
  // máquina, así que se vuelve a pedir cada vez que cambian los partes. Si
  // llega una respuesta vieja después de una nueva, se descarta.
  const [consumos, setConsumos] = useState({});
  const pedidoConsumos = useRef(0);
  useEffect(() => {
    // Sin partes no hay nada que pedir; lo que haya quedado va por id de parte
    // y no molesta.
    if (!periodo.desde || !periodo.hasta || partes.length === 0) return;
    const pedido = ++pedidoConsumos.current;
    fetch(
      `/api/partes/consumos?desde=${periodo.desde}&hasta=${periodo.hasta}&periodo=${clavePeriodo}&${qEstab}`
    )
      .then((res) => (res.ok ? res.json() : {}))
      .then((data) => pedido === pedidoConsumos.current && setConsumos(data || {}))
      .catch(() => pedido === pedidoConsumos.current && setConsumos({}));
  }, [partes, periodo.desde, periodo.hasta, clavePeriodo, qEstab]);

  // El backend devuelve el parte recién guardado ya poblado, así que se lo
  // acomoda en la lista que está en pantalla en lugar de volver a pedir todo
  // el período: esa recarga era casi un segundo de espera después de cada
  // alta. El orden es el mismo que usa el backend: por fecha y, dentro del
  // día, por orden de carga.
  const ubicarParte = (parte, rango) => {
    const dia = soloFecha(parte.fecha);
    setPartes((actuales) => {
      const resto = actuales.filter((x) => x._id !== parte._id);
      // Un parte fuera del período no pertenece a esta planilla, salvo que se
      // lo haya dejado en este mes con una explicación.
      const fuera = rango?.desde && rango?.hasta && (dia < rango.desde || dia > rango.hasta);
      if (fuera && parte.periodo !== clavePeriodo) return resto;
      return [...resto, parte].sort(
        (a, b) =>
          soloFecha(a.fecha).localeCompare(soloFecha(b.fecha)) ||
          String(a.createdAt || "").localeCompare(String(b.createdAt || ""))
      );
    });
  };

  const cargarPadrones = async () => {
    const pedir = async (url) => {
      try {
        const res = await fetch(url);
        const data = res.ok ? await res.json() : [];
        return Array.isArray(data) ? data : [];
      } catch {
        return [];
      }
    };
    // Los padrones son independientes: pedirlos en fila era esperar varias
    // veces la misma ida y vuelta al servidor.
    const [personas, centrosCosto, listaTareas, padronLotes, cierres] = await Promise.all([
      pedir("/api/personal"),
      pedir("/api/centros-costo"),
      pedir("/api/tareas"),
      // Los lotes son del campo y solo los usa la planilla que los tiene.
      conPadronDeLotes ? pedir(`/api/lotes?${qEstab}`) : Promise.resolve([]),
      // Los lotes que ya se terminaron, para avisar si se carga trabajo
      // después del cierre. Vienen todos de una vez: son pocos y así no hay
      // que preguntar en cada parte que se guarda.
      conEstado ? pedir(`/api/partes/cierres-de-lotes?${qEstab}`) : Promise.resolve([]),
    ]);
    setPersonal(personas);
    setCentros(centrosCosto);
    setTareas(listaTareas);
    setLotes(padronLotes);
    setCierresDeLotes(cierres);
  };

  // Solo el listado de cierres, para después de marcar o desmarcar un lote.
  const cargarCierres = async () => {
    if (!conEstado) return;
    try {
      const res = await fetch(`/api/partes/cierres-de-lotes?${qEstab}`);
      const data = res.ok ? await res.json() : [];
      setCierresDeLotes(Array.isArray(data) ? data : []);
    } catch {
      // Sin el listado no se avisa nada, pero la planilla sigue andando.
    }
  };
  useEffect(() => {
    (async () => {
      // Los padrones no dependen del período, así que salen junto con él en
      // vez de esperarlo: era una ida y vuelta de más contra un cluster que
      // está lejos. Los partes sí necesitan el rango.
      const [rango] = await Promise.all([cargarPeriodo(), cargarPadrones()]);
      await cargarPartes(rango);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anio, mes]);

  // ── período ───────────────────────────────────────────────────────
  // Qué se corrió en los meses de al lado al guardar un corte, para contarlo
  // en pantalla. Null si no se tocó ninguno.
  const cortesCorridos = (guardado) => {
    if (!guardado?.cierreAnterior && !guardado?.inicioSiguiente) return null;
    const lineas = [];
    if (guardado.cierreAnterior) {
      const mesAnterior = MESES[(Number(mes) + 10) % 12] || "";
      lineas.push(
        `El cierre de <b>${mesAnterior}</b> pasó al <b>${formatFecha(guardado.cierreAnterior)}</b>` +
          (guardado.anteriorCerrado ? ` (${mesAnterior} está cerrado).` : ".")
      );
    }
    if (guardado.inicioSiguiente) {
      const mesSiguiente = MESES[Number(mes) % 12] || "";
      lineas.push(
        `El inicio de <b>${mesSiguiente}</b> pasó al <b>${formatFecha(guardado.inicioSiguiente)}</b>` +
          (guardado.siguienteCerrado ? ` (${mesSiguiente} está cerrado).` : ".")
      );
    }
    const n = guardado.partesMovidos || 0;
    if (n) lineas.push(`<b>${n}</b> parte${n === 1 ? "" : "s"} cambi${n === 1 ? "ó" : "aron"} de mes.`);
    return lineas.map((l) => `<div>${l}</div>`).join("");
  };

  const guardarPeriodo = async () => {
    if (cerrado) return;
    if (!periodo.desde || !periodo.hasta) return;
    try {
      const res = await fetch(`/api/periodos/${anio}/${mes}?${qEstab}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(periodo),
      });
      if (res.ok) {
        const guardado = await res.json().catch(() => ({}));
        await cargarPartes(periodo);
        // Entre dos meses hay un solo corte: si el backend corrió el mes de al
        // lado, se avisa.
        const corrido = cortesCorridos(guardado);
        if (corrido) {
          avisar({ icon: "info", title: "Período actualizado", html: corrido });
        } else {
          avisar({ icon: "success", title: "Período actualizado", timer: 1200, showConfirmButton: false });
        }
      } else {
        const err = await res.json();
        avisar({ icon: "error", title: "Error", text: err.error || "No se pudo guardar el período" });
      }
    } catch {
      avisar({ icon: "error", title: "Sin conexión", text: "No se pudo conectar con el servidor" });
    }
  };

  // Guarda el período junto con el estado de cierre y refresca la pantalla.
  const guardarCierre = async (rango, cerrar, fecha) => {
    const res = await fetch(`/api/periodos/${anio}/${mes}?${qEstab}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...rango, cerrado: cerrar, fechaCierre: fecha }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      avisar({ icon: "error", title: "Error", text: err.error || "No se pudo guardar el cierre" });
      return false;
    }
    // La fecha elegida en el modal pasa a ser el "al" de arriba enseguida,
    // sin esperar la recarga.
    const guardado = await res.json().catch(() => null);
    if (guardado?.hasta) {
      setPeriodo({ desde: soloFecha(guardado.desde), hasta: soloFecha(guardado.hasta) });
    }
    const nuevo = await cargarPeriodo();
    await cargarPartes(nuevo);
    // Cerrar en otra fecha corre el inicio del mes siguiente.
    const corrido = cortesCorridos(guardado);
    if (corrido) await avisar({ icon: "info", title: "Corte actualizado", html: corrido });
    return true;
  };

  // Fecha del último parte del rango. Los que se dejaron en este mes con fecha
  // posterior al cierre no cuentan: no dependen del "hasta" y no se caen si se
  // cierra antes.
  const ultimaCarga = useMemo(
    () =>
      partes.reduce((mayor, p) => {
        if (p.periodo === clavePeriodo) return mayor;
        const dia = soloFecha(p.fecha);
        return dia > mayor ? dia : mayor;
      }, ""),
    [partes, clavePeriodo]
  );

  /**
   * El cierre fija el "hasta" del período: si la fecha elegida es anterior a
   * la última carga, los partes posteriores dejan de entrar en la planilla.
   * Por eso cualquier fecha distinta a la propuesta se confirma aparte.
   */
  const confirmarFechaDeCierre = async (fecha) => {
    if (!ultimaCarga || fecha === ultimaCarga) return true;

    const anterior = fecha < ultimaCarga;
    const fuera = anterior
      ? partes.filter((x) => x.periodo !== clavePeriodo && soloFecha(x.fecha) > fecha).length
      : 0;

    const res = await avisar({
      icon: "warning",
      title: "¿Cerrar en esa fecha?",
      width: "380px",
      html: `
        <div style="text-align:left;font-size:0.84rem;line-height:1.5">
          <div>Fecha de cierre elegida: <b>${formatFecha(fecha)}</b></div>
          <div>Último parte cargado: <b>${formatFecha(ultimaCarga)}</b></div>
          <hr style="margin:.55rem 0">
          ${
            anterior
              ? `<div><b>${fuera}</b> parte${fuera === 1 ? "" : "s"} posterior${
                  fuera === 1 ? "" : "es"
                } a esa fecha <b>quedan fuera</b> de la certificación.</div>`
              : `<div>La certificación va a cerrar más allá del último parte cargado.</div>`
          }
        </div>`,
      showCancelButton: true,
      confirmButtonText: "Cerrar igual",
      cancelButtonText: "Corregir la fecha",
      confirmButtonColor: "#b45309",
      cancelButtonColor: "#15803d",
      reverseButtons: true,
    });
    return res.isConfirmed;
  };

  const cerrarCertificacion = async () => {
    // Con partes provisorios no se cierra: lo que se certifica son datos reales.
    const pendientes = partes.filter((p) => p.provisorio).length;
    if (pendientes) {
      avisar({
        icon: "warning",
        title: "Quedan partes provisorios",
        text:
          `${pendientes === 1 ? "Hay 1 parte provisorio" : `Hay ${pendientes} partes provisorios`} en este mes. ` +
          "Complételos con los datos reales antes de cerrar la certificación.",
      });
      return;
    }

    // Viene puesta la fecha de cierre del período (por defecto el 25); se
    // puede cambiar, y si no coincide con el último parte hay que confirmarla.
    // Al corregir se vuelve a preguntar con lo que se había escrito.
    let propuesta = periodo.hasta || ultimaCarga || hoyStr();
    let fecha;

    for (;;) {
      const { value } = await avisar({
        title: "Cerrar certificación",
        text: "Indique la fecha de cierre. Después no se pueden agregar ni modificar partes.",
        input: "date",
        inputValue: propuesta,
        showCancelButton: true,
        confirmButtonColor: "#1b4332",
        cancelButtonColor: "#64748b",
        confirmButtonText: "Cerrar certificación",
        cancelButtonText: "Cancelar",
        inputValidator: (v) => (!v ? "Hay que indicar la fecha de cierre" : undefined),
      });
      if (!value) return;
      propuesta = value;
      if (await confirmarFechaDeCierre(value)) {
        fecha = value;
        break;
      }
    }

    // El cierre fija el "hasta" del período en la fecha elegida.
    const ok = await guardarCierre({ desde: periodo.desde, hasta: fecha }, true, fecha);
    if (ok) {
      avisar({ icon: "success", title: "Certificación cerrada", timer: 1400, showConfirmButton: false });
    }
  };

  const permitirEditar = async () => {
    const result = await avisar({
      title: "¿Permitir editar?",
      text: "La certificación vuelve a quedar abierta para agregar y modificar partes.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#b45309",
      cancelButtonColor: "#64748b",
      confirmButtonText: "Sí, permitir editar",
      cancelButtonText: "Cancelar",
    });
    if (!result.isConfirmed) return;

    const ok = await guardarCierre({ desde: periodo.desde, hasta: periodo.hasta }, false, null);
    if (ok) {
      avisar({ icon: "success", title: "Certificación abierta", timer: 1400, showConfirmButton: false });
    }
  };

  /**
   * A qué certificado va el parte según su fecha. Devuelve los campos que hay
   * que sumarle al guardado, o null si el usuario prefiere corregir la fecha.
   *  - Dentro del período: va a esta planilla.
   *  - Anterior al período: se guarda igual pero no aparece acá; se avisa,
   *    porque si no parece que no se hubiera guardado.
   *  - Posterior a la fecha de cierre: por regla va al mes siguiente. Para
   *    dejarlo en este hay que explicar por qué; la explicación se anota en
   *    observaciones y el parte queda asignado a este certificado.
   */
  const resolverFechaDelParte = async (fecha) => {
    const dia = soloFecha(fecha);
    const porFecha = { periodo: null, motivoFueraDeCierre: "" };
    if (!dia || !periodo.desde || !periodo.hasta) return porFecha;
    if (dia >= periodo.desde && dia <= periodo.hasta) return porFecha;

    if (dia < periodo.desde) {
      const res = await avisar({
        icon: "warning",
        title: "Fecha anterior al período",
        width: "380px",
        html: `
          <div style="text-align:left;font-size:0.84rem;line-height:1.5">
            <div>Fecha del parte: <b>${formatFecha(dia)}</b></div>
            <div>Período de la certificación: <b>${formatFecha(periodo.desde)}</b> al
              <b>${formatFecha(periodo.hasta)}</b></div>
            <hr style="margin:.55rem 0">
            <div>La fecha es <b>anterior</b> al período, así que el parte
              <b>no va a aparecer en esta planilla</b>.</div>
          </div>`,
        showCancelButton: true,
        confirmButtonText: "Guardar igual",
        cancelButtonText: "Corregir la fecha",
        confirmButtonColor: "#b45309",
        cancelButtonColor: "#15803d",
        reverseButtons: true,
      });
      return res.isConfirmed ? porFecha : null;
    }

    // Posterior al cierre. Si el parte ya estaba en este mes con su
    // explicación, se respeta y no se vuelve a preguntar.
    const previo = editando ? partes.find((x) => x._id === editando) : null;
    if (previo?.periodo === clavePeriodo && previo.motivoFueraDeCierre) {
      return { periodo: clavePeriodo, motivoFueraDeCierre: previo.motivoFueraDeCierre };
    }

    const res = await avisar({
      icon: "warning",
      title: "Fecha posterior al cierre",
      width: "420px",
      html: `
        <div style="text-align:left;font-size:0.84rem;line-height:1.5">
          <div>Fecha del parte: <b>${formatFecha(dia)}</b></div>
          <div>Cierre de ${nombreMes}: <b>${formatFecha(periodo.hasta)}</b></div>
          <hr style="margin:.55rem 0">
          <div>Por su fecha el parte corresponde a <b>${mesSiguiente}</b>. Para dejarlo
            en <b>${nombreMes}</b> explique por qué: la explicación queda en
            observaciones.</div>
        </div>`,
      input: "textarea",
      inputPlaceholder: "Explicación",
      inputAttributes: { maxlength: "200" },
      showDenyButton: true,
      showCancelButton: true,
      confirmButtonText: `Dejar en ${nombreMes}`,
      denyButtonText: `Pasar a ${mesSiguiente}`,
      cancelButtonText: "Corregir la fecha",
      confirmButtonColor: "#b45309",
      denyButtonColor: "#1b4332",
      cancelButtonColor: "#64748b",
      // Solo se valida al dejarlo en este mes: pasarlo al siguiente no pide nada.
      inputValidator: (v) =>
        !(v || "").trim() ? "Escriba la explicación para dejarlo en este mes" : undefined,
    });
    if (res.isDenied) return porFecha;
    if (!res.isConfirmed) return null;

    const motivo = String(res.value || "").trim();
    const nota = `Posterior al cierre: ${motivo}`;
    const obs = (form.observacion || "").trim() || (alambradosEnForm ? OBSERVACION_ALAMBRADOS : "");
    return {
      periodo: clavePeriodo,
      motivoFueraDeCierre: motivo,
      observacion: obs ? `${obs} · ${nota}` : nota,
    };
  };

  // El cartel que explica qué hizo el reparto al guardar el parte. Solo
  // aparece cuando hubo algo que repartir o que deshacer: en las tareas que se
  // cargan a mano no molesta.
  /**
   * Qué desvíos dejó a la vista el parte recién guardado (27/09/2026), para
   * avisarle a quien lo carga. Devuelve los tipos: "rendimiento", "consumo".
   *
   * - Los del propio parte, con los mismos criterios que los íconos.
   * - Si el parte trae una carga de gasoil, esa carga cierra el período de su
   *   máquina desde el llenado anterior: el consumo de esos días recién ahora
   *   se conoce, y también se avisa si se desvió.
   */
  const desviosAlGuardar = async (guardado) => {
    if (!guardado?._id || !periodo.desde) return [];
    let cons;
    try {
      const res = await fetch(
        `/api/partes/consumos?desde=${periodo.desde}&hasta=${periodo.hasta}&periodo=${clavePeriodo}&${qEstab}`
      );
      cons = res.ok ? await res.json() : {};
    } catch {
      cons = {};
    }
    const encontrados = desviosDelParte(guardado, admisibles, cons[guardado._id]);

    const dia = soloFecha(guardado.fecha);
    const ccGuardado = guardado.cc?._id || guardado.cc;
    const turboGuardado = (guardado.turbo || "").trim();
    for (const p of partes) {
      if (String(p._id) === String(guardado._id)) continue;
      const c = cons[p._id];
      if (!c) continue;
      const cierraCC =
        Number(guardado.combustible) > 0 &&
        ccGuardado &&
        String(p.cc?._id || p.cc) === String(ccGuardado) &&
        c.cc?.tramo?.carga?.dia === dia;
      const cierraTurbo =
        Number(guardado.combTurbo) > 0 &&
        turboGuardado &&
        (p.turbo || "").trim() === turboGuardado &&
        c.turbo?.tramo?.carga?.dia === dia;
      if (!cierraCC && !cierraTurbo) continue;
      const soloEsaMaquina = { cc: cierraCC ? c.cc : null, turbo: cierraTurbo ? c.turbo : null };
      encontrados.push(...desviosDelParte(p, admisibles, soloEsaMaquina).filter((d) => d.tipo === "consumo"));
    }
    return ["rendimiento", "consumo"].filter((t) => encontrados.some((d) => d.tipo === t));
  };

  const contarElReparto = (reparto) => {
    if (!reparto) return;
    if (reparto.aviso) {
      return avisar({ icon: "warning", title: "Sin repartir", text: reparto.aviso });
    }
    if (reparto.estado === "limpiado") {
      return avisar({
        icon: "info",
        title: "El lote volvió a estar en proceso",
        text: "Se borraron las cantidades que había repartido el cierre.",
        timer: 3000,
        timerProgressBar: true,
      });
    }
    if (reparto.estado !== "repartido") return;
    const [anio, mes] = String(reparto.mes || "").split("-");
    const enMes = anio ? ` Se paga en ${MESES[Number(mes) - 1]} de ${anio}.` : "";
    // Las jornadas de certificaciones anteriores se quedan en su mes y cobran
    // con un renglón de pago en la del cierre (25/09/2026).
    const afuera = reparto.fueraDeMes
      ? ` ${reparto.fueraDeMes} ${reparto.fueraDeMes === 1 ? "es" : "son"} de certificaciones ` +
        "anteriores: se quedan en su mes y cobran con un renglón de pago en esta."
      : "";
    return avisar({
      icon: "success",
      title: `Lote ${reparto.lote} terminado`,
      text:
        `Se repartieron ${reparto.medida} ${(reparto.unidad || "").toLowerCase()} entre ` +
        `${reparto.jornadas} ${reparto.jornadas === 1 ? "jornada" : "jornadas"}, ` +
        `según las horas de cada una.${enMes}${afuera}`,
      timer: 4000,
      timerProgressBar: true,
    });
  };

  // ── alta / edición de partes ──────────────────────────────────────
  const cambiar = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));

  // Los lotes que se sumaron en el mismo día (07/10/2026).
  const cambiarOtroLote = (indice, cambios) =>
    setForm((f) => ({
      ...f,
      otrosLotes: f.otrosLotes.map((l, j) => (j === indice ? { ...l, ...cambios } : l)),
    }));

  // Elegir un lote del formulario (-1 es el de Lote; los demás, los que se
  // sumaron). Si con él quedan juntos lotes en plantas y en hectáreas, no se
  // toma y se avisa al momento (04/11/2026). Al guardar se vuelve a controlar.
  const elegirLote = (indice, valor) => {
    // Los alambrados se cargan en tancadas: no van con otros lotes.
    if (conPadronDeLotes && esLoteAlambrados(valor) && (indice >= 0 || (estadoEnForm && form.otrosLotes.length > 0))) {
      avisar({
        icon: "warning",
        title: `${LOTE_ALAMBRADOS} va solo`,
        text: "Cargue los otros lotes en otro parte.",
      });
      return;
    }
    const conCambio =
      indice < 0
        ? { ...form, lote: valor }
        : { ...form, otrosLotes: form.otrosLotes.map((l, j) => (j === indice ? { ...l, lote: valor } : l)) };
    const mezclados = lotesMezclados(lotesDelForm(conCambio), lotes);
    if (mezclados) return avisarLotesMezclados(mezclados);
    if (indice < 0) cambiar("lote", valor);
    else cambiarOtroLote(indice, { lote: valor });
    // Los lotes del country ("Country Altos San Pablo(etapa ...)") son del
    // cliente Altos de San Pablo: al elegir uno, el cliente se pone solo
    // (10/11/2026). Se puede cambiar a mano después.
    if (claveCliente(valor).startsWith("country altos san pablo")) cambiar("cliente", CLIENTE_COUNTRY);
  };

  // El círculo de un lote del formulario: -1 es el primero, el de Lote; los
  // demás son los que se sumaron. Terminado es el lote terminado: sin lote no
  // hay qué dar por terminado (24/09/2026). Desmarcar sí se puede.
  const alternarTerminado = (indice) => {
    if (!estadoEnForm) return;
    const actual = indice < 0 ? { lote: form.lote, terminado: form.terminado } : form.otrosLotes[indice];
    if (!actual.terminado && !String(actual.lote || "").trim()) {
      avisar({
        icon: "warning",
        title: "Falta el lote",
        text: "Elija el lote antes de marcarlo como terminado",
      });
      return;
    }
    if (indice < 0) cambiar("terminado", !form.terminado);
    else cambiarOtroLote(indice, { terminado: !actual.terminado });
  };

  const limpiarForm = () => {
    // La fecha arranca vacía también después de guardar: se completa en cada parte.
    setForm(FORM_VACIO);
    setCcTexto("");
    horomAuto.current = "";
    ccPedido.current = null;
    setOrigenHorom(null);
    setEditando(null);
    refPersona.current?.focus();
  };

  // Manda el parte al backend. Devuelve la respuesta cruda para que el que
  // llama decida qué hacer con un conflicto de horómetro.
  const enviarParte = (datos) =>
    fetch(editando ? `/api/partes/${editando}` : "/api/partes", {
      method: editando ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...datos, establecimiento }),
    });

  /**
   * El otro día que esa persona dejó en provisorio, entre los partes que están
   * en pantalla. **Con un día en provisorio no se le carga ningún otro día**,
   * ni provisorio ni completo, hasta completarlo. Cada campo va por su cuenta.
   * Acá se mira solo este mes, para avisar antes de mandar nada; los otros
   * meses los controla el backend al guardar (`diaProvisorioPendiente` en
   * partes.controller.js).
   */
  const diaProvisorioPendiente = (persona, fecha) => {
    const dia = soloFecha(fecha);
    if (!persona || !dia) return null;
    const otro = partes.find(
      (p) =>
        p.provisorio &&
        p._id !== editando &&
        (p.persona?._id || p.persona) === persona &&
        soloFecha(p.fecha) !== dia
    );
    return otro ? soloFecha(otro.fecha) : null;
  };

  const avisarProvisorioPendiente = (texto) =>
    avisar({ icon: "warning", title: "Hay un día provisorio sin completar", text: texto });

  const alternarProvisorio = () => {
    if (!form.provisorio) {
      const pendiente = diaProvisorioPendiente(form.persona, form.fecha);
      if (pendiente) {
        avisarProvisorioPendiente(
          `Esta persona tiene partes provisorios del ${formatFecha(pendiente)}. ` +
            "Hay que completarlos con los datos reales antes de cargarle otro día."
        );
        return;
      }
    }
    cambiar("provisorio", !form.provisorio);
  };

  const guardarParte = async () => {
    if (cerrado) return;
    // "Uso interno" (27/10/2026): un consumo de gasoil sin persona, CC ni
    // tarea. Solo pide la fecha, el combustible y las observaciones, y nunca
    // es provisorio.
    const usoInterno = esUsoInterno(form.persona);
    // Mismos obligatorios que valida el backend. Un provisorio solo necesita
    // saber de quién y de qué día es: el resto se completa después.
    const falta = [];
    if (!form.fecha) falta.push("la fecha");
    if (!form.persona) falta.push("la persona");
    if (usoInterno) {
      if (form.combustible === "" || form.combustible === null || form.combustible === undefined) {
        falta.push("el combustible");
      }
      if (!(form.observacion || "").trim()) falta.push("las observaciones");
    } else {
      // El cliente define el precio: obligatorio siempre, también en el
      // provisorio (04/10/2026).
      if (!(form.cliente || "").trim()) falta.push("el cliente");
      if (!form.provisorio && !form.tarea) falta.push("la tarea");
      if (!form.provisorio && pideCantidad && (form.cantidad === "" || form.cantidad === null)) {
        falta.push("la cantidad");
      }
      if (!form.provisorio && alambradosEnForm && !(Number(form.tancadas) > 0)) {
        falta.push("la cantidad de tancadas");
      }
      if (
        !form.provisorio &&
        pideLote(tareas.find((t) => t._id === form.tarea)?.tarea) &&
        !String(form.lote || "").trim()
      ) {
        falta.push(`el lote (si no corresponde, elija "${SIN_LOTE}")`);
      }
      // Con Colch. Hs. las observaciones no pueden faltar, ni en un
      // provisorio (08/11/2026).
      if (conColchon && !(form.observacion || "").trim()) falta.push("las observaciones (con Colch. Hs. son obligatorias)");
    }
    if (falta.length) {
      avisar({
        icon: "warning",
        title: "Faltan datos",
        text: `Falta ${falta.join(", ")}`,
      });
      return;
    }

    // Marcado terminado y después se borró el lote: no se guarda así.
    // "-" tampoco es un lote que se pueda dar por terminado.
    const sinLoteReal = (lote) => !String(lote || "").trim() || String(lote).trim() === SIN_LOTE;
    const terminadoSinLote =
      (form.terminado && sinLoteReal(form.lote)) ||
      form.otrosLotes.some((l) => l.terminado && sinLoteReal(l.lote));
    if (!form.provisorio && estadoEnForm && terminadoSinLote) {
      avisar({
        icon: "warning",
        title: "Falta el lote",
        text: "Un parte terminado tiene que llevar el lote. Elíjalo o desmarque Terminado.",
      });
      return;
    }

    // Varios lotes en el día van solo en las tareas que se pagan por lote
    // (07/10/2026): ahí las horas del día se dividen entre los lotes. Si se
    // cambió a otra tarea, los que se sumaron no se ven y no se guardan.
    const lotesElegidos = lotesDelForm(estadoEnForm ? form : { ...form, otrosLotes: [] });

    // Los dos tramos del día no se pueden pisar.
    if (!form.provisorio && dosTurnos && tramosSeSolapan(form)) {
      avisar({
        icon: "error",
        title: "Horarios que se pisan",
        html: `
          <div style="text-align:left;font-size:0.84rem;line-height:1.5">
            El segundo tramo no puede arrancar antes de que termine el primero.
            <div style="color:#64748b;margin-top:.4rem">
              La <b>Entrada 2</b> tiene que ser posterior a la <b>Salida 1</b>.
            </div>
          </div>`,
      });
      return;
    }

    // Lotes en plantas y en hectáreas no van en el mismo parte (04/11/2026):
    // no se guarda, y se sugiere un parte por unidad.
    const mezclados = lotesMezclados(lotesElegidos, lotes);
    if (mezclados) return avisarLotesMezclados(mezclados);

    // El desmalezado tiene que coincidir con la medida del lote: no se guarda.
    // Con varios lotes, cada uno.
    const unidadMal = form.provisorio
      ? null
      : lotesElegidos.map((l) => desmalezadoFueraDeUnidad({ ...form, lote: l.lote }, lotes, tareas)).find(Boolean);
    if (unidadMal) {
      avisar({
        icon: "error",
        title: "Desmalezado que no corresponde",
        html: `
          <div style="text-align:left;font-size:0.84rem;line-height:1.5">
            <div>El lote <b>${unidadMal.lote}</b> está medido en <b>${unidadMal.medida}</b>.</div>
            <div style="margin-top:.4rem">No va <b>${unidadMal.tarea}</b>: va el
              <b>${unidadMal.correcta}</b>.</div>
          </div>`,
      });
      return;
    }

    // Un lote terminado no se vuelve a trabajar en los días siguientes. Se
    // controla al cargarlo, al completar un provisorio y al cambiarle la fecha
    // a uno que ya estaba; el aviso deja guardar igual, porque puede ser un
    // remate del lote. El que se está dando por terminado no va acá: si hay
    // otro cierre cerca, el backend lo frena (31/12/2026).
    const antes = editando ? partes.find((p) => p._id === editando) : null;
    if (!form.provisorio && (!antes || antes.provisorio || soloFecha(antes.fecha) !== soloFecha(form.fecha))) {
      const cierre = lotesElegidos
        .filter((l) => !(estadoEnForm && l.terminado))
        .map((l) => cierreDelLote({ ...form, lote: l.lote }, cierresDeLotes))
        .find(Boolean);
      if (cierre) {
        const nombreTarea = tareas.find((t) => t._id === form.tarea)?.tarea || "esa tarea";
        const res = await avisar({
          icon: "warning",
          title: "El lote ya estaba terminado",
          width: "400px",
          html: `
            <div style="text-align:left;font-size:0.84rem;line-height:1.5">
              <div>El lote <b>${cierre.lote}</b> se dio por terminado el
                <b>${formatFecha(cierre.fecha)}</b> con <b>${nombreTarea}</b>.</div>
              <div style="margin-top:.4rem">Este parte es del
                <b>${formatFecha(soloFecha(form.fecha))}</b>,
                ${cierre.dias === 1 ? "el día siguiente" : `${cierre.dias} días después`}.</div>
              <hr style="margin:.55rem 0">
              <div style="color:#64748b">Si es lo que quedó por terminar se puede guardar, pero
                para que se pague hay que desmarcar Terminado el
                ${formatFecha(cierre.fecha)} y marcarlo en este día. Si no, revise el lote, la
                tarea o la fecha.</div>
            </div>`,
          showCancelButton: true,
          confirmButtonText: "Guardar igual",
          cancelButtonText: "Corregir",
          confirmButtonColor: "#b45309",
          cancelButtonColor: "#15803d",
          reverseButtons: true,
        });
        if (!res.isConfirmed) return;
      }
    }

    // El CC se escribe a mano: si no coincide con ninguno del padrón, no entra.
    if (ccTexto.trim() && !form.cc) {
      avisar({
        icon: "error",
        title: "CC inexistente",
        html: `
          <div style="text-align:left;font-size:0.84rem;line-height:1.5">
            El centro de costo <b>${ccTexto.trim()}</b> no está dado de alta.
            <div style="color:#64748b;margin-top:.4rem">
              Corrija el número, o délo de alta en <b>Altas de CC</b>.
            </div>
          </div>`,
      });
      return;
    }

    // Con un día en provisorio no se le carga otro a esa persona, sea
    // provisorio o completo. Corregir un parte completo de otro día sin
    // cambiarle la fecha ni la persona no es cargar un día: eso se deja.
    const original = editando ? partes.find((p) => p._id === editando) : null;
    const cargaOtroDia =
      form.provisorio ||
      !original ||
      soloFecha(original.fecha) !== soloFecha(form.fecha) ||
      (original.persona?._id || "") !== form.persona;
    const pendiente = cargaOtroDia ? diaProvisorioPendiente(form.persona, form.fecha) : null;
    if (pendiente) {
      avisarProvisorioPendiente(
        `Esta persona tiene partes provisorios del ${formatFecha(pendiente)}. ` +
          "Hay que completarlos con los datos reales antes de cargarle otro día."
      );
      return;
    }

    // A qué certificado va el parte según su fecha: la fecha de cierre manda.
    const segunFecha = await resolverFechaDelParte(form.fecha);
    if (!segunFecha) return;
    // Terminado solo en las tareas con círculo: si se marcó con herbicida y
    // después se cambió a pulverizado, no queda guardado (25/09/2026). Un
    // provisorio tampoco da un lote por terminado: eso dispara el pago.
    const conEstadoDelLote = (terminado) => !form.provisorio && estadoEnForm && Boolean(terminado);
    // `otrosLotes` es del formulario: al backend van todos juntos en `lotes`.
    const delForm = { ...form };
    delete delForm.otrosLotes;
    const datos = {
      ...delForm,
      ...segunFecha,
      ...(usoInterno ? { provisorio: false } : {}),
      // Si se prendió con Horas La Martina y después se cambió la tarea, no
      // queda guardado.
      colchonHs: !usoInterno && conColchon,
      terminado: conEstadoDelLote(form.terminado),
      // Con un solo lote va por `lote` como siempre; con varios, la lista.
      lotes:
        lotesElegidos.length > 1
          ? lotesElegidos.map((l) => ({ lote: l.lote.trim(), terminado: conEstadoDelLote(l.terminado) }))
          : [],
      // Si quedó un solo lote y es uno de los que se sumaron, ese es el lote.
      ...(lotesElegidos.length === 1
        ? { lote: lotesElegidos[0].lote, terminado: conEstadoDelLote(lotesElegidos[0].terminado) }
        : {}),
      // Con varios lotes la cantidad la arma el reparto de cada uno.
      ...(lotesElegidos.length > 1 ? { cantidad: "" } : {}),
      // En los alambrados van las tancadas: el backend calcula las plantas y
      // las agrega al final de la observación. En los demás no quedan.
      ...(alambradosEnForm ? { cantidad: "" } : { tancadas: "" }),
    };

    setGuardando(true);
    try {
      // El horómetro retrocede: el aviso común lo resuelve con el usuario y
      // reintenta. Descartar guarda el parte sin la lectura, así queda vigente
      // el horómetro anterior.
      const tractorId = centros.find((c) => c._id === form.cc)?.tractor;
      const { ok, res, cuerpo, cancelado } = await guardarConReglaHorometro({
        tractor: typeof tractorId === "object" ? tractorId?._id : tractorId,
        fecha: form.fecha,
        enviar: ({ sinHorometro }) =>
          enviarParte(sinHorometro ? { ...datos, horomIngreso: "", horomSalida: "" } : datos),
      });
      if (cancelado) return;

      if (ok) {
        const eraEdicion = Boolean(editando);
        const guardado = await res.json().catch(() => null);
        // Lo normal es acomodar la fila que se guardó y no volver a pedir todo
        // el período: esa recarga es casi un segundo de espera. Solo se
        // recarga cuando el backend avisa que rehizo o deshizo el reparto de un
        // lote, porque ahí cambiaron también otras filas. Si por lo que sea no
        // vino el parte, también.
        const tocoElReparto = ["repartido", "limpiado"].includes(guardado?.reparto?.estado);
        if (guardado?._id && !tocoElReparto) {
          ubicarParte(guardado, periodo);
        } else {
          await cargarPartes(periodo);
        }
        // Un parte que se guarda terminado (o que deja de estarlo) cambia el
        // listado de cierres. No se espera: no tiene que frenar la carga.
        const cambioElEstado =
          original?.terminado || guardado?.terminado || form.terminado || form.otrosLotes.some((l) => l.terminado);
        if (cambioElEstado) cargarCierres();
        limpiarForm();

        // Si el estado del lote movió el pago, eso es lo que hay que contar;
        // el "guardado" de siempre sobra.
        // Los desvíos se buscan mientras se muestra el aviso de guardado.
        // Con datos provisorios no se busca nada: todavía no son los reales.
        const buscandoDesvios = guardado?.provisorio
          ? Promise.resolve([])
          : desviosAlGuardar(guardado).catch(() => []);
        const reparto = guardado?.reparto;
        const tituloGuardado = guardado?.provisorio
          ? "Parte provisorio guardado"
          : eraEdicion
            ? "Parte actualizado"
            : "Parte guardado";
        const avisoGuardado =
          reparto?.aviso || reparto?.estado === "repartido" || reparto?.estado === "limpiado"
            ? contarElReparto(reparto)
            : avisar({
                icon: "success",
                title: tituloGuardado,
                timer: 1500,
                showConfirmButton: false,
              });
        await avisoGuardado;

        // Si quedó un desvío, quien carga el parte tiene que darse por
        // enterado: el cartel no se cierra solo, solo con OK (27/09/2026).
        const tipos = await buscandoDesvios;
        if (tipos.length) {
          await avisar({
            icon: "warning",
            title: `Desvío en ${tipos.join(" y en ")}`,
            confirmButtonText: "OK",
            confirmButtonColor: "#1b4332",
            allowOutsideClick: false,
            allowEscapeKey: false,
          });
        }
      } else {
        // El cuerpo del error ya lo leyó guardarConReglaHorometro.
        if (cuerpo?.motivo === "PROVISORIO_PENDIENTE") {
          avisarProvisorioPendiente(cuerpo.error);
        } else if (cuerpo?.motivo === "LOTE_YA_TERMINADO") {
          // Bloqueo, sin "Guardar igual": otro cierre a 3 días o menos.
          avisar({
            icon: "error",
            title: "El lote ya está terminado",
            width: "400px",
            text: cuerpo.error,
            confirmButtonText: "Corregir",
            confirmButtonColor: "#15803d",
          });
        } else {
          avisar({ icon: "error", title: "Error", text: cuerpo?.error || "No se pudo guardar" });
        }
      }
    } catch {
      avisar({ icon: "error", title: "Sin conexión", text: "No se pudo conectar con el servidor" });
    } finally {
      setGuardando(false);
    }
  };

  // Enter guarda y deja todo listo para el parte siguiente.
  const alPresionarEnter = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      guardarParte();
    }
  };

  const editarParte = (p) => {
    if (cerrado) return;
    const alambrados = parteDeAlambrados(p);
    setEditando(p._id);
    setCcTexto(p.cc?.cc || "");
    // El parte que se edita trae su propio horómetro: nada de esto lo puso el
    // sistema, así que tampoco se pisa si después se cambia la fecha.
    horomAuto.current = "";
    ccPedido.current = null;
    setOrigenHorom(null);
    setForm({
      fecha: soloFecha(p.fecha),
      persona: p.persona?._id || "",
      cc: p.cc?._id || "",
      cliente: p.cliente || CLIENTE_POR_DEFECTO,
      horaIngreso: p.horaIngreso || "",
      horaEgreso: p.horaEgreso || "",
      horaIngreso2: p.horaIngreso2 || "",
      horaEgreso2: p.horaEgreso2 || "",
      horomIngreso: p.horomIngreso ?? "",
      horomSalida: p.horomSalida ?? "",
      // Un parte de varios lotes vuelve al formulario con el primero en Lote y
      // los demás debajo, cada uno con su estado.
      lote: lotesDelParte(p)[0]?.lote || "",
      terminado: Boolean(lotesDelParte(p)[0]?.terminado),
      otrosLotes: lotesDelParte(p)
        .slice(1)
        .map((l) => ({ lote: l.lote, terminado: Boolean(l.terminado) })),
      // En los alambrados se edita solo lo escrito, y la cantidad (las plantas)
      // no tiene que quedar si se cambia de lote o de tarea.
      observacion: alambrados ? observacionEscrita(p.observacion) : p.observacion || "",
      tarea: p.tarea?._id || "",
      cantidad: alambrados ? "" : p.cantidad ?? "",
      tancadas: p.tancadas ?? "",
      combustible: p.combustible ?? "",
      turbo: p.turbo || "",
      combTurbo: p.combTurbo ?? "",
      // Sigue en provisorio hasta que se apague el botón: ahí vuelven todas
      // las validaciones.
      provisorio: Boolean(p.provisorio),
      colchonHs: Boolean(p.colchonHs),
    });
    refPersona.current?.focus();
  };

  const eliminarParte = async (p) => {
    if (cerrado) return;
    const result = await avisar({
      title: "¿Eliminar parte?",
      text: `${p.persona?.apellidoNombre || ""} — ${formatFecha(p.fecha)}`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
      confirmButtonText: "Sí, eliminar",
      cancelButtonText: "Cancelar",
    });
    if (!result.isConfirmed) return;

    try {
      const res = await fetch(`/api/partes/${p._id}`, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        avisar({ icon: "error", title: "Error", text: err.error || "No se pudo eliminar el parte" });
        return;
      }
      setPartes((actuales) => actuales.filter((x) => x._id !== p._id));
      // Sacar una jornada de un lote terminado cambia el reparto de las demás:
      // solo en ese caso hay que volver a pedir el mes.
      const { reparto } = await res.json().catch(() => ({}));
      if (reparto?.estado === "repartido") await cargarPartes(periodo);
      // Si el que se borró era el que cerraba el lote, el listado cambió.
      if (p.terminado) cargarCierres();
      avisar({
        icon: "success",
        title: "Parte eliminado",
        timer: 1300,
        showConfirmButton: false,
      });
    } catch {
      avisar({ icon: "error", title: "Sin conexión", text: "No se pudo conectar con el servidor" });
    }
  };

  // ── datos derivados ───────────────────────────────────────────────
  const lotesUsados = useMemo(
    () =>
      [...new Set(partes.flatMap((p) => lotesDelParte(p).map((l) => l.lote.trim())).filter(Boolean))].sort(),
    [partes]
  );
  // Los clientes que se ofrecen al cargar un parte: los activos del padrón
  // (Altas › Clientes). El cliente define con qué precio se paga la tarea.
  const { activos: clientesActivos } = useClientes();
  // Los Jacto (350 y 351) también trabajan de turbo (06/10/2026).
  const turbos = useMemo(
    () => centros.filter((c) => ["turbo", "jacto"].includes((c.equipo || "").trim().toLowerCase())),
    [centros]
  );

  // El CC se elige de una lista que se va filtrando al escribir: el número, y
  // al costado el equipo y la descripción para reconocer la máquina.
  const opcionesCC = useMemo(
    () =>
      centros
        .map((c) => ({
          valor: String(c.cc).trim(),
          texto: String(c.cc).trim(),
          detalle: [c.equipo, c.descripcion].filter(Boolean).join(" · "),
        }))
        .sort((a, b) => a.texto.localeCompare(b.texto, "es", { numeric: true })),
    [centros]
  );

  // Elegir el CC arrastra el horómetro con el que quedó la máquina.
  const tipearCC = (texto) => {
    setCcTexto(texto);
    const buscado = texto.trim().toLowerCase();
    const centro = centros.find((c) => String(c.cc).trim().toLowerCase() === buscado);
    elegirCC(centro?._id || "");
  };

  /**
   * Completa el horómetro de entrada: es la lectura con la que quedó esa
   * máquina **antes de la fecha del parte** (o más temprano ese mismo día). Va
   * con la fecha para que cargar o corregir un día atrasado no arrastre el
   * horómetro de un día posterior que ya está cargado.
   *
   * **El horómetro es uno solo para todo el proyecto**: si el CC está enlazado
   * a un tractor, el backend mira también los services, las reparaciones, las
   * visitas y las cargas manuales, no solo los partes. Una lectura tomada en
   * el taller es la que arrastra el próximo parte, y la del parte es la que
   * ven el preventivo y las reparaciones.
   */
  const traerHorometroEntra = async (ccId, fecha) => {
    if (!ccId) {
      horomAuto.current = "";
      setOrigenHorom(null);
      setForm((f) => ({ ...f, horomIngreso: "" }));
      return;
    }

    const dia = soloFecha(fecha);
    const pedido = `${ccId}|${dia}`;
    ccPedido.current = pedido;
    try {
      // Sin fecha todavía, el backend devuelve la última lectura de todas.
      const res = await fetch(
        `/api/partes/ultimo-horometro/${ccId}${dia ? `?fecha=${dia}` : ""}`
      );
      const data = res.ok ? await res.json() : null;
      // Si mientras respondía cambió el CC o la fecha, este dato ya no sirve.
      if (ccPedido.current !== pedido) return;
      const lectura = data?.horometro ?? "";
      horomAuto.current = String(lectura);
      setOrigenHorom(lectura === "" || lectura === null ? null : data);
      setForm((f) => (f.cc === ccId ? { ...f, horomIngreso: lectura ?? "" } : f));
    } catch {
      if (ccPedido.current !== pedido) return;
      horomAuto.current = "";
      setOrigenHorom(null);
      setForm((f) => (f.cc === ccId ? { ...f, horomIngreso: "" } : f));
    }
  };

  const elegirCC = (ccId) => {
    setForm((f) => ({ ...f, cc: ccId }));
    // Editando no se pisa: ese parte ya tiene su propio horómetro.
    if (editando) return;
    traerHorometroEntra(ccId, form.fecha);
  };

  // Cambiar la fecha cambia cuál es el día anterior de esa máquina, así que el
  // horómetro de entrada se vuelve a pedir. Lo escrito a mano no se pisa: solo
  // se reemplaza lo que había puesto el sistema.
  const cambiarFecha = (fecha) => {
    cambiar("fecha", fecha);
    if (editando || !form.cc) return;
    if (String(form.horomIngreso ?? "") !== String(horomAuto.current ?? "")) return;
    traerHorometroEntra(form.cc, fecha);
  };

  const tareasOrdenadas = useMemo(() => {
    const esOtra = (t) => /^otra$/i.test((t.tarea || "").trim());
    const alfabetico = (a, b) =>
      (a.tarea || "").localeCompare(b.tarea || "", "es", { sensitivity: "base", numeric: true });
    return [
      ...tareas.filter((t) => !esOtra(t)).sort(alfabetico),
      // "Otra" es el cajón de sastre: va al final, no entre la N y la P.
      ...tareas.filter(esOtra),
    ];
  }, [tareas]);

  // Opciones de los desplegables con buscador de la fila de carga.
  // "Uso interno" (27/10/2026) va primero y en negrita: es el de los consumos
  // de gasoil sin persona.
  const opcionesPersonal = useMemo(
    () =>
      [...personal.filter((p) => p.usoInterno), ...personal.filter((p) => !p.usoInterno)].map((p) => ({
        valor: p._id,
        texto: p.apellidoNombre,
        destacada: Boolean(p.usoInterno),
      })),
    [personal]
  );

  // Las tareas de todos los días van primero y en negrita; el resto sigue
  // alfabético abajo. Se comparan sin acentos ni mayúsculas.
  const opcionesTarea = useMemo(() => {
    const limpio = (t) =>
      (t || "")
        .toString()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .trim()
        .toLowerCase();
    const orden = new Map(tareasDestacadas.map((t, i) => [limpio(t), i]));
    const SIN_DESTACAR = Number.MAX_SAFE_INTEGER;
    const puesto = (t) => (orden.has(limpio(t.tarea)) ? orden.get(limpio(t.tarea)) : SIN_DESTACAR);
    return [...tareasOrdenadas]
      .sort((a, b) => puesto(a) - puesto(b))
      .map((t) => ({ valor: t._id, texto: t.tarea, destacada: puesto(t) !== SIN_DESTACAR }));
  }, [tareasOrdenadas, tareasDestacadas]);

  // El lote se elige del padrón; igual se puede escribir uno que todavía no
  // esté dado de alta, para no trabar la carga.
  const opcionesLote = useMemo(
    () => [
      { valor: SIN_LOTE, texto: SIN_LOTE },
      // No es del padrón: es el perímetro de San Pablo (31/12/2026).
      { valor: LOTE_ALAMBRADOS, texto: LOTE_ALAMBRADOS },
      ...lotes.filter((l) => !esLoteAlambrados(l.nombre)).map((l) => ({ valor: l.nombre, texto: l.nombre })),
    ],
    [lotes]
  );

  const opcionesTurbo = useMemo(() => {
    const delPadron = turbos.map((t) => ({
      valor: t.cc,
      texto: t.descripcion ? `${t.cc} - ${t.descripcion}` : t.cc,
    }));
    // Un parte viejo puede tener un turbo escrito a mano que ya no está en el
    // padrón: se conserva para no perderlo.
    if (form.turbo && !turbos.some((t) => t.cc === form.turbo)) {
      delPadron.push({ valor: form.turbo, texto: form.turbo });
    }
    return delPadron;
  }, [turbos, form.turbo]);

  // Los desvíos de cada parte, calculados una vez: los usan los íconos de la
  // tabla y el filtro de alarmas.
  // Un provisorio no tiene desvíos: sus datos todavía no son los reales.
  const desviosPorParte = useMemo(
    () =>
      new Map(
        partes.map((p) => [p._id, p.provisorio ? [] : desviosDelParte(p, admisibles, consumos[p._id])])
      ),
    [partes, admisibles, consumos]
  );
  const conAlarma = (p) => (desviosPorParte.get(p._id) || []).length > 0;
  const cantidadConAlarma = partes.filter(conAlarma).length;
  const cantidadProvisorios = partes.filter((p) => p.provisorio).length;

  const hayFiltro =
    soloAlarmas ||
    soloProvisorios ||
    Boolean(busqueda) ||
    Boolean(filtroFecha) ||
    filtroPersona !== "Todos" ||
    filtroTarea !== "Todas" ||
    filtroCC !== "Todos" ||
    filtroTurbo !== "Todos" ||
    filtroCliente !== "Todos";

  // En pantalla va lo último arriba: `partes` viene ordenado de la fecha más
  // vieja a la más nueva (y dentro del día por orden de carga), así que se lo
  // da vuelta. El Excel lo reordena por su cuenta.
  // Sobre todos los partes del período y no los filtrados: si no, filtrar por
  // persona escondería el parte anterior de la máquina con el que se compara.
  const horometroSospechoso = useMemo(() => motivosHorometro(partes), [partes]);

  const partesFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return partes.filter((p) => {
      if (soloAlarmas && !(desviosPorParte.get(p._id) || []).length) return false;
      if (soloProvisorios && !p.provisorio) return false;
      if (filtroFecha && soloFecha(p.fecha) !== filtroFecha) return false;
      if (filtroPersona !== "Todos" && (p.persona?._id || "") !== filtroPersona) return false;
      if (filtroTarea !== "Todas" && (p.tarea?._id || "") !== filtroTarea) return false;
      if (filtroCC !== "Todos" && (p.cc?._id || "") !== filtroCC) return false;
      if (filtroTurbo !== "Todos" && (p.turbo || "") !== filtroTurbo) return false;
      if (filtroCliente !== "Todos" && (p.cliente || "").trim() !== filtroCliente) return false;
      if (!q) return true;
      return [
        p.persona?.apellidoNombre,
        p.cc?.cc,
        p.cliente,
        p.tarea?.tarea,
        p.turbo,
        p.lote,
        p.observacion,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    }).reverse();
  }, [
    partes,
    busqueda,
    filtroFecha,
    filtroPersona,
    filtroTarea,
    filtroCC,
    filtroTurbo,
    filtroCliente,
    soloAlarmas,
    soloProvisorios,
    desviosPorParte,
  ]);

  // Opciones de los desplegables: solo lo que aparece en el período cargado.
  const personasDelPeriodo = useMemo(() => {
    const m = new Map();
    partes.forEach((p) => p.persona && m.set(p.persona._id, p.persona.apellidoNombre));
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "es", { sensitivity: "base" }));
  }, [partes]);

  const tareasDelPeriodo = useMemo(() => {
    const m = new Map();
    partes.forEach((p) => p.tarea && m.set(p.tarea._id, p.tarea.tarea));
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "es", { sensitivity: "base" }));
  }, [partes]);

  const ccDelPeriodo = useMemo(() => {
    const m = new Map();
    partes.forEach((p) => p.cc && m.set(p.cc._id, p.cc.cc));
    return [...m.entries()].sort((a, b) =>
      String(a[1]).localeCompare(String(b[1]), "es", { numeric: true, sensitivity: "base" })
    );
  }, [partes]);

  const turbosDelPeriodo = useMemo(
    () =>
      [...new Set(partes.map((p) => (p.turbo || "").trim()).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, "es", { numeric: true, sensitivity: "base" })
      ),
    [partes]
  );

  // Para el filtro solo sirven los clientes que están en pantalla: ofrecer uno
  // que nadie cargó daría siempre cero filas.
  const clientesDelPeriodo = useMemo(
    () =>
      [...new Set(partes.map((p) => (p.cliente || "").trim()).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, "es", { sensitivity: "base" })
      ),
    [partes]
  );

  const observacionesUsadas = useMemo(
    () => [...new Set(partes.map((p) => (p.observacion || "").trim()).filter(Boolean))].sort(),
    [partes]
  );

  // Qué tareas llevan el círculo de estado: las que tengan alguno de esos
  // nombres (herbicida, desmalezado y fertilización en San Pablo).
  const llevaEstado = (nombreTarea) => {
    if (!conEstado) return false;
    if (tareasConEstado.length === 0) return true;
    const limpio = (t) =>
      (t || "").toString().normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
    return tareasConEstado.some((s) => limpio(nombreTarea).includes(limpio(s)));
  };
  // Los alambrados no se dan por terminados: no llevan círculo (31/12/2026).
  const parteDeAlambrados = (p) => sonAlambrados({ establecimiento, tarea: p.tarea?.tarea, lote: p.lote });
  const parteLlevaEstado = (p) => llevaEstado(p.tarea?.tarea) && !parteDeAlambrados(p);
  // El estado en el Excel. Con varios lotes, el de cada uno ("11: Terminado,
  // 12: En proceso").
  const estadoParaExcel = (p) => {
    if (!parteLlevaEstado(p)) return "-";
    const tarea = p.tarea?._id || p.tarea;
    const texto = (l) =>
      l.terminado ? "Terminado" : loteCompleto(l.lote, tarea, p.fecha, cierresDeLotes) ? "Lote completo" : "En proceso";
    const delParte = lotesDelParte(p);
    if (delParte.length > 1) return delParte.map((l) => `${l.lote}: ${texto(l)}`).join(", ");
    return texto(delParte[0] || { terminado: p.terminado });
  };

  // La jornada quedó en proceso pero sus lotes ya están terminados: los
  // completó otra jornada (07/10/2026). Con varios lotes, cuando ninguno sigue
  // abierto.
  const estaCompleto = (p) => {
    const delParte = lotesDelParte(p);
    const tarea = p.tarea?._id || p.tarea;
    return (
      delParte.length > 0 &&
      delParte.some((l) => !l.terminado) &&
      delParte.every((l) => l.terminado || loteCompleto(l.lote, tarea, p.fecha, cierresDeLotes))
    );
  };
  // Herbicida con el lote Alambrados: en Cantidad van las tancadas, que se
  // agregan al final de las observaciones (31/12/2026).
  const alambradosEnForm = sonAlambrados({
    establecimiento,
    tarea: tareas.find((t) => t._id === form.tarea)?.tarea,
    lote: form.lote,
  });
  const estadoEnForm = llevaEstado(tareas.find((t) => t._id === form.tarea)?.tarea) && !alambradosEnForm;
  // Colch. Hs. (08/11/2026) es solo de Berdina: en San Pablo no hay círculo
  // ni box. El círculo, solo con Horas La Martina.
  const conColchonHs = establecimiento !== "san-pablo";
  const colchonEnForm = conColchonHs && esHorasLaMartina(tareas.find((t) => t._id === form.tarea)?.tarea);
  const conColchon = colchonEnForm && Boolean(form.colchonHs);
  const variosLotesEnForm = estadoEnForm && form.otrosLotes.length > 0;

  // La cantidad es obligatoria salvo en las tareas exentas (desmalezado y
  // herbicida en San Pablo).
  const pideCantidad = (() => {
    if (tareasSinCantidad.length === 0) return true;
    const limpio = (t) =>
      (t || "").toString().normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
    const elegida = tareas.find((t) => t._id === form.tarea);
    if (!elegida) return true;
    return !tareasSinCantidad.some((s) => limpio(elegida.tarea).includes(limpio(s)));
  })();

  // El total suma los dos tramos: el segundo vacío no suma nada.
  const totalHorasForm =
    calcularHoras(form.horaIngreso, form.horaEgreso) +
    (dosTurnos ? calcularHoras(form.horaIngreso2, form.horaEgreso2) : 0);
  const horasCCForm = calcularHorasCC(form.horomIngreso, form.horomSalida);

  // De dónde salió el horómetro de entrada que puso el sistema. Se muestra
  // mientras sea ese valor: apenas alguien lo escribe a mano, la pista sobra.
  const pistaHorometro =
    origenHorom && String(form.horomIngreso ?? "") === String(horomAuto.current ?? "")
      ? `Última lectura de la máquina: ${origenHorom.horometro} · ` +
        `${etiquetaFuente(origenHorom.fuente, origenHorom.campo)} del ${formatFecha(origenHorom.fecha)}`
      : "";

  // ── exportar a Excel ──────────────────────────────────────────────
  const exportarExcel = async () => {
    const wb = await nuevoWorkbook();
    const ws = wb.addWorksheet("Certificación");

    const tituloHoja = `CERTIFICACIÓN DE PRODUCCIÓN - ${titulo.toUpperCase()}`;
    const columnas = [
      "Fecha",
      "Personal",
      ...(dosTurnos ? ["Entrada 1", "Salida 1", "Entrada 2", "Salida 2"] : ["Ingreso", "Egreso"]),
      "Total hs",
      "CC",
      "Horóm. entra",
      "Horóm. salida",
      "Horas CC",
      "Combust.",
      "Turbo",
      "Comb. turbo",
      "Cliente",
      "Lote",
      ...(conEstado ? ["Estado"] : []),
      "Observaciones",
      "Tarea",
      "Cantidad",
      "Un.",
    ];

    ws.mergeCells(1, 1, 1, columnas.length);
    const celdaTitulo = ws.getCell("A1");
    celdaTitulo.value = tituloHoja;
    celdaTitulo.font = { bold: true, size: 14, color: { argb: "FF000000" } };
    celdaTitulo.alignment = { horizontal: "center", vertical: "middle" };
    ws.getRow(1).height = 28;

    ws.mergeCells(2, 1, 2, 6);
    const celdaPeriodo = ws.getCell("A2");
    celdaPeriodo.value =
      `Período: ${formatFecha(periodo.desde)} al ${formatFecha(periodo.hasta)}` +
      (cerrado ? `  —  CERRADA el ${formatFecha(fechaCierre)}` : "");
    celdaPeriodo.font = { bold: true, size: 11 };
    celdaPeriodo.alignment = { horizontal: "left", vertical: "middle" };
    ws.getRow(2).height = 18;

    ws.addRow([]);

    const filaEnc = ws.addRow(columnas);
    filaEnc.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1B4332" } };
      cell.border = {
        top: { style: "thin", color: { argb: "FFA0A0A0" } },
        left: { style: "thin", color: { argb: "FFA0A0A0" } },
        bottom: { style: "medium", color: { argb: "FF808080" } },
        right: { style: "thin", color: { argb: "FFA0A0A0" } },
      };
    });
    ws.getRow(4).height = 20;

    // Se baja lo que se está viendo, pero agrupado por persona: es como se
    // revisa y se firma la certificación.
    const ordenados = [...partesFiltrados].sort((a, b) => {
      const pa = a.persona?.apellidoNombre || "";
      const pb = b.persona?.apellidoNombre || "";
      const porPersona = pa.localeCompare(pb, "es", { sensitivity: "base" });
      if (porPersona !== 0) return porPersona;
      return soloFecha(a.fecha).localeCompare(soloFecha(b.fecha));
    });

    ordenados.forEach((p, idx) => {
      const prox = ordenados[idx + 1];
      const cambiaPersona =
        !prox || (p.persona?._id || "") !== (prox.persona?._id || "");

      const fila = ws.addRow([
        formatFecha(p.fecha),
        p.persona?.apellidoNombre || "-",
        p.horaIngreso || "-",
        p.horaEgreso || "-",
        ...(dosTurnos ? [p.horaIngreso2 || "-", p.horaEgreso2 || "-"] : []),
        p.totalHoras || 0,
        p.cc?.cc || "-",
        p.horomIngreso ?? "-",
        p.horomSalida ?? "-",
        p.horasCC || 0,
        p.combustible ?? "-",
        p.turbo || "-",
        p.combTurbo ?? "-",
        p.cliente || "-",
        p.lote || "-",
        ...(conEstado ? [estadoParaExcel(p)] : []),
        p.observacion || "-",
        p.tarea?.tarea || "-",
        p.cantidad ?? "-",
        p.tarea?.unidad || "-",
      ]);

      // Línea gruesa al terminar cada persona, como en la planilla de papel.
      const bottom = cambiaPersona
        ? { style: "medium", color: { argb: "FF1B4332" } }
        : { style: "thin", color: { argb: "FFE2E8F0" } };

      fila.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        cell.border = {
          top: { style: "thin", color: { argb: "FFE2E8F0" } },
          left: { style: "thin", color: { argb: "FFE2E8F0" } },
          bottom,
          right: { style: "thin", color: { argb: "FFE2E8F0" } },
        };
        // Personal, cliente, lote, observaciones y tarea se leen mejor a la
        // izquierda.
        // Personal y, más a la derecha, cliente, lote, observaciones y tarea:
        // con los dos tramos esas cuatro se corren dos columnas.
        const corrimiento = dosTurnos ? 2 : 0;
        // Observaciones y tarea se corren una más con la columna de estado.
        const conEstadoCol = conEstado ? 1 : 0;
        const aIzquierda = [
          2,
          13 + corrimiento,
          14 + corrimiento,
          15 + corrimiento + conEstadoCol,
          16 + corrimiento + conEstadoCol,
        ];
        cell.alignment = aIzquierda.includes(colNumber)
          ? { horizontal: "left", vertical: "middle", wrapText: true }
          : { horizontal: "center", vertical: "middle" };
      });
    });

    ws.columns = [
      { width: 12 }, // Fecha
      { width: 26 }, // Personal
      { width: 10 }, // Ingreso / Entrada 1
      { width: 10 }, // Egreso / Salida 1
      ...(dosTurnos ? [{ width: 10 }, { width: 10 }] : []), // Entrada 2 / Salida 2
      { width: 10 }, // Total hs
      { width: 10 }, // CC
      { width: 14 }, // Horóm. entra
      { width: 14 }, // Horóm. salida
      { width: 10 }, // Horas CC
      { width: 11 }, // Combust.
      { width: 12 }, // Turbo
      { width: 12 }, // Comb. turbo
      { width: 22 }, // Cliente
      { width: 14 }, // Lote
      ...(conEstado ? [{ width: 12 }] : []), // Estado
      { width: 28 }, // Observaciones
      { width: 30 }, // Tarea
      { width: 11 }, // Cantidad
      { width: 12 }, // Un.
    ];

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Certificacion_${titulo.replace(/\s+/g, "_")}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const estiloCelda = { fontSize: "0.78rem", height: "30px", padding: "2px 6px" };
  // Los dos tramos del día pisándose: los campos del segundo van en rojo hasta
  // que se arregle, y guardar avisa lo mismo.
  const estiloCeldaPisada = { ...estiloCelda, borderColor: "#dc2626", color: "#dc2626" };
  const seSolapan = dosTurnos && tramosSeSolapan(form);

  const botonExcel = (
    <Button
      size="sm"
      onClick={exportarExcel}
      disabled={partesFiltrados.length === 0}
      className="rounded-3 px-3 d-flex align-items-center gap-2"
      style={{
        backgroundColor: "#15803d",
        borderColor: "#15803d",
        fontSize: "0.78rem",
        height: "30px",
        fontWeight: 600,
      }}
      title="Exportar a Excel, ordenado por personal"
    >
      <i className="bi bi-file-earmark-excel-fill"></i>
      <span>Excel</span>
    </Button>
  );

  // Abre el resumen por personal del mismo mes, el del Informe del mes
  // (24/09/2026). Cuadrado y del doble de alto que Excel, que va debajo. La
  // ruta sale de la de la planilla, así sirve para los dos campos.
  // ── Colch. Hs. (08/11/2026) ──
  // La suma de las horas de colchón del período, de los dos lados: los partes
  // de Horas La Martina marcados (su cantidad) y los jornalizados marcados (su
  // total de horas). El box al lado de Resumen la muestra y abre el detalle.
  const [jornalizadosColchon, setJornalizadosColchon] = useState([]);
  const [verColchon, setVerColchon] = useState(false);
  useEffect(() => {
    if (!conColchonHs || !periodo.desde || !periodo.hasta) return;
    let vigente = true;
    fetch(`/api/jornalizados?${qEstab}&desde=${periodo.desde}&hasta=${periodo.hasta}`)
      .then((res) => (res.ok ? res.json() : []))
      .then((lista) => vigente && setJornalizadosColchon((Array.isArray(lista) ? lista : []).filter((j) => j.colchonHs)))
      .catch(() => vigente && setJornalizadosColchon([]));
    return () => {
      vigente = false;
    };
  }, [conColchonHs, qEstab, periodo.desde, periodo.hasta, verColchon]);

  const registrosColchon = useMemo(
    () =>
      [
        ...partes
          .filter((p) => p.colchonHs)
          .map((p) => ({
            id: `p-${p._id}`,
            fecha: soloFecha(p.fecha),
            persona: p.persona?._id || "sin-persona",
            nombre: p.persona?.apellidoNombre || "(sin persona)",
            origen: "Parte",
            horas: Number(p.cantidad) || 0,
            texto: p.observacion || "",
            parte: p,
          })),
        ...jornalizadosColchon.map((j) => ({
          id: `j-${j._id}`,
          fecha: soloFecha(j.fecha),
          persona: j.persona?._id || "sin-persona",
          nombre: j.persona?.apellidoNombre || "(sin persona)",
          origen: "Jornalizado",
          jornalizado: j,
          // Desde el 30/11/2026, las horas del colchón (el segundo tramo de
          // Berdina); lo marcado antes contaba el total del día.
          horas: Number(j.horasColchon ?? j.totalHoras) || 0,
          texto: j.tarea || "",
        })),
      ].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" })),
    [partes, jornalizadosColchon]
  );
  // Editar y borrar desde el modal (30/11/2026). El modal se cierra antes:
  // el parte se edita en la fila de carga de esta pantalla y el jornalizado
  // en la suya, que lo abre ya en edición.
  const puedeEditarJornalizados = puede("produccion.certificacion", "editar");
  const editarColchon = (r) => {
    setVerColchon(false);
    if (r.parte) editarParte(r.parte);
    else navigate(`/produccion/jornalizados/${establecimiento}`, { state: { editar: r.jornalizado._id } });
  };
  const eliminarJornalizadoColchon = async (j) => {
    const { isConfirmed } = await avisar({
      icon: "warning",
      title: "¿Eliminar el jornalizado?",
      text: `${j.persona?.apellidoNombre || ""} — ${formatFecha(j.fecha)}`,
      showCancelButton: true,
      confirmButtonText: "Sí, eliminar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
    });
    if (!isConfirmed) return;
    try {
      const res = await fetch(`/api/jornalizados/${j._id}`, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        avisar({ icon: "error", title: "No se pudo eliminar", text: err.error || "Error al eliminar" });
        return;
      }
      setJornalizadosColchon((actuales) => actuales.filter((x) => x._id !== j._id));
      avisar({ icon: "success", title: "Jornalizado eliminado", timer: 1300, showConfirmButton: false });
    } catch {
      avisar({ icon: "error", title: "Sin conexión", text: "No se pudo eliminar" });
    }
  };
  const eliminarColchon = (r) => {
    setVerColchon(false);
    if (r.parte) eliminarParte(r.parte);
    else eliminarJornalizadoColchon(r.jornalizado);
  };
  // Qué se puede tocar de cada fila: el parte, con la certificación abierta;
  // el jornalizado, con permiso para editar (no depende del cierre).
  const sePuedeTocar = (r) => (r.parte ? !cerrado && !r.parte.pagoDe : puedeEditarJornalizados);

  const redondearHs = (n) => Math.round(n * 100) / 100;
  const horasColchon = redondearHs(registrosColchon.reduce((a, r) => a + r.horas, 0));
  const botonColchon = (
    <button
      type="button"
      onClick={() => setVerColchon(true)}
      // Enter en el botón no tiene que guardar el parte de la fila.
      onKeyDown={(e) => e.stopPropagation()}
      className="btn rounded-2 p-0 d-flex flex-column align-items-center justify-content-center"
      style={{
        backgroundColor: "#fef08a",
        border: "1px solid #dc2626",
        color: "#dc2626",
        fontSize: "0.6rem",
        width: "60px",
        height: "24px",
        fontWeight: 700,
        lineHeight: 1,
      }}
      title="Horas de colchón del período (partes y jornalizados): ver el resumen"
    >
      <span>Colch. Hs.</span>
      <span style={{ fontSize: "0.68rem" }}>{nfDesvio.format(horasColchon)}</span>
    </button>
  );

  const botonResumen = (
    <Button
      size="sm"
      onClick={() => navigate(pathname.replace(/\/planilla\/?$/, "/informes/resumen"))}
      // Enter en el botón no tiene que guardar el parte de la fila.
      onKeyDown={(e) => e.stopPropagation()}
      className={`${conColchonHs ? "rounded-2" : "rounded-3"} p-0 d-flex flex-column align-items-center justify-content-center`}
      style={{
        backgroundColor: "#1d4ed8",
        borderColor: "#1d4ed8",
        fontSize: conColchonHs ? "0.68rem" : "0.72rem",
        width: "60px",
        // En Berdina 34 de alto (08/11/2026): arriba va Colch. Hs. y entre los
        // dos ocupan los 60 x 60 de siempre. En San Pablo, sin colchón, 60.
        height: conColchonHs ? "34px" : "60px",
        fontWeight: 600,
        lineHeight: conColchonHs ? 1 : 1.1,
      }}
      title="Ver el resumen por personal del mes"
    >
      <i className="bi bi-people-fill" style={{ fontSize: conColchonHs ? "0.85rem" : "1.1rem" }}></i>
      <span>Resumen</span>
    </Button>
  );

  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        backgroundColor: "#f8f9fa",
        height: "100%",
        overflow: "hidden",
      }}
    >
      <Container fluid className="px-3 py-2 d-flex flex-column flex-grow-1" style={{ overflow: "hidden" }}>
        {/* Encabezado: mes y período. El volver está en el navbar, arriba. */}
        <div className="d-flex align-items-center justify-content-between gap-3 mb-2 flex-wrap">
          <div className="d-flex align-items-center gap-2">
            <span className="fw-bold" style={{ color: "#1b4332", fontSize: "1.05rem" }}>
              {titulo}
            </span>          </div>

          {/* Ingreso de gasoil y cerrar / reabrir la certificación */}
          <div className="d-flex align-items-center gap-2">
            {/* Ingreso de gasoil (20/10/2026; antes "Carga gasoil", 25/10/2026): el ingreso al tanque de este campo,
                el mismo formulario de Compras › Gasoil. Pide "Editar" en
                Gasoil (tabla de Roles). */}
            {campoGasoilDeEstab && (
              <Button
                size="sm"
                onClick={() => setCargandoGasoil(true)}
                disabled={!puede("compras.gasoil", "editar")}
                className="rounded-3 px-3 d-flex align-items-center gap-2 me-3"
                style={{
                  backgroundColor: "#7c3aed",
                  borderColor: "transparent",
                  fontSize: "0.78rem",
                  height: "30px",
                  fontWeight: 600,
                }}
                title={
                  puede("compras.gasoil", "editar")
                    ? `Cargar gasoil que entró al tanque de ${campoGasoilDeEstab.titulo}`
                    : "Sin permiso: hace falta Editar en Gasoil (Roles)"
                }
              >
                <i className="bi bi-fuel-pump-fill"></i>
                <span>Ingreso de gasoil</span>
              </Button>
            )}
            <Button
              size="sm"
              onClick={cerrado ? permitirEditar : cerrarCertificacion}
              className="rounded-3 px-3 d-flex align-items-center gap-2"
              style={{
                backgroundColor: cerrado ? "#b45309" : "#0e7490",
                borderColor: "transparent",
                fontSize: "0.78rem",
                height: "30px",
                fontWeight: 600,
              }}
              title={cerrado ? "Reabrir la certificación para poder editarla" : "Cerrar la certificación e impedir nuevos partes"}
            >
              <i className={`bi bi-${cerrado ? "unlock-fill" : "lock-fill"}`}></i>
              <span>{cerrado ? "Permitir editar" : "Cerrar certificación"}</span>
            </Button>
            {/* Jornalizados (02/11/2026): la tabla aparte de este campo. */}
            <Button
              size="sm"
              onClick={() => navigate(`/produccion/jornalizados/${establecimiento}`)}
              onKeyDown={(e) => e.stopPropagation()}
              className="rounded-3 px-3 d-flex align-items-center gap-2 ms-3"
              style={{
                backgroundColor: "#b91c1c",
                borderColor: "transparent",
                fontSize: "0.78rem",
                height: "30px",
                fontWeight: 600,
              }}
              title="Cargar y ver los jornalizados de este campo"
            >
              <i className="bi bi-person-badge-fill"></i>
              <span>Jornalizados</span>
            </Button>
            {/* Reporte mensual (07/11/2026): los partes del período por tarea. */}
            <Button
              size="sm"
              onClick={() => navigate(pathname.replace(/\/planilla$/, "/reporte-mensual"))}
              onKeyDown={(e) => e.stopPropagation()}
              className="rounded-3 px-3 d-flex align-items-center gap-2 ms-3"
              style={{
                backgroundColor: "#1b4332",
                borderColor: "transparent",
                fontSize: "0.78rem",
                height: "30px",
                fontWeight: 600,
              }}
              title="Los partes del período separados por tarea"
            >
              <i className="bi bi-journal-text"></i>
              <span>Reporte mensual</span>
            </Button>

            {cerrado && fechaCierre && (
              <span className="text-muted" style={{ fontSize: "0.72rem" }}>
                Cerrada el {formatFecha(fechaCierre)}
              </span>
            )}
            {cargandoGasoil && (
              <ModalIngresoGasoil
                ingreso="nuevo"
                campo={campoGasoilDeEstab}
                onCerrar={() => setCargandoGasoil(false)}
              />
            )}
            {/* El resumen de Colch. Hs. (08/11/2026): solo la tabla día por día, con
                el total al pie. */}
            <Modal show={verColchon} onHide={() => setVerColchon(false)} size="lg" scrollable centered>
              <Modal.Header closeButton style={{ backgroundColor: "#1b4332", color: "#fff" }}>
                <Modal.Title style={{ fontSize: "1rem", fontWeight: 400 }}>
                  Colch. Hs. — {titulo}
                  {periodo.desde && (
                    <span className="fw-normal ms-2" style={{ fontSize: "0.78rem", opacity: 0.8 }}>
                      del {formatFecha(periodo.desde)} al {formatFecha(periodo.hasta)}
                    </span>
                  )}
                </Modal.Title>
              </Modal.Header>
              <Modal.Body style={{ backgroundColor: "#f8f9fa", fontSize: "0.78rem" }}>
                {registrosColchon.length === 0 ? (
                  <div className="text-center text-muted py-4">No hay horas de colchón en este período.</div>
                ) : (
                    <div className="bg-white rounded-3" style={{ border: "1px solid #e2e8f0", overflow: "clip" }}>
                      <Table size="sm" className="mb-0 tabla-informe text-center align-middle">
                        <thead>
                          {/* Sin negrita en todo el modal (30/11/2026). */}
                          <tr style={{ fontWeight: 400 }}>
                            <th style={{ width: "1%", fontWeight: 400 }}>Fecha</th>
                            <th className="text-start" style={{ width: "1%", fontWeight: 400 }}>Personal</th>
                            <th style={{ width: "1%", fontWeight: 400 }}>De</th>
                            <th style={{ width: "1%", fontWeight: 400 }}>Horas</th>
                            <th className="text-start" style={{ fontWeight: 400 }}>Observaciones / tarea realizada</th>
                            <th style={{ width: "1%", fontWeight: 400 }}>Acciones</th>
                          </tr>
                        </thead>
                        <tbody>
                          {registrosColchon.map((r) => (
                            <tr key={r.id}>
                              <td style={{ whiteSpace: "nowrap" }}>{formatFecha(r.fecha)}</td>
                              <td className="text-start" style={{ whiteSpace: "nowrap" }}>{r.nombre}</td>
                              <td>{r.origen}</td>
                              <td>{nfDesvio.format(r.horas)}</td>
                              <td className="text-start" style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                                {r.texto || "—"}
                              </td>
                              <td>
                                {sePuedeTocar(r) ? (
                                  <div className="d-flex justify-content-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => editarColchon(r)}
                                      className="btn btn-sm btn-outline-primary d-flex align-items-center justify-content-center rounded-2 p-0"
                                      style={{ width: "22px", height: "22px" }}
                                      title={r.parte ? "Editar el parte" : "Editar el jornalizado (abre Jornalizados)"}
                                    >
                                      <i className="bi bi-pencil" style={{ fontSize: "0.7rem" }}></i>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => eliminarColchon(r)}
                                      className="btn btn-sm btn-outline-danger d-flex align-items-center justify-content-center rounded-2 p-0"
                                      style={{ width: "22px", height: "22px" }}
                                      title="Eliminar"
                                    >
                                      <i className="bi bi-trash" style={{ fontSize: "0.7rem" }}></i>
                                    </button>
                                  </div>
                                ) : (
                                  <span
                                    className="text-muted"
                                    title={r.parte ? "La certificación está cerrada" : "Sin permiso para editar"}
                                  >
                                    —
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                          <tr className="fila-total">
                            <td className="text-start" style={{ color: "#1b4332", fontWeight: 400 }} colSpan={3}>TOTAL</td>
                            <td style={{ fontWeight: 400 }}>{nfDesvio.format(horasColchon)}</td>
                            <td colSpan={2}></td>
                          </tr>
                        </tbody>
                      </Table>
                    </div>
                )}
              </Modal.Body>
              <Modal.Footer>
                <Button variant="outline-secondary" size="sm" onClick={() => setVerColchon(false)}>
                  Cerrar
                </Button>
              </Modal.Footer>
            </Modal>
            {/* La guía de tareas: el "?" al lado de Tarea en la carga. */}
            {verGuiaTareas && (
              <ModalGuiaTareas
                onCerrar={() => setVerGuiaTareas(false)}
                opcionesTarea={opcionesTarea}
                puedeAgregar={puede("altas.tareas", "editar") || puede("produccion.guiaTareas", "editar")}
              />
            )}
          </div>

          <div className="d-flex align-items-center gap-2">
            <span className="fw-bold text-dark" style={{ fontSize: "0.78rem" }}>
              Período:
            </span>
            <Form.Control
              type="date"
              size="sm"
              value={periodo.desde}
              disabled={cerrado}
              title="Arranca el día siguiente al cierre del mes anterior. Se puede corregir a mano."
              onChange={(e) => setPeriodo((p) => ({ ...p, desde: e.target.value }))}
              style={{ fontSize: "0.78rem", height: "30px", width: "140px" }}
            />
            <span className="text-muted" style={{ fontSize: "0.78rem" }}>
              al
            </span>
            <Form.Control
              type="date"
              size="sm"
              value={periodo.hasta}
              disabled={cerrado}
              title="Fecha de cierre: por defecto el 25. Un parte posterior va al mes siguiente, salvo que se lo deje en este con una explicación."
              onChange={(e) => setPeriodo((p) => ({ ...p, hasta: e.target.value }))}
              style={{ fontSize: "0.78rem", height: "30px", width: "140px" }}
            />
            <Button
              size="sm"
              onClick={guardarPeriodo}
              disabled={cerrado}
              className="rounded-3 px-2 py-1"
              style={{ backgroundColor: "#1b4332", borderColor: "#1b4332", fontSize: "0.78rem" }}
              title="Guardar el período y recargar"
            >
              <i className="bi bi-check-lg"></i>
            </Button>
          </div>
        </div>

        {/* Con la certificación cerrada no se cargan partes nuevos */}
        {cerrado && (
          <Card className="shadow-sm border-0 rounded-3 px-3 py-2 bg-white flex-shrink-0 mb-2 d-flex flex-row align-items-center gap-2">
            <i className="bi bi-lock-fill" style={{ color: "#b45309" }}></i>
            <span className="text-dark" style={{ fontSize: "0.8rem" }}>
              Certificación cerrada{fechaCierre ? ` el ${formatFecha(fechaCierre)}` : ""}. No se pueden agregar ni
              modificar partes. Use <span className="fw-semibold">Permitir editar</span> para reabrirla.
            </span>
            <div className="ms-auto d-flex flex-column align-items-end gap-1">
              {conColchonHs && botonColchon}
              {botonResumen}
              {botonExcel}
            </div>
          </Card>
        )}

        {/* Fila de carga */}
        {!cerrado && (
          <Card className="shadow-sm border-0 rounded-3 px-2 py-2 bg-white flex-shrink-0 mb-2">
            {/* Fila 1: persona, turno y datos del centro de costo */}
            <div className="d-flex align-items-end gap-2 flex-wrap" onKeyDown={alPresionarEnter}>
              <div style={{ width: "120px" }}>
                <label className="text-muted d-block" style={{ fontSize: "0.7rem" }}>
                  Fecha <span className="text-danger">*</span>
                </label>
                <Form.Control
                  type="date"
                  max={hoyStr()}
                  value={form.fecha}
                  onChange={(e) => cambiarFecha(e.target.value)}
                  style={estiloCelda}
                />
              </div>

              <div style={{ width: "175px" }}>
                <label className="text-muted d-block" style={{ fontSize: "0.7rem" }}>Personal *</label>
                {/* Desplegables con buscador: se filtra por cualquier pedazo del
                    texto, no solo por cómo empieza. */}
                <SelectBuscador
                  inputRef={refPersona}
                  opciones={opcionesPersonal}
                  valor={form.persona}
                  onChange={(v) => cambiar("persona", v)}
                  placeholder="—"
                  style={estiloCelda}
                />
              </div>

              <div style={{ width: "78px" }}>
                <label className="text-muted d-block" style={{ fontSize: "0.7rem" }}>
                  {dosTurnos ? "Entrada 1" : "Ingreso"}
                </label>
                <Form.Control type="time" value={form.horaIngreso} onChange={(e) => cambiar("horaIngreso", e.target.value)} style={estiloCelda} />
              </div>

              <div style={{ width: "78px" }}>
                <label className="text-muted d-block" style={{ fontSize: "0.7rem" }}>
                  {dosTurnos ? "Salida 1" : "Egreso"}
                </label>
                <Form.Control type="time" value={form.horaEgreso} onChange={(e) => cambiar("horaEgreso", e.target.value)} style={estiloCelda} />
              </div>

              {/* El día se corta al mediodía y se retoma a la tarde. Los dos
                  tramos no se pueden pisar: mientras se pisen, los campos van
                  en rojo y el parte no se guarda. */}
              {dosTurnos && (
                <>
                  <div style={{ width: "78px" }}>
                    <label
                      className={seSolapan ? "text-danger d-block fw-semibold" : "text-muted d-block"}
                      style={{ fontSize: "0.7rem" }}
                    >
                      Entrada 2
                    </label>
                    <Form.Control
                      type="time"
                      value={form.horaIngreso2}
                      onChange={(e) => cambiar("horaIngreso2", e.target.value)}
                      style={seSolapan ? estiloCeldaPisada : estiloCelda}
                      title={seSolapan ? AVISO_SOLAPE : undefined}
                    />
                  </div>

                  <div style={{ width: "78px" }}>
                    <label className="text-muted d-block" style={{ fontSize: "0.7rem" }}>Salida 2</label>
                    <Form.Control
                      type="time"
                      value={form.horaEgreso2}
                      onChange={(e) => cambiar("horaEgreso2", e.target.value)}
                      style={seSolapan ? estiloCeldaPisada : estiloCelda}
                      title={seSolapan ? AVISO_SOLAPE : undefined}
                    />
                  </div>
                </>
              )}

              <div style={{ width: "56px" }}>
                <label className="text-muted d-block" style={{ fontSize: "0.7rem" }}>Total</label>
                <div
                  className="d-flex align-items-center justify-content-center rounded-2 fw-bold"
                  style={{ ...estiloCelda, backgroundColor: "#e8f5ee", color: "#1b4332", border: "1px solid #a7d8bf" }}
                  title="Se calcula solo"
                >
                  {totalHorasForm || "—"}
                </div>
              </div>

              <div style={{ alignSelf: "stretch", borderLeft: "7px solid #cbd5e1", margin: "0 2px" }} />

              <div style={{ width: "110px" }}>
                <label className="text-muted d-block" style={{ fontSize: "0.7rem" }}>CC</label>
                {/* Libre: lo tipeado que no esté en la lista queda escrito y
                    en rojo, y al guardar se avisa que ese CC no existe. */}
                <SelectBuscador
                  libre
                  opciones={opcionesCC}
                  valor={ccTexto}
                  onChange={tipearCC}
                  placeholder="Nº"
                  title={
                    ccTexto && !form.cc
                      ? "Ese CC no está en el listado"
                      : "Escriba el número de CC"
                  }
                  style={{
                    ...estiloCelda,
                    // Rojo mientras lo tipeado no coincida con ningún CC.
                    borderColor: ccTexto && !form.cc ? "#dc2626" : undefined,
                  }}
                />
              </div>

              <div style={{ width: "92px" }}>
                <label className="text-muted d-block" style={{ fontSize: "0.7rem" }}>
                  Horóm. entra
                  {/* La lectura sale de todo el proyecto (parte, service,
                      reparación, visita o carga manual): el ícono cuenta de
                      cuál y de qué día, sin ocupar lugar en la fila. */}
                  {pistaHorometro && (
                    <i
                      className="bi bi-info-circle ms-1"
                      style={{ color: "#1b4332", cursor: "help" }}
                      title={pistaHorometro}
                    ></i>
                  )}
                </label>
                <Form.Control
                  type="number"
                  step="any"
                  value={form.horomIngreso}
                  onChange={(e) => cambiar("horomIngreso", e.target.value)}
                  title={pistaHorometro || undefined}
                  style={estiloCelda}
                />
              </div>

              <div style={{ width: "92px" }}>
                <label className="text-muted d-block" style={{ fontSize: "0.7rem" }}>Horóm. salida</label>
                <Form.Control type="number" step="any" value={form.horomSalida} onChange={(e) => cambiar("horomSalida", e.target.value)} style={estiloCelda} />
              </div>

              <div style={{ width: "64px" }}>
                <label className="text-muted d-block" style={{ fontSize: "0.7rem" }}>Horas CC</label>
                <div
                  className="d-flex align-items-center justify-content-center rounded-2 fw-bold"
                  style={{ ...estiloCelda, backgroundColor: "#e8f5ee", color: "#1b4332", border: "1px solid #a7d8bf" }}
                  title="Se calcula solo"
                >
                  {horasCCForm || "—"}
                </div>
              </div>

              <div style={{ width: "78px" }}>
                <label className="text-muted d-block" style={{ fontSize: "0.7rem" }}>Combust.</label>
                <Form.Control type="number" value={form.combustible} onChange={(e) => cambiar("combustible", e.target.value)} style={estiloCelda} />
              </div>

              <div style={{ width: "110px" }}>
                <label className="text-muted d-block" style={{ fontSize: "0.7rem" }}>Turbo</label>
                <SelectBuscador
                  opciones={opcionesTurbo}
                  valor={form.turbo}
                  onChange={(v) => cambiar("turbo", v)}
                  placeholder="—"
                  style={estiloCelda}
                />
              </div>

              <div style={{ width: "78px" }}>
                <label className="text-muted d-block" style={{ fontSize: "0.7rem" }}>Comb. turbo</label>
                <Form.Control type="number" value={form.combTurbo} onChange={(e) => cambiar("combTurbo", e.target.value)} style={estiloCelda} />
              </div>

              {/* Pegado a la derecha, justo arriba de Excel. Colch. Hs. va
                  arriba de Resumen, en la misma columna (08/11/2026): al
                  lado no entraba en San Pablo, que tiene dos horarios más. */}
              <div className="ms-auto d-flex flex-column" style={{ gap: "2px" }}>
                {conColchonHs && botonColchon}
                {botonResumen}
              </div>
            </div>

            {/* Fila 2: el resto de los datos del parte */}
            <div className="d-flex align-items-end gap-2 flex-wrap mt-2" onKeyDown={alPresionarEnter}>
              <div style={{ width: "120px" }}>
                <label className="text-muted d-block" style={{ fontSize: "0.7rem" }}>Lote</label>
                {conPadronDeLotes ? (
                  <SelectBuscador
                    libre
                    opciones={opcionesLote}
                    valor={form.lote}
                    onChange={(v) => elegirLote(-1, v)}
                    placeholder="Lote"
                    title="Los lotes se dan de alta en Variables › Lotes"
                    style={estiloCelda}
                  />
                ) : (
                  <>
                    <Form.Control list="lotes-usados" value={form.lote} onChange={(e) => cambiar("lote", e.target.value)} style={estiloCelda} />
                    <datalist id="lotes-usados">
                      <option value={SIN_LOTE} />
                      {lotesUsados.filter((l) => l !== SIN_LOTE).map((l) => <option key={l} value={l} />)}
                    </datalist>
                  </>
                )}
              </div>

              {/* El rótulo es el estado: arriba del círculo dice en qué está. */}
              {conEstado && (
                <div style={{ width: "72px" }}>
                  <label
                    className="d-block fw-semibold text-center"
                    style={{
                      fontSize: "0.7rem",
                      color: !estadoEnForm ? "#94a3b8" : form.terminado ? "#15803d" : "#dc2626",
                    }}
                  >
                    {!estadoEnForm ? "—" : form.terminado ? "Terminado" : "En proceso"}
                  </label>
                  <div className="d-flex align-items-center justify-content-center" style={{ height: "30px" }}>
                    <CirculoEstado
                      terminado={form.terminado}
                      inactivo={!estadoEnForm}
                      onClick={() => alternarTerminado(-1)}
                      deshabilitado={!estadoEnForm}
                      tamano={20}
                    />
                  </div>
                </div>
              )}

              {/* Los lotes que se suman en el mismo día (07/10/2026), cada uno
                  con su estado. Las horas del día se dividen entre ellos según
                  las plantas de cada lote. */}
              {estadoEnForm &&
                form.otrosLotes.map((l, i) => (
                  <div key={i} className="d-flex align-items-end gap-1">
                    <div style={{ width: "110px" }}>
                      <label className="text-muted d-block" style={{ fontSize: "0.7rem" }}>Lote {i + 2}</label>
                      <SelectBuscador
                        libre
                        opciones={opcionesLote}
                        valor={l.lote}
                        onChange={(v) => elegirLote(i, v)}
                        placeholder="Lote"
                        style={estiloCelda}
                      />
                    </div>
                    <div style={{ width: "62px" }}>
                      <label
                        className="d-block fw-semibold text-center"
                        style={{ fontSize: "0.7rem", color: l.terminado ? "#15803d" : "#dc2626" }}
                      >
                        {l.terminado ? "Terminado" : "En proceso"}
                      </label>
                      <div className="d-flex align-items-center justify-content-center" style={{ height: "30px" }}>
                        <CirculoEstado terminado={l.terminado} onClick={() => alternarTerminado(i)} tamano={20} />
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-link text-danger p-0 mb-1"
                      title="Sacar este lote"
                      onClick={() => setForm((f) => ({ ...f, otrosLotes: f.otrosLotes.filter((_, j) => j !== i) }))}
                    >
                      <i className="bi bi-x-circle"></i>
                    </button>
                  </div>
                ))}
              {estadoEnForm && !(conPadronDeLotes && esLoteAlambrados(form.lote)) && (
                <button
                  type="button"
                  className="btn btn-sm btn-outline-success mb-1"
                  style={{ fontSize: "0.72rem", padding: "2px 8px" }}
                  title="Otro lote hecho el mismo día: las horas se dividen según las plantas de cada lote"
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      cantidad: "",
                      otrosLotes: [...f.otrosLotes, { lote: "", terminado: false }],
                    }))
                  }
                >
                  <i className="bi bi-plus-lg"></i> Lote
                </button>
              )}

              <div style={{ width: "150px" }}>
                <label className="text-muted d-block" style={{ fontSize: "0.7rem" }}>
                  Observaciones {conColchon && <span className="text-danger">*</span>}
                  {/* Lo que se le agrega al final al guardar. */}
                  {alambradosEnForm && <span style={{ color: "#92400e" }}>{textoTancadas(form.tancadas)}</span>}
                </label>
                <Form.Control
                  list="obs-usadas"
                  value={form.observacion}
                  onChange={(e) => cambiar("observacion", e.target.value)}
                  placeholder={alambradosEnForm ? OBSERVACION_ALAMBRADOS : undefined}
                  title={
                    alambradosEnForm
                      ? "Al guardar se agregan las tancadas al final"
                      : conColchon
                        ? "Con Colch. Hs. las observaciones son obligatorias"
                        : undefined
                  }
                  style={{
                    ...estiloCelda,
                    // En rojo mientras falten con Colch. Hs. (08/11/2026).
                    borderColor: conColchon && !(form.observacion || "").trim() ? "#dc2626" : undefined,
                  }}
                />
                <datalist id="obs-usadas">
                  {observacionesUsadas.map((o) => <option key={o} value={o} />)}
                </datalist>
              </div>

              <div style={{ width: "185px" }}>
                {/* El rótulo queda como estaba: el "?" va al costado sin
                    agrandar el renglón (lineHeight 0). */}
                <label className="text-muted d-block" style={{ fontSize: "0.7rem" }}>
                  Tarea <span className="text-danger">*</span>
                  <button
                    type="button"
                    className="btn btn-link p-0 border-0 align-middle"
                    style={{ fontSize: "1.05rem", lineHeight: 0, color: "#1b4332", marginLeft: "1rem", verticalAlign: "middle", position: "relative", top: "-4px" }}
                    title="Guía de tareas: qué tarea va para cada trabajo"
                    onClick={() => setVerGuiaTareas(true)}
                  >
                    <i className="bi bi-question-circle-fill"></i>
                  </button>
                </label>
                <SelectBuscador
                  opciones={opcionesTarea}
                  valor={form.tarea}
                  onChange={(v) => cambiar("tarea", v)}
                  placeholder="—"
                  style={estiloCelda}
                />
              </div>

              <div style={{ width: "80px", position: "relative" }}>
                <label className="text-muted d-block" style={{ fontSize: "0.7rem" }}>
                  Cantidad {(pideCantidad || alambradosEnForm) && <span className="text-danger">*</span>}
                </label>
                {/* Con varios lotes la cantidad la arma el reparto de cada uno. */}
                <Form.Control
                  type="number"
                  value={variosLotesEnForm ? "" : alambradosEnForm ? form.tancadas : form.cantidad}
                  onChange={(e) => cambiar(alambradosEnForm ? "tancadas" : "cantidad", e.target.value)}
                  onFocus={() => setEnCantidad(true)}
                  onBlur={() => setEnCantidad(false)}
                  disabled={variosLotesEnForm}
                  placeholder={variosLotesEnForm ? "Reparto" : undefined}
                  title={variosLotesEnForm ? "Con varios lotes la cantidad sale del reparto de cada lote" : undefined}
                  style={estiloCelda}
                />
                {/* Flota debajo del campo, sin correr la planilla. */}
                {alambradosEnForm && enCantidad && (
                  <div
                    className="rounded-2 px-2 py-1 fw-semibold shadow-sm"
                    style={{
                      position: "absolute",
                      top: "100%",
                      left: 0,
                      marginTop: "3px",
                      zIndex: 20,
                      whiteSpace: "nowrap",
                      fontSize: "0.7rem",
                      backgroundColor: "#fef3c7",
                      color: "#92400e",
                      border: "1px solid #fcd34d",
                    }}
                  >
                    Cargar cant. de tancadas
                  </div>
                )}
              </div>

              <div style={{ width: "140px" }}>
                <label className="text-muted d-block" style={{ fontSize: "0.7rem" }}>
                  Cliente <span className="text-danger">*</span>
                </label>
                {/* Desplegable con buscador: solo los clientes del padrón
                    (Altas › Clientes), sin escribir a mano (04/10/2026). */}
                <SelectBuscador
                  opciones={opcionesDeClientes(clientesActivos, form.cliente)}
                  vacio={null}
                  valor={form.cliente}
                  onChange={(v) => cambiar("cliente", v)}
                  placeholder="Cliente"
                  title="Define con qué precio de Variables se paga la tarea"
                  style={{
                    ...estiloCelda,
                    // En rojo mientras esté vacío: sin cliente el parte no entra.
                    borderColor: (form.cliente || "").trim() ? undefined : "#dc2626",
                  }}
                />
              </div>

              {/* Valores provisorios: prendido, el parte se guarda con lo que
                  haya, sin validar. Se apaga al completarlo con los datos
                  reales y ahí vuelven todas las validaciones. */}
              <button
                type="button"
                onClick={alternarProvisorio}
                // Enter en el botón no tiene que guardar el parte de la fila.
                onKeyDown={(e) => e.stopPropagation()}
                className="btn btn-sm d-flex align-items-center gap-1 flex-shrink-0 rounded-3 ms-4"
                style={{
                  fontSize: "0.78rem",
                  height: "30px",
                  padding: "0 10px",
                  border: `1px solid ${form.provisorio ? "#b45309" : "#cbd5e1"}`,
                  backgroundColor: form.provisorio ? "#fef3c7" : "#fff",
                  color: form.provisorio ? "#92400e" : "#1e293b",
                  fontWeight: form.provisorio ? 700 : 500,
                }}
                title={
                  form.provisorio
                    ? "Valores provisorios: se guarda sin validar. Apáguelo al cargar los datos reales."
                    : "Guardar con valores provisorios, sin validar, para completar al final de la jornada"
                }
                aria-pressed={form.provisorio}
              >
                <i className={`bi ${form.provisorio ? "bi-hourglass-split" : "bi-hourglass"}`}></i>
                Provisorio
              </button>

              <Button
                size="sm"
                onClick={guardarParte}
                disabled={guardando}
                className="rounded-3 px-3 d-flex align-items-center gap-1"
                style={{ backgroundColor: editando ? "#0e7490" : "#15803d", borderColor: "transparent", fontSize: "0.78rem", height: "30px", fontWeight: 600 }}
              >
                <i className={`bi bi-${editando ? "check-lg" : "plus-lg"}`}></i>
                <span>{editando ? "Guardar" : "Agregar"}</span>
              </Button>

              {editando && (
                <Button
                  size="sm"
                  variant="outline-secondary"
                  onClick={limpiarForm}
                  className="rounded-3 px-2"
                  style={{ fontSize: "0.78rem", height: "30px" }}
                >
                  Cancelar
                </Button>
              )}

              {/* Colch. Hs. (08/11/2026): solo con Horas La Martina, a la
                  derecha de Agregar. Se prende y se apaga tocándolo. */}
              {colchonEnForm && (
                <div className="ms-2" style={{ width: "62px" }}>
                  <label
                    className="d-block fw-semibold text-center"
                    style={{ fontSize: "0.7rem", color: form.colchonHs ? "#dc2626" : "#64748b" }}
                  >
                    Colch. Hs.
                  </label>
                  <div className="d-flex align-items-center justify-content-center" style={{ height: "30px" }}>
                    <button
                      type="button"
                      onClick={() => cambiar("colchonHs", !form.colchonHs)}
                      // Enter en el círculo no tiene que guardar el parte.
                      onKeyDown={(e) => e.stopPropagation()}
                      aria-pressed={form.colchonHs}
                      title={
                        form.colchonHs
                          ? "Colchón de horas: prendido (las observaciones son obligatorias). Tocar para apagarlo."
                          : "Marcar como colchón de horas"
                      }
                      className="p-0 d-flex align-items-center justify-content-center"
                      style={{
                        width: "20px",
                        height: "20px",
                        borderRadius: "50%",
                        border: `2px solid ${form.colchonHs ? "#dc2626" : "#94a3b8"}`,
                        backgroundColor: form.colchonHs ? "#fef08a" : "#fff",
                        cursor: "pointer",
                      }}
                    >
                      {form.colchonHs && <i className="bi bi-check-lg" style={{ fontSize: "0.75rem", color: "#dc2626", lineHeight: 1 }}></i>}
                    </button>
                  </div>
                </div>
              )}

              {/* Pegado a la derecha, a la altura de Agregar. */}
              <div className="ms-auto">{botonExcel}</div>
            </div>
          </Card>
        )}

        {/* Avisos compactos + el corte grueso, que tiene que pisar el borde
            que index.css le pone a todas las celdas de tabla con !important. */}
        <style>{`
          .swal-compacto .swal2-title {
            font-size: 1rem !important;
            padding: 0 !important;
            line-height: 1.3;
          }
          .swal-compacto .swal2-html-container {
            font-size: 0.82rem !important;
            margin: 0.4rem 0 0 !important;
          }
          .swal-compacto .swal2-icon {
            width: 2.4em !important;
            height: 2.4em !important;
            margin: 0.4rem auto 0.3rem !important;
          }
          .swal-compacto .swal2-icon .swal2-icon-content { font-size: 1.6em !important; }
          .swal-compacto .swal2-actions { margin: 0.7rem 0 0.2rem !important; }
          .swal-compacto .swal2-styled {
            font-size: 0.82rem !important;
            padding: 0.4em 1.1em !important;
          }
          .swal-compacto .swal2-input,
          .swal-compacto .swal2-select {
            font-size: 0.85rem !important;
            height: 2.2em !important;
            margin: 0.5rem auto 0 !important;
          }
          .swal-compacto .swal2-validation-message { font-size: 0.78rem !important; }
          .tabla-certificado th.sep-bloque,
          .tabla-certificado td.sep-bloque {
            border-right: 3px solid #000000 !important;
          }
        `}</style>

        {/* Corte entre la carga y la tabla: fino pero oscuro, para que se vea
            dónde termina lo que se escribe y empieza lo cargado. */}
        <div
          className="flex-shrink-0 mb-2"
          style={{ borderTop: "2px solid #1b4332" }}
        />

        {/* Barra de Filtros */}
        <Card className="shadow-sm border-0 rounded-3 px-3 py-2 bg-white flex-shrink-0 mb-2">
          {/* Una sola fila: nowrap para que no se parta y justify-between para
              que el sobrante se reparta entre los filtros en vez de dejar un
              hueco muerto a la derecha. */}
          <div className="d-flex align-items-center flex-nowrap justify-content-between gap-3 w-100">
            {/* Buscador de Texto */}
            <div style={{ width: "205px", minWidth: 0, flexShrink: 1 }}>
              <div className="input-group input-group-sm">
                <span
                  className="input-group-text bg-light border-end-0 text-muted"
                  style={{ padding: "3px 9px", height: "32px" }}
                >
                  <i className="bi bi-search" style={{ fontSize: "0.8rem" }}></i>
                </span>
                <Form.Control
                  type="text"
                  placeholder="Buscar..."
                  title="Busca en personal, CC, cliente, tarea, lote y observaciones"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  className={`border-start-0 ps-0 ${busqueda ? "fw-bold filtro-activo" : ""}`}
                  style={{
                    fontSize: "0.82rem",
                    height: "32px",
                    padding: "3px 8px",
                    color: busqueda ? "#dc2626" : "#1e293b",
                    fontWeight: busqueda ? "700" : "normal",
                  }}
                />
                {busqueda && (
                  <button
                    className="btn btn-outline-secondary border-start-0 d-flex align-items-center justify-content-center"
                    type="button"
                    onClick={() => setBusqueda("")}
                    title="Limpiar búsqueda"
                    style={{ padding: "0 6px", height: "32px" }}
                  >
                    <i className="bi bi-x" style={{ fontSize: "0.9rem" }}></i>
                  </button>
                )}
              </div>
            </div>

            {/* Filtro por Fecha */}
            <div className="d-flex align-items-center gap-1" style={{ minWidth: 0 }}>
              <span className="fw-bold text-dark small flex-shrink-0" style={{ fontSize: "0.75rem" }}>
                Fecha:
              </span>
              <div className="input-group input-group-sm" style={{ width: "134px", minWidth: 0 }}>
                <Form.Control
                  type="date"
                  value={filtroFecha}
                  onChange={(e) => setFiltroFecha(e.target.value)}
                  className={`rounded-3 ${filtroFecha ? "rounded-end-0 border-end-0 fw-bold filtro-activo" : ""}`}
                  style={{
                    fontSize: "0.82rem",
                    height: "32px",
                    padding: "3px 8px",
                    color: filtroFecha ? "#dc2626" : "#1e293b",
                    fontWeight: filtroFecha ? "700" : "normal",
                  }}
                />
                {filtroFecha && (
                  <button
                    className="btn btn-outline-secondary border-start-0 d-flex align-items-center justify-content-center"
                    type="button"
                    onClick={() => setFiltroFecha("")}
                    title="Limpiar filtro fecha"
                    style={{ padding: "0 6px", height: "32px" }}
                  >
                    <i className="bi bi-x" style={{ fontSize: "0.9rem" }}></i>
                  </button>
                )}
              </div>
            </div>

            {/* Filtro por Personal */}
            <FiltroSelect
              etiqueta="Personal"
              ancho="168px"
              valor={filtroPersona}
              vacio="Todos"
              onChange={setFiltroPersona}
              opciones={personasDelPeriodo}
            />

            {/* Filtro por Tarea */}
            <FiltroSelect
              etiqueta="Tarea"
              ancho="168px"
              valor={filtroTarea}
              vacio="Todas"
              onChange={setFiltroTarea}
              opciones={tareasDelPeriodo}
            />

            {/* Filtro por CC */}
            <FiltroSelect
              etiqueta="CC"
              ancho="98px"
              valor={filtroCC}
              vacio="Todos"
              onChange={setFiltroCC}
              opciones={ccDelPeriodo}
            />

            {/* Filtro por Cliente */}
            <FiltroSelect
              etiqueta="Cliente"
              ancho="132px"
              valor={filtroCliente}
              vacio="Todos"
              onChange={setFiltroCliente}
              opciones={clientesDelPeriodo.map((c) => [c, c])}
            />

            {/* Filtro por Turbo */}
            <FiltroSelect
              etiqueta="Turbo"
              ancho="112px"
              valor={filtroTurbo}
              vacio="Todos"
              onChange={setFiltroTurbo}
              opciones={turbosDelPeriodo.map((t) => [t, t])}
            />

            {/* Filtro de alarmas: un círculo que se prende y deja solo los
                partes con desvío de consumo o de rendimiento. */}
            <button
              type="button"
              onClick={() => setSoloAlarmas((v) => !v)}
              className="btn btn-sm d-flex align-items-center gap-1 flex-shrink-0 rounded-pill"
              style={{
                fontSize: "0.78rem",
                height: "32px",
                padding: "0 10px",
                border: `1px solid ${soloAlarmas ? "#dc2626" : "#cbd5e1"}`,
                backgroundColor: soloAlarmas ? "#fee2e2" : "#fff",
                color: soloAlarmas ? "#b91c1c" : "#1e293b",
                fontWeight: soloAlarmas ? 700 : 500,
              }}
              title={soloAlarmas ? "Mostrar todos los partes" : "Mostrar solo los partes con alarma de desvío"}
              aria-pressed={soloAlarmas}
            >
              <i
                className={`bi ${soloAlarmas ? "bi-record-circle-fill" : "bi-circle"}`}
                style={{ color: soloAlarmas ? "#dc2626" : "#94a3b8" }}
              ></i>
              Alarmas
              <span
                className="rounded-pill px-1"
                style={{ backgroundColor: cantidadConAlarma ? "#dc2626" : "#e2e8f0", color: cantidadConAlarma ? "#fff" : "#64748b", fontSize: "0.68rem", minWidth: "18px" }}
              >
                {cantidadConAlarma}
              </span>
            </button>

            {/* Los provisorios que quedan por completar. Solo aparece cuando
                hay alguno (o con el filtro puesto, para poder sacarlo). */}
            {(cantidadProvisorios > 0 || soloProvisorios) && (
              <button
                type="button"
                onClick={() => setSoloProvisorios((v) => !v)}
                className="btn btn-sm d-flex align-items-center gap-1 flex-shrink-0 rounded-pill"
                style={{
                  fontSize: "0.78rem",
                  height: "32px",
                  padding: "0 10px",
                  border: `1px solid ${soloProvisorios ? "#b45309" : "#cbd5e1"}`,
                  backgroundColor: soloProvisorios ? "#fef3c7" : "#fff",
                  color: soloProvisorios ? "#92400e" : "#1e293b",
                  fontWeight: soloProvisorios ? 700 : 500,
                }}
                title={soloProvisorios ? "Mostrar todos los partes" : "Mostrar solo los partes provisorios, sin completar"}
                aria-pressed={soloProvisorios}
              >
                <i className="bi bi-hourglass-split" style={{ color: "#b45309" }}></i>
                Provisorios
                <span
                  className="rounded-pill px-1"
                  style={{ backgroundColor: "#b45309", color: "#fff", fontSize: "0.68rem", minWidth: "18px" }}
                >
                  {cantidadProvisorios}
                </span>
              </button>
            )}

          </div>
        </Card>

        {/* Tabla de partes */}
        <div
          className="flex-grow-1 shadow-sm rounded-3 bg-white"
          style={{ overflowY: "auto", overflowX: "hidden", border: "1px solid #cbd5e1" }}
        >
          <Table size="sm" className="tabla-certificado tabla-informe text-center align-middle mb-0" style={{ whiteSpace: "nowrap", fontSize: "0.7rem", width: "100%" }}>
            <thead style={{ position: "sticky", top: 0, zIndex: 10, backgroundColor: "#1b4332", color: "#fff" }}>
              <tr className="fw-normal align-middle">
                {[
                  "Fecha", "Personal",
                  ...(dosTurnos
                    ? ["Entrada 1", "Salida 1", "Entrada 2", "Salida 2"]
                    : ["Ingreso", "Egreso"]),
                  { h: "Total hs", sep: true },
                  "CC", "Horóm. entra", "Horóm. sal.", "Horas CC", { h: "Combust.", sep: true },
                  "Turbo", { h: "Comb. turbo", sep: true }, "Cliente", "Lote", ...(conEstado ? [""] : []), "Observaciones", "Tarea", "Cantidad", "Un.", "",
                ].map((col, i) => {
                  const { h, sep } = typeof col === "string" ? { h: col, sep: false } : col;
                  return (
                    <th
                      key={i}
                      className={sep ? SEP : undefined}
                      style={{
                        backgroundColor: "#1b4332",
                        color: "#fff",
                        padding: "3px 5px",
                        fontSize: "0.66rem",
                        fontWeight: 600,
                        // El encabezado también parte ("Horóm. entra" en dos
                        // renglones) para no ser él el que ensancha la tabla.
                        whiteSpace: "normal",
                      }}
                    >
                      {h}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {partesFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={19} className="text-muted py-4" style={{ fontSize: "0.85rem" }}>
                    {hayFiltro
                      ? "Ningún parte coincide con los filtros"
                      : "No hay partes cargados en este período"}
                  </td>
                </tr>
              ) : (
                partesFiltrados.map((p) => (
                  <tr
                    key={p._id}
                    className={
                      [p.provisorio && "fila-provisoria", editando === p._id && "fila-editando"]
                        .filter(Boolean)
                        .join(" ") || undefined
                    }
                  >
                    <td className="fw-semibold text-dark">
                      {formatFecha(p.fecha)}
                      {p.provisorio && (
                        <i
                          className="bi bi-hourglass-split ms-1"
                          style={{ color: "#b45309" }}
                          title="Provisorio: faltan los datos reales. Edite el parte, complételo y apague Provisorio."
                        ></i>
                      )}
                      {/* Posterior al cierre pero dejado en este mes: con su
                          explicación va en ámbar; sin ella en rojo, hasta que
                          se la cargue editando el parte. */}
                      {periodo.hasta && soloFecha(p.fecha) > periodo.hasta && (
                        <i
                          className={`bi ${
                            p.motivoFueraDeCierre ? "bi-info-circle-fill" : "bi-exclamation-triangle-fill"
                          } ms-1`}
                          style={{ color: p.motivoFueraDeCierre ? "#b45309" : "#dc2626" }}
                          title={
                            p.motivoFueraDeCierre
                              ? `Posterior al cierre: ${p.motivoFueraDeCierre}`
                              : "Posterior al cierre y sin explicación: edite el parte para cargarla"
                          }
                        ></i>
                      )}
                    </td>
                    <td className="text-start ps-2" style={AJUSTA}>
                      {p.persona?.apellidoNombre || "—"}
                      <AlertaDesvio parte={p} desvios={desviosPorParte.get(p._id) || []} />
                    </td>
                    <td className="text-secondary">{p.horaIngreso || "—"}</td>
                    <td className="text-secondary">{p.horaEgreso || "—"}</td>
                    {dosTurnos && (
                      <>
                        <td className="text-secondary">{p.horaIngreso2 || "—"}</td>
                        <td className="text-secondary">{p.horaEgreso2 || "—"}</td>
                      </>
                    )}
                    <td className={`fw-bold ${SEP}`} style={{ color: "#1b4332" }}>{p.totalHoras || "—"}</td>
                    {/* Horómetro que puede no andar (ver motivosHorometro):
                        el CC va en una pastilla roja con letras blancas, del
                        alto del número, como el lote terminado (03/11/2026). */}
                    {horometroSospechoso.has(p._id) ? (
                      <td>
                        <span
                          className="px-2 rounded-pill fw-semibold"
                          style={{ backgroundColor: "#dc2626", color: "#fff" }}
                          title={`El horómetro puede no estar andando:\n- ${horometroSospechoso
                            .get(p._id)
                            .join("\n- ")}`}
                        >
                          {p.cc?.cc || "—"}
                        </span>
                      </td>
                    ) : (
                      <td>{p.cc?.cc || "—"}</td>
                    )}
                    <td className="text-secondary">{p.horomIngreso ?? "—"}</td>
                    <td className="text-secondary">{p.horomSalida ?? "—"}</td>
                    <td className="fw-bold" style={{ color: "#1b4332" }}>{p.horasCC || "—"}</td>
                    <td className={`text-secondary ${SEP}`}>{p.combustible ?? "—"}</td>
                    <td className="text-secondary">{p.turbo || "—"}</td>
                    <td className={`text-secondary ${SEP}`}>{p.combTurbo ?? "—"}</td>
                    {/* Define con qué precio de Variables se paga la tarea. */}
                    <td className="text-start ps-2 text-secondary" style={AJUSTA}>{p.cliente || "—"}</td>
                    {/* El lote terminado se marca: número blanco sobre verde.
                        En proceso va como cualquier otro dato. */}
                    {/* Con varios lotes en el día van todos, cada uno con su
                        estado (07/10/2026). */}
                    {/* Una sola palabra va centrada; más de una, pegada a la
                        izquierda para que entre todo (04/11/2026). */}
                    <td
                      className={`text-secondary ${
                        /\s/.test(lotesDelParte(p).map((l) => l.lote.trim()).join(", ")) ? "text-start ps-2" : ""
                      }`}
                      style={AJUSTA}
                    >
                      {lotesDelParte(p).length
                        ? lotesDelParte(p).map((l, i) => (
                            <span key={i}>
                              {i > 0 && ", "}
                              {parteLlevaEstado(p) && l.terminado ? (
                                <span
                                  className="px-2 rounded-pill fw-semibold"
                                  style={{ backgroundColor: "#15803d", color: "#fff" }}
                                >
                                  {l.lote}
                                </span>
                              ) : (
                                l.lote
                              )}
                            </span>
                          ))
                        : "—"}
                    </td>
                    {/* Solo muestra cómo está: para cambiarlo hay que editar
                        el parte. Con varios lotes, verde recién cuando están
                        todos terminados. Gris si el lote ya lo completó otra
                        jornada (07/10/2026). */}
                    {conEstado && (
                      <td style={{ padding: "3px 5px" }}>
                        {parteLlevaEstado(p) ? (
                          <CirculoEstado
                            terminado={lotesDelParte(p).length > 0 && lotesDelParte(p).every((l) => l.terminado)}
                            completo={estaCompleto(p)}
                            tamano={18}
                            soloLectura
                          />
                        ) : (
                          <span className="text-secondary">—</span>
                        )}
                      </td>
                    )}
                    <td className="text-start ps-2 text-secondary" style={AJUSTA}>{p.observacion || "—"}</td>
                    <td className="text-start ps-2" style={AJUSTA}>{p.tarea?.tarea || "—"}</td>
                    {/* La cantidad de un lote terminado la escribió el reparto, no
                        una persona: se marca para que se entienda de dónde salió. */}
                    {/* Un día de alto rendimiento se destaca en ámbar, como el
                        cartel del informe de tareas por personal. */}
                    <td
                      className="fw-semibold"
                      style={
                        p.colchonHs
                          ? undefined
                          : enAltoRendimiento.has(p._id)
                          ? { color: "#b45309", fontWeight: 700 }
                          : p.repartido
                          ? { color: "#15803d" }
                          : undefined
                      }
                      title={
                        p.colchonHs
                          ? "Colch. Hs.: colchón de horas"
                          : enAltoRendimiento.has(p._id)
                          ? "Día de alto rendimiento: se paga con el neto alto Rto."
                          : p.repartido
                          ? "Repartida al terminar el lote, según las horas de la jornada"
                          : undefined
                      }
                    >
                      {p.colchonHs ? (
                        <span className="px-2 rounded-2" style={ESTILO_COLCHON}>
                          {p.cantidad ?? "—"}
                        </span>
                      ) : (
                        p.cantidad ?? "—"
                      )}
                    </td>
                    <td className="text-secondary">{p.tarea?.unidad || "—"}</td>
                    <td>
                      <div className="d-flex justify-content-center gap-1">
                        {p.pagoDe ? (
                          // Lo arma el reparto: se corrige editando la jornada.
                          <i
                            className="bi bi-lock"
                            style={{ fontSize: "0.75rem", color: "#15803d" }}
                            title="Pago por lote terminado de una jornada de otra certificación: se corrige editando esa jornada"
                          ></i>
                        ) : cerrado ? (
                          <span className="text-muted" style={{ fontSize: "0.7rem" }}>—</span>
                        ) : (
                          <>
                            <button
                              onClick={() => editarParte(p)}
                              className="btn btn-sm btn-outline-primary d-flex align-items-center justify-content-center rounded-2 p-0"
                              style={{ width: "22px", height: "22px" }}
                              title="Editar"
                            >
                              <i className="bi bi-pencil" style={{ fontSize: "0.7rem" }}></i>
                            </button>
                            <button
                              onClick={() => eliminarParte(p)}
                              className="btn btn-sm btn-outline-danger d-flex align-items-center justify-content-center rounded-2 p-0"
                              style={{ width: "22px", height: "22px" }}
                              title="Eliminar"
                            >
                              <i className="bi bi-trash" style={{ fontSize: "0.7rem" }}></i>
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        </div>
      </Container>
    </div>
  );
}

export default ProduccionCertificadoMes;
