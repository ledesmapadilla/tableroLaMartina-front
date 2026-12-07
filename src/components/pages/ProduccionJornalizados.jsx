import { useEffect, useMemo, useRef, useState } from "react";
import Swal from "sweetalert2";
import { useLocation, useNavigate } from "react-router-dom";
import { Container, Table, Button, Form, Card, Modal } from "react-bootstrap";
import { nuevoWorkbook } from "../../helpers/excel";
import SelectBuscador from "../shared/SelectBuscador";
import { usePermisos } from "../../context/permisos";
import { nombreEstablecimiento } from "../../utils/establecimientos";

/**
 * Jornalizados (02/11/2026): se entra con el botón rojo de la planilla de
 * carga de datos. Una fila por persona y día con el horario en dos tramos,
 * igual que la planilla de partes, y la tarea realizada escrita a mano. No va
 * a la certificación: es una tabla aparte de cada campo, con filtros y su
 * Excel. Lo carga el que puede editar la certificación.
 *
 * Obligatorios: fecha, personal, la tarea y al menos un tramo completo. Con
 * Provisorio se guarda con fecha y personal, con los mismos criterios de la
 * planilla de partes: con un día provisorio sin completar, a esa persona no se
 * le carga otro día (ni provisorio ni completo). El back controla lo mismo.
 */

const FORM_VACIO = {
  fecha: "",
  persona: "",
  horaIngreso: "",
  horaEgreso: "",
  horaIngreso2: "",
  horaEgreso2: "",
  tarea: "",
  provisorio: false,
};

// Las horas de colchón: fondo amarillo y letra roja solo detrás del número,
// como en la planilla de partes.
const ESTILO_COLCHON = { color: "#dc2626", fontWeight: 700, backgroundColor: "#fef08a" };

// El rojo del botón que trae acá.
const ROJO = "#b91c1c";

const avisar = (opciones) =>
  Swal.fire({
    width: "330px",
    padding: "0.85rem",
    customClass: { popup: "swal-compacto" },
    ...opciones,
  });

const avisarProvisorioPendiente = (texto) =>
  avisar({ icon: "warning", title: "Hay un día provisorio sin completar", text: texto, confirmButtonColor: "#1e293b" });

const soloFecha = (iso) => (iso || "").slice(0, 10);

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

// Las mismas cuentas de la planilla de partes (y del backend): "HH:mm" a
// minutos, un tramo que cruza la medianoche y los dos tramos que no se pisan.
const aMinutos = (h) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec((h || "").trim());
  if (!m) return null;
  const hs = Number(m[1]);
  const min = Number(m[2]);
  return hs > 23 || min > 59 ? null : hs * 60 + min;
};

const minutosDelTramo = (ingreso, egreso) => {
  const i = aMinutos(ingreso);
  const e = aMinutos(egreso);
  if (i === null || e === null) return 0;
  return e >= i ? e - i : 1440 - i + e;
};

const calcularHoras = (ingreso, egreso) =>
  Math.round((minutosDelTramo(ingreso, egreso) / 60) * 100) / 100;

const AVISO_SOLAPE = "El segundo tramo se pisa con el primero: la Entrada 2 tiene que ser posterior a la Salida 1";
// En Berdina el segundo tramo es el colchón de horas (30/11/2026).
const AVISO_SOLAPE_COLCHON = "El colchón se pisa con el horario: la entrada del colchón tiene que ser posterior a la Salida";

/**
 * Colchón de horas en Berdina (30/11/2026): el segundo tramo (horaIngreso2 /
 * horaEgreso2) se carga abajo, bajo "Colchón de horas", no suma al total del
 * día (ni a los jornales) y va al contador Colch. Hs. de la carga de datos.
 * El back guarda esas horas en horasColchon. En San Pablo siguen siendo dos
 * tramos de la jornada.
 */
const conColchonEn = (establecimiento) => establecimiento !== "san-pablo";
// El rótulo "Colchón de horas", a la izquierda de sus boxes (en dos renglones).
const ANCHO_ROTULO_COLCHON = "58px";

const tramosSeSolapan = ({ horaIngreso, horaEgreso, horaIngreso2, horaEgreso2 }) => {
  const inicio1 = aMinutos(horaIngreso);
  const inicio2 = aMinutos(horaIngreso2);
  if (inicio1 === null || inicio2 === null) return false;
  const fin1 = aMinutos(horaEgreso);
  const cruzaMedianoche = fin1 !== null && fin1 < inicio1;
  if (!cruzaMedianoche && inicio2 < inicio1) return true;
  const despues = (inicio2 - inicio1 + 1440) % 1440;
  if (despues < minutosDelTramo(horaIngreso, horaEgreso)) return true;
  return despues + minutosDelTramo(horaIngreso2, horaEgreso2) > 1440;
};

// Al menos un tramo con entrada y salida.
const tieneTramoCompleto = (f) => Boolean((f.horaIngreso && f.horaEgreso) || (f.horaIngreso2 && f.horaEgreso2));

const nfHoras = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

// El desplegable de filtro del resto del proyecto (ver formato-tablas.md):
// en rojo cuando está activo, con la cruz para limpiarlo.
const FiltroSelect = ({ etiqueta, ancho, valor, vacio, onChange, opciones }) => {
  const activo = valor !== vacio;
  return (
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

// Un filtro de fecha con el mismo formato: rojo si está puesto y la cruz al
// costado.
const FiltroFecha = ({ etiqueta, valor, onChange }) => (
  <div className="d-flex align-items-center gap-1" style={{ minWidth: 0 }}>
    <span className="fw-bold text-dark small flex-shrink-0" style={{ fontSize: "0.75rem" }}>
      {etiqueta}:
    </span>
    <div className="input-group input-group-sm" style={{ width: "140px", minWidth: 0 }}>
      <Form.Control
        type="date"
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        className={`rounded-3 ${valor ? "rounded-end-0 border-end-0 fw-bold filtro-activo" : ""}`}
        style={{
          fontSize: "0.82rem",
          height: "32px",
          padding: "3px 8px",
          color: valor ? "#dc2626" : "#1e293b",
          fontWeight: valor ? "700" : "normal",
        }}
      />
      {valor && (
        <button
          className="btn btn-outline-secondary border-start-0 d-flex align-items-center justify-content-center"
          type="button"
          onClick={() => onChange("")}
          title={`Limpiar filtro ${etiqueta.toLowerCase()}`}
          style={{ padding: "0 6px", height: "32px" }}
        >
          <i className="bi bi-x" style={{ fontSize: "0.9rem" }}></i>
        </button>
      )}
    </div>
  </div>
);

const th = {
  backgroundColor: "#1b4332",
  color: "#fff",
  fontSize: "0.66rem",
  fontWeight: 600,
  verticalAlign: "middle",
  padding: "3px 5px",
  whiteSpace: "nowrap",
  textAlign: "center",
};
const td = { fontSize: "0.7rem", padding: "1px 5px", verticalAlign: "middle", textAlign: "center" };
const Raya = () => <span style={{ color: "#cbd5e1" }}>—</span>;

// La tarea entera, de solo lectura (formato-sweetalert.md, 4 bis).
const verTarea = (f) =>
  Swal.fire({
    title: "Tarea realizada",
    // Solo la tarea: el nombre y la fecha ya están en la fila.
    html: `<div style="text-align:left;white-space:pre-wrap;word-break:break-word"></div>`,
    width: "440px",
    confirmButtonText: "Cerrar",
    confirmButtonColor: "#1e293b",
    // El texto va con textContent: lo escribió una persona, no es html.
    didOpen: (popup) => {
      const caja = popup.querySelector(".swal2-html-container div:last-child");
      if (caja) caja.textContent = f.tarea || "";
    },
  });

// La planilla, o con `resumen` el resumen por personal (botón Resumen).
export default function ProduccionJornalizados({ establecimiento = "caspinchango", resumen = false }) {
  return resumen ? (
    <ResumenJornalizados establecimiento={establecimiento} />
  ) : (
    <PlanillaJornalizados establecimiento={establecimiento} />
  );
}

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
// "2026-10" → "Octubre 2026".
const nombreMes = (clave) => {
  const [a, m] = clave.split("-");
  return `${MESES[Number(m) - 1] || m} ${a}`;
};
// Quincenas (07/12/2026; antes 1–14 y 15–fin de mes): van del 26 al 10 y del
// 11 al 25. Cada una es del mes en que termina: la 1° de diciembre va del 26
// de noviembre al 10 de diciembre y la 2° del 11 al 25 de diciembre. El mes
// entero, del 26 del anterior al 25.
const DIA_FIN_1RA = 10;
const DIA_FIN_2DA = 25;
const claveMes = (a, m) => {
  const f = new Date(a, m - 1, 1); // corrige m = 0 o 13
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}`;
};
// El mes del período al que pertenece un día "2026-11-27" → "2026-12".
const mesDelPeriodo = (dia) => {
  const [a, m, d] = dia.split("-").map(Number);
  return d > DIA_FIN_2DA ? claveMes(a, m + 1) : `${dia.slice(0, 7)}`;
};
// Desde y hasta ("2026-11-26", "2026-12-10") de un mes "2026-12" y quincena
// "1", "2" o "Todas" (el mes entero).
const fechasDelPeriodo = (mes, quincena) => {
  const [a, mm] = mes.split("-").map(Number);
  const anterior = claveMes(a, mm - 1);
  const dia = (clave, d) => `${clave}-${String(d).padStart(2, "0")}`;
  return [
    quincena === "2" ? dia(mes, DIA_FIN_1RA + 1) : dia(anterior, DIA_FIN_2DA + 1),
    dia(mes, quincena === "1" ? DIA_FIN_1RA : DIA_FIN_2DA),
  ];
};
// Al entrar: la quincena en la que cae hoy y su mes.
const periodoDeHoy = () => {
  const hoy = new Date();
  const d = hoy.getDate();
  const mes = mesDelPeriodo(`${claveMes(hoy.getFullYear(), hoy.getMonth() + 1)}-${String(d).padStart(2, "0")}`);
  const quincena = d > DIA_FIN_1RA && d <= DIA_FIN_2DA ? "2" : "1";
  return { mes, quincena, fechas: fechasDelPeriodo(mes, quincena) };
};
// Jornales (16/11/2026): se cuentan por día, nunca fracciones. Un día es un
// jornal si llega a 6 hs de lunes a viernes (y domingo) o a 4 hs el sábado;
// con menos, ese día no suma. Las horas del día son las de todos sus registros.
const HS_JORNAL_SEMANA = 6;
const HS_JORNAL_SABADO = 4;
// En la planilla (07/12/2026) el jornal es el día con 6 hs o más, cualquier día (7 hs hasta el 07/12/2026).
const HS_JORNAL_PLANILLA = 6;
// Los registros que llevan jornal en la planilla: uno por persona y día con
// 6 hs o más (Total hs, sin el colchón). Si el día tiene varios registros se
// suman (todos los cargados, no solo los filtrados) y el jornal va en el
// primero que se ve.
const idsConJornal = (todas, visibles) => {
  const clave = (f) => `${f.persona?._id || ""}|${soloFecha(f.fecha)}`;
  const horas = new Map();
  todas.forEach((f) => horas.set(clave(f), (horas.get(clave(f)) || 0) + (Number(f.totalHoras) || 0)));
  const primera = new Map();
  visibles.forEach((f) => primera.has(clave(f)) || primera.set(clave(f), f._id));
  return new Set(
    [...primera].filter(([k]) => horas.get(k) + 1e-9 >= HS_JORNAL_PLANILLA).map(([, id]) => id)
  );
};
const minimoDelDia = (dia) => {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(a, m - 1, d).getDay() === 6 ? HS_JORNAL_SABADO : HS_JORNAL_SEMANA;
};
const jornalesDe = (registros) => {
  const horasPorDia = new Map();
  for (const j of registros) {
    const dia = soloFecha(j.fecha);
    if (dia) horasPorDia.set(dia, (horasPorDia.get(dia) || 0) + (Number(j.totalHoras) || 0));
  }
  let jornales = 0;
  for (const [dia, horas] of horasPorDia) if (horas + 1e-9 >= minimoDelDia(dia)) jornales += 1;
  return jornales;
};
const comparar = (a, b) => String(a).localeCompare(String(b), "es", { sensitivity: "base" });

/**
 * Resumen por personal de los jornalizados (02/11/2026): igual que el
 * Resumen de la planilla de carga de datos (ProduccionInformeMes con
 * soloPersonal). Una fila por persona con días trabajados, promedio y total de
 * horas, la fila TOTAL, el "Ver" con sus días y el Excel. Filtra por fechas y
 * personal; sin fechas toma todo lo cargado en el campo.
 */
function ResumenJornalizados({ establecimiento }) {
  const campo = nombreEstablecimiento(establecimiento);
  const [jornales, setJornales] = useState([]);
  const [cargando, setCargando] = useState(true);
  // Mes ("2026-10") y quincena: la 1° va del 26 del mes anterior al 10 y la
  // 2° del 11 al 25 (07/12/2026). Los dos llenan Desde y Hasta, que es lo que filtra:
  // así se puede correr una fecha a mano. Al entrar, el mes en curso y la
  // quincena de hoy (01/12/2026).
  const [inicial] = useState(periodoDeHoy);
  const [mes, setMes] = useState(inicial.mes);
  const [quincena, setQuincena] = useState(inicial.quincena);
  const [desde, setDesde] = useState(inicial.fechas[0]);
  const [hasta, setHasta] = useState(inicial.fechas[1]);
  const [filtroPersona, setFiltroPersona] = useState("Todos");
  const [verPersona, setVerPersona] = useState(null);

  useEffect(() => {
    let vigente = true;
    fetch(`/api/jornalizados?establecimiento=${establecimiento}`)
      .then((res) => (res.ok ? res.json() : []))
      .catch(() => [])
      .then((lista) => {
        if (!vigente) return;
        setJornales(Array.isArray(lista) ? lista : []);
        setCargando(false);
      });
    return () => {
      vigente = false;
    };
  }, [establecimiento]);

  // Las opciones del filtro salen de todo lo cargado.
  const personas = useMemo(() => {
    const mapa = new Map();
    jornales.forEach((j) => j.persona?._id && mapa.set(j.persona._id, j.persona.apellidoNombre));
    return [...mapa.entries()].sort((a, b) => comparar(a[1], b[1]));
  }, [jornales]);

  // Los meses que tienen algo cargado, del más nuevo al más viejo. El mes en
  // curso está siempre, aunque todavía no tenga nada: es el de entrada.
  const meses = useMemo(() => {
    const claves = new Set(jornales.map((j) => soloFecha(j.fecha)).filter(Boolean).map(mesDelPeriodo));
    claves.add(inicial.mes);
    return [...claves].sort().reverse().map((k) => [k, nombreMes(k)]);
  }, [jornales, inicial.mes]);

  // Elegir mes o quincena pone las fechas. Una quincena sin mes toma el mes
  // más nuevo que tenga algo cargado.
  const elegirPeriodo = (nuevoMes, nuevaQuincena) => {
    let m = nuevoMes;
    if (m === "Todos" && nuevaQuincena !== "Todas") m = meses[0]?.[0] || "Todos";
    setMes(m);
    setQuincena(m === "Todos" ? "Todas" : nuevaQuincena);
    if (m === "Todos") {
      setDesde("");
      setHasta("");
      return;
    }
    const [d, h] = fechasDelPeriodo(m, nuevaQuincena);
    setDesde(d);
    setHasta(h);
  };
  // Una fecha cambiada a mano ya no es el mes ni la quincena elegidos.
  const cambiarFecha = (setter) => (valor) => {
    setter(valor);
    setMes("Todos");
    setQuincena("Todas");
  };

  const filtrados = jornales.filter((j) => {
    const dia = soloFecha(j.fecha);
    if (desde && dia < desde) return false;
    if (hasta && dia > hasta) return false;
    if (filtroPersona !== "Todos" && j.persona?._id !== filtroPersona) return false;
    return true;
  });

  // Una fila por persona. Los días son fechas distintas, como en el resumen
  // de la carga de datos.
  const porPersona = new Map();
  for (const j of filtrados) {
    const id = j.persona?._id || "sin-persona";
    if (!porPersona.has(id)) {
      porPersona.set(id, { id, nombre: j.persona?.apellidoNombre || "(sin persona)", registros: [] });
    }
    porPersona.get(id).registros.push(j);
  }
  // Solo personal y jornales (16/11/2026).
  const filas = [...porPersona.values()]
    .map((f) => ({ ...f, jornales: jornalesDe(f.registros) }))
    .sort((a, b) => comparar(a.nombre, b.nombre));
  const totalJornales = filas.reduce((s, f) => s + f.jornales, 0);
  const numero = (v) => nfHoras.format(v || 0);
  const hayFiltro = Boolean(desde || hasta || filtroPersona !== "Todos");
  const textoPeriodo =
    desde || hasta
      ? `${desde ? formatFecha(desde) : "el principio"} al ${hasta ? formatFecha(hasta) : "hoy"}`
      : "todo lo cargado";

  const exportarExcel = async () => {
    const wb = await nuevoWorkbook();
    const ws = wb.addWorksheet("Resumen por personal");
    const columnas = ["Personal", "Jornales"];

    ws.mergeCells(1, 1, 1, columnas.length);
    const celdaTitulo = ws.getCell("A1");
    celdaTitulo.value = `RESUMEN POR PERSONAL - JORNALIZADOS - ${campo.toUpperCase()}`;
    celdaTitulo.font = { bold: true, size: 14, color: { argb: "FF000000" } };
    celdaTitulo.alignment = { horizontal: "center", vertical: "middle" };
    ws.getRow(1).height = 28;

    ws.mergeCells(2, 1, 2, columnas.length);
    const celdaPeriodo = ws.getCell("A2");
    celdaPeriodo.value = `Período: ${textoPeriodo}`;
    celdaPeriodo.font = { bold: true, size: 11 };
    ws.getRow(2).height = 18;
    ws.addRow([]);

    const filaEnc = ws.addRow(columnas);
    filaEnc.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1B4332" } };
      cell.border = {
        top: { style: "thin", color: { argb: "FFA0A0A0" } },
        left: { style: "thin", color: { argb: "FFA0A0A0" } },
        bottom: { style: "medium", color: { argb: "FF808080" } },
        right: { style: "thin", color: { argb: "FFA0A0A0" } },
      };
    });
    ws.getRow(4).height = 20;

    const borde = { style: "thin", color: { argb: "FFE2E8F0" } };
    filas.forEach((f) => {
      const fila = ws.addRow([f.nombre, f.jornales]);
      fila.eachCell({ includeEmpty: true }, (cell, col) => {
        cell.border = { top: borde, left: borde, bottom: borde, right: borde };
        cell.alignment = { horizontal: col === 1 ? "left" : "center", vertical: "middle" };
      });
    });

    const filaTotal = ws.addRow(["TOTAL", totalJornales]);
    filaTotal.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.font = { bold: true, color: { argb: "FF1B4332" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F5EE" } };
      cell.border = { top: { style: "medium", color: { argb: "FF1B4332" } }, left: borde, bottom: borde, right: borde };
      cell.alignment = { horizontal: col === 1 ? "left" : "center", vertical: "middle" };
    });

    ws.columns = [{ width: 30 }, { width: 14 }];

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Resumen_jornalizados_${campo.replace(/\s+/g, "_")}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const thIzq = { ...th, textAlign: "left" };
  const tdIzq = { ...td, textAlign: "left" };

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
        {/* Encabezado. El volver está en el navbar, arriba. */}
        <div className="d-flex align-items-center gap-2 mb-2 flex-wrap">
          <i className="bi bi-person-badge-fill" style={{ color: ROJO, fontSize: "1.05rem" }}></i>
          <span className="fw-bold" style={{ color: "#1b4332", fontSize: "1.05rem" }}>
            Resumen por personal - Jornalizados · {campo}
          </span>
          <span
            className="px-2 py-1 rounded-3"
            style={{ fontSize: "0.76rem", backgroundColor: "#e8f5ee", color: "#1b4332", fontWeight: 600 }}
          >
            {textoPeriodo}
          </span>
          <Button
            size="sm"
            onClick={exportarExcel}
            disabled={filas.length === 0}
            className="rounded-3 px-3 d-flex align-items-center gap-2 ms-auto"
            style={{ backgroundColor: "#15803d", borderColor: "#15803d", fontSize: "0.78rem", height: "30px", fontWeight: 600 }}
            title="Exportar el resumen a Excel"
          >
            <i className="bi bi-file-earmark-excel-fill"></i>
            <span>Excel</span>
          </Button>
        </div>

        {/* Filtros */}
        <Card className="mb-2 p-2 shadow-sm border-0 rounded-3 flex-shrink-0">
          <div className="d-flex align-items-center gap-3 flex-wrap">
            <FiltroSelect
              etiqueta="Mes"
              ancho="160px"
              valor={mes}
              vacio="Todos"
              onChange={(v) => elegirPeriodo(v, quincena)}
              opciones={meses}
            />
            <FiltroSelect
              etiqueta="Quincena"
              ancho="215px"
              valor={quincena}
              vacio="Todas"
              onChange={(v) => elegirPeriodo(mes, v)}
              opciones={[
                ["1", "1° (26 al 10)"],
                ["2", "2° (11 al 25)"],
              ]}
            />
            <FiltroFecha etiqueta="Desde" valor={desde} onChange={cambiarFecha(setDesde)} />
            <FiltroFecha etiqueta="Hasta" valor={hasta} onChange={cambiarFecha(setHasta)} />
            {/* Personal un poco más separado: es otro tipo de filtro. */}
            <div className="ms-4" />
            <FiltroSelect
              etiqueta="Personal"
              ancho="190px"
              valor={filtroPersona}
              vacio="Todos"
              onChange={setFiltroPersona}
              opciones={personas}
            />
          </div>
        </Card>

        {/* Tabla */}
        <div className="flex-grow-1" style={{ overflow: "auto", minHeight: 0 }}>
          {/* Angosta: solo personal y jornales (16/11/2026). */}
          <div
            className="bg-white rounded-3 shadow-sm"
            style={{ border: "1px solid #e2e8f0", overflow: "clip", maxWidth: "460px" }}
          >
            <Table className="mb-0 tabla-informe" style={{ width: "100%" }}>
              <thead style={{ position: "sticky", top: 0, zIndex: 2 }}>
                <tr>
                  <th style={{ ...thIzq, minWidth: "110px" }}>Personal</th>
                  <th
                    style={{ ...th, width: "90px" }}
                    title="Un jornal por día con 6 hs o más de lunes a viernes, o 4 hs o más el sábado"
                  >
                    Jornales
                  </th>
                  <th style={{ ...th, width: "52px" }}></th>
                </tr>
              </thead>
              <tbody>
                {cargando || filas.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="text-center text-muted py-4" style={td}>
                      {cargando
                        ? "Cargando…"
                        : hayFiltro
                          ? "Ningún jornalizado coincide con los filtros"
                          : "No hay jornalizados cargados"}
                    </td>
                  </tr>
                ) : (
                  <>
                    {filas.map((f) => (
                      <tr key={f.id}>
                        <td style={{ ...tdIzq, fontWeight: 500 }}>{f.nombre}</td>
                        <td style={{ ...td, fontWeight: 600 }}>{f.jornales}</td>
                        <td style={td}>
                          <button
                            onClick={() => setVerPersona(f)}
                            className="btn btn-sm btn-outline-success rounded-3"
                            style={{ fontSize: "0.64rem", padding: "0 8px", height: "20px", fontWeight: 600 }}
                            title={`Ver los jornalizados de ${f.nombre}`}
                          >
                            Ver
                          </button>
                        </td>
                      </tr>
                    ))}
                    <tr className="fila-total">
                      <td style={{ ...tdIzq, fontWeight: 700, color: "#1b4332" }}>TOTAL</td>
                      <td style={{ ...td, fontWeight: 700 }}>{totalJornales}</td>
                      <td style={td}></td>
                    </tr>
                  </>
                )}
              </tbody>
            </Table>
          </div>
        </div>
      </Container>

      {/* Detalle de una persona: los días que arman su fila */}
      <Modal show={Boolean(verPersona)} onHide={() => setVerPersona(null)} size="xl" scrollable centered>
        <Modal.Header closeButton style={{ backgroundColor: "#1b4332", color: "#fff" }}>
          <Modal.Title style={{ fontSize: "1rem", fontWeight: 700 }}>
            {verPersona?.nombre} — Jornalizados · {campo}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body style={{ backgroundColor: "#f8f9fa" }}>
          <div className="d-flex flex-wrap gap-2 mb-3">
            {[["Jornales", verPersona?.jornales ?? 0]].map(([etiqueta, valor]) => (
              <div
                key={etiqueta}
                className="px-3 py-2 rounded-3 bg-white"
                style={{ border: "1px solid #e2e8f0", minWidth: "130px" }}
              >
                <div style={{ fontSize: "0.7rem", color: "#64748b" }}>{etiqueta}</div>
                <div className="fw-bold" style={{ fontSize: "1.05rem", color: "#1b4332" }}>
                  {valor}
                </div>
              </div>
            ))}
          </div>
          <div className="bg-white rounded-3" style={{ border: "1px solid #e2e8f0", overflow: "clip" }}>
            <Table className="mb-0 tabla-informe">
              <thead style={{ position: "sticky", top: 0, zIndex: 2 }}>
                <tr>
                  {/* Las de números al mínimo y la tarea con todo el resto:
                      es lo que hay que poder leer. */}
                  {(conColchonEn(establecimiento)
                    ? ["Fecha", "Entrada", "Salida", "Total hs", "Ent. colchón", "Sal. colchón", "Total colchón"]
                    : ["Fecha", "Entrada 1", "Salida 1", "Entrada 2", "Salida 2", "Total hs"]
                  ).map((c) => (
                    <th key={c} style={{ ...th, width: "1%", padding: "3px 6px" }}>
                      {c}
                    </th>
                  ))}
                  <th style={{ ...thIzq, width: "100%" }}>Tarea realizada</th>
                </tr>
              </thead>
              <tbody>
                {(verPersona?.registros || []).map((j) => (
                  <tr key={j._id} className={j.provisorio ? "fila-provisoria" : undefined}>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>
                      {formatFecha(j.fecha)}
                      {j.provisorio && (
                        <i className="bi bi-hourglass-split ms-1" style={{ color: "#b45309" }} title="Provisorio"></i>
                      )}
                    </td>
                    <td style={td}>{j.horaIngreso || <Raya />}</td>
                    <td style={td}>{j.horaEgreso || <Raya />}</td>
                    {conColchonEn(establecimiento) ? (
                      <>
                        <td style={{ ...td, fontWeight: 600 }}>{numero(j.totalHoras)}</td>
                        <td style={td}>{j.horaIngreso2 || <Raya />}</td>
                        <td style={td}>{j.horaEgreso2 || <Raya />}</td>
                        <td style={td}>
                          {j.horasColchon ? (
                            <span className="px-2 rounded-2" style={ESTILO_COLCHON}>
                              {numero(j.horasColchon)}
                            </span>
                          ) : (
                            <Raya />
                          )}
                        </td>
                      </>
                    ) : (
                      <>
                        <td style={td}>{j.horaIngreso2 || <Raya />}</td>
                        <td style={td}>{j.horaEgreso2 || <Raya />}</td>
                        <td style={{ ...td, fontWeight: 600 }}>{numero(j.totalHoras)}</td>
                      </>
                    )}
                    <td style={{ ...tdIzq, whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: "0.78rem", padding: "3px 8px" }}>
                      {j.tarea || <Raya />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" size="sm" onClick={() => setVerPersona(null)}>
            Cerrar
          </Button>
        </Modal.Footer>
      </Modal>
    </div>
  );
}

function PlanillaJornalizados({ establecimiento }) {
  const { puede } = usePermisos();
  const navigate = useNavigate();
  // El jornalizado a editar, cuando se viene del modal Colch. Hs. de la carga
  // de datos (30/11/2026).
  const aEditar = useLocation().state?.editar;
  const yaAbierto = useRef(false);
  const editable = puede("produccion.certificacion", "editar");
  const campo = nombreEstablecimiento(establecimiento);
  const conColchon = conColchonEn(establecimiento);

  const [filas, setFilas] = useState([]);
  const [personal, setPersonal] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [form, setForm] = useState(FORM_VACIO);
  const [editando, setEditando] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const refPersona = useRef(null);

  // Filtros. Al entrar, Desde y Hasta son la quincena de hoy (01/12/2026);
  // viniendo del modal Colch. Hs. arranca sin fechas, así el jornalizado a
  // editar se ve aunque sea de otra quincena.
  const [fechasIniciales] = useState(() => (aEditar ? ["", ""] : periodoDeHoy().fechas));
  const [desde, setDesde] = useState(fechasIniciales[0]);
  const [hasta, setHasta] = useState(fechasIniciales[1]);
  const [filtroPersona, setFiltroPersona] = useState("Todos");
  const [soloProvisorios, setSoloProvisorios] = useState(false);

  // Arriba del efecto que la usa para abrir el que viene del modal Colch. Hs.
  const editar = (f) => {
    setEditando(f._id);
    setForm({
      fecha: soloFecha(f.fecha),
      persona: f.persona?._id || "",
      horaIngreso: f.horaIngreso || "",
      horaEgreso: f.horaEgreso || "",
      horaIngreso2: f.horaIngreso2 || "",
      horaEgreso2: f.horaEgreso2 || "",
      tarea: f.tarea || "",
      // Sigue en provisorio hasta que se apague el botón.
      provisorio: Boolean(f.provisorio),
    });
    refPersona.current?.focus();
  };

  useEffect(() => {
    let vigente = true;
    const pedir = async (url) => {
      try {
        const res = await fetch(url);
        const data = res.ok ? await res.json() : [];
        return Array.isArray(data) ? data : [];
      } catch {
        return [];
      }
    };
    Promise.all([pedir(`/api/jornalizados?establecimiento=${establecimiento}`), pedir("/api/personal")]).then(
      ([lista, personas]) => {
        if (!vigente) return;
        setFilas(lista);
        // "Uso interno" no es una persona: no trabaja jornales.
        setPersonal(personas.filter((p) => !p.usoInterno));
        setCargando(false);
        // Viniendo del modal Colch. Hs., el jornalizado se abre en edición
        // apenas está la lista. Una sola vez: después se trabaja normal.
        if (aEditar && !yaAbierto.current && editable) {
          yaAbierto.current = true;
          const fila = lista.find((f) => f._id === aEditar);
          if (fila) editar(fila);
        }
      }
    );
    return () => {
      vigente = false;
    };
    // aEditar y editable: si los permisos llegan después de la lista, se vuelve
    // a pedir y ahí se abre el jornalizado a editar.
  }, [establecimiento, aEditar, editable]);

  const opcionesPersonal = useMemo(
    () =>
      [...personal]
        .sort((a, b) => a.apellidoNombre.localeCompare(b.apellidoNombre, "es", { sensitivity: "base" }))
        .map((p) => ({ valor: p._id, texto: p.apellidoNombre })),
    [personal]
  );

  // Las opciones del filtro salen de todo lo cargado, no de lo filtrado.
  const personasCargadas = useMemo(() => {
    const mapa = new Map();
    filas.forEach((f) => f.persona?._id && mapa.set(f.persona._id, f.persona.apellidoNombre));
    return [...mapa.entries()].sort((a, b) => a[1].localeCompare(b[1], "es", { sensitivity: "base" }));
  }, [filas]);

  const cantidadProvisorios = filas.filter((f) => f.provisorio).length;
  // Lo más nuevo arriba y, dentro del mismo día, por apellido (no por orden de carga).
  const filtradas = filas
    .filter((f) => {
      const dia = soloFecha(f.fecha);
      if (desde && dia < desde) return false;
      if (hasta && dia > hasta) return false;
      if (filtroPersona !== "Todos" && f.persona?._id !== filtroPersona) return false;
      if (soloProvisorios && !f.provisorio) return false;
      return true;
    })
    .sort(
      (a, b) =>
        soloFecha(b.fecha).localeCompare(soloFecha(a.fecha)) ||
        (a.persona?.apellidoNombre || "").localeCompare(b.persona?.apellidoNombre || "", "es", { sensitivity: "base" })
    );
  const hayFiltro = Boolean(desde || hasta || soloProvisorios || filtroPersona !== "Todos");
  const totalHoras = Math.round(filtradas.reduce((s, f) => s + (f.totalHoras || 0), 0) * 100) / 100;
  const totalColchon = Math.round(filtradas.reduce((s, f) => s + (f.horasColchon || 0), 0) * 100) / 100;
  // Columna Jornales (07/12/2026): ver idsConJornal.
  const conJornal = idsConJornal(filas, filtradas);
  const jornalDe = (f) => (conJornal.has(f._id) ? 1 : 0);
  const totalJornales = conJornal.size;


  const cambiar = (campoForm, valor) => setForm((f) => ({ ...f, [campoForm]: valor }));
  const seSolapan = !form.provisorio && tramosSeSolapan(form);
  // En Berdina el segundo tramo es el colchón: va aparte y no suma al total.
  const colchonForm = conColchon ? calcularHoras(form.horaIngreso2, form.horaEgreso2) : 0;
  const totalForm =
    calcularHoras(form.horaIngreso, form.horaEgreso) + (conColchon ? 0 : calcularHoras(form.horaIngreso2, form.horaEgreso2));
  const avisoSolape = conColchon ? AVISO_SOLAPE_COLCHON : AVISO_SOLAPE;

  /**
   * El otro día que esa persona dejó en provisorio, entre lo que está en
   * pantalla (que es todo lo del campo). Igual que en la planilla de partes.
   */
  const diaProvisorioPendiente = (persona, fecha) => {
    const dia = soloFecha(fecha);
    if (!persona || !dia) return null;
    const otro = filas.find(
      (f) => f.provisorio && f._id !== editando && (f.persona?._id || f.persona) === persona && soloFecha(f.fecha) !== dia
    );
    return otro ? soloFecha(otro.fecha) : null;
  };
  const textoPendiente = (dia) =>
    `Esta persona tiene un jornalizado provisorio del ${formatFecha(dia)}. ` +
    "Hay que completarlo con los datos reales antes de cargarle otro día.";

  const alternarProvisorio = () => {
    if (!form.provisorio) {
      const pendiente = diaProvisorioPendiente(form.persona, form.fecha);
      if (pendiente) {
        avisarProvisorioPendiente(textoPendiente(pendiente));
        return;
      }
    }
    cambiar("provisorio", !form.provisorio);
  };

  const limpiarForm = () => {
    // La fecha queda: se cargan varias personas del mismo día. Provisorio se
    // apaga solo, como en la planilla.
    setForm((f) => ({ ...FORM_VACIO, fecha: editando ? "" : f.fecha }));
    setEditando(null);
    refPersona.current?.focus();
  };

  const ubicar = (fila) =>
    setFilas((actuales) =>
      [...actuales.filter((x) => x._id !== fila._id), fila].sort(
        (a, b) =>
          soloFecha(a.fecha).localeCompare(soloFecha(b.fecha)) ||
          String(a.createdAt || "").localeCompare(String(b.createdAt || ""))
      )
    );

  const guardar = async () => {
    if (guardando || !editable) return;
    // Los mismos obligatorios que valida el back. Un provisorio solo pide
    // fecha y personal.
    const falta = [!form.fecha && "la fecha", !form.persona && "el personal"];
    if (!form.provisorio) {
      falta.push(!tieneTramoCompleto(form) && "un horario completo (entrada y salida)");
      falta.push(!form.tarea.trim() && "la tarea realizada");
    } else if (conColchon && form.horaIngreso2) {
      // Con colchón de horas la tarea realizada va siempre (08/11/2026).
      falta.push(!form.tarea.trim() && "la tarea realizada (con colchón de horas es obligatoria)");
    }
    const faltan = falta.filter(Boolean);
    if (faltan.length) {
      avisar({ icon: "warning", title: "Faltan datos", text: `Complete ${faltan.join(", ")}.`, confirmButtonColor: "#1e293b" });
      return;
    }
    if (seSolapan) {
      avisar({ icon: "warning", title: "Los tramos se pisan", text: avisoSolape, confirmButtonColor: "#1e293b" });
      return;
    }

    // Con un día en provisorio no se le carga otro. Corregir uno completo de
    // otro día sin cambiarle la fecha ni la persona sí se deja.
    const anterior = editando ? filas.find((f) => f._id === editando) : null;
    const cargaOtroDia =
      form.provisorio ||
      !anterior ||
      soloFecha(anterior.fecha) !== form.fecha ||
      (anterior.persona?._id || anterior.persona) !== form.persona;
    const pendiente = cargaOtroDia ? diaProvisorioPendiente(form.persona, form.fecha) : null;
    if (pendiente) {
      avisarProvisorioPendiente(textoPendiente(pendiente));
      return;
    }

    setGuardando(true);
    try {
      const res = await fetch(editando ? `/api/jornalizados/${editando}` : "/api/jornalizados", {
        method: editando ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, establecimiento }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.motivo === "PROVISORIO_PENDIENTE") avisarProvisorioPendiente(data.error);
        else avisar({ icon: "error", title: "No se pudo guardar", text: data.error || "Error al guardar" });
        return;
      }
      ubicar(data);
      limpiarForm();
      avisar({
        icon: "success",
        title: data.provisorio ? "Provisorio guardado" : "Guardado",
        timer: 1400,
        showConfirmButton: false,
        width: "300px",
      });
    } catch {
      avisar({ icon: "error", title: "Sin conexión", text: "No se pudo guardar" });
    } finally {
      setGuardando(false);
    }
  };

  // Enter guarda, salvo en la tarea realizada, donde baja de renglón.
  const alPresionarEnter = (e) => {
    if (e.key === "Enter" && e.target.tagName !== "TEXTAREA") {
      e.preventDefault();
      guardar();
    }
  };

  const eliminar = async (f) => {
    const { isConfirmed } = await Swal.fire({
      icon: "warning",
      title: "¿Eliminar el jornalizado?",
      text: `${f.persona?.apellidoNombre || ""} — ${formatFecha(f.fecha)}`,
      width: "320px",
      showCancelButton: true,
      confirmButtonText: "Sí, eliminar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
    });
    if (!isConfirmed) return;
    try {
      const res = await fetch(`/api/jornalizados/${f._id}`, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        avisar({ icon: "error", title: "No se pudo eliminar", text: err.error || "Error al eliminar" });
        return;
      }
      setFilas((actuales) => actuales.filter((x) => x._id !== f._id));
      if (editando === f._id) limpiarForm();
    } catch {
      avisar({ icon: "error", title: "Sin conexión", text: "No se pudo eliminar" });
    }
  };

  // ── Excel: lo que se está viendo, con los filtros puestos ──
  const exportarExcel = async () => {
    const wb = await nuevoWorkbook();
    const ws = wb.addWorksheet("Jornalizados");
    const columnas = conColchon
      ? ["Fecha", "Personal", "Entrada", "Salida", "Total hs", "Jornales", "Ent. colchón", "Sal. colchón", "Total colchón", "Tarea realizada"]
      : ["Fecha", "Personal", "Entrada 1", "Salida 1", "Entrada 2", "Salida 2", "Total hs", "Jornales", "Tarea realizada"];
    const colTarea = columnas.length;

    ws.mergeCells(1, 1, 1, columnas.length);
    const celdaTitulo = ws.getCell("A1");
    celdaTitulo.value = `JORNALIZADOS - ${campo.toUpperCase()}`;
    celdaTitulo.font = { bold: true, size: 14, color: { argb: "FF000000" } };
    celdaTitulo.alignment = { horizontal: "center", vertical: "middle" };
    ws.getRow(1).height = 28;

    ws.mergeCells(2, 1, 2, 6);
    const celdaPeriodo = ws.getCell("A2");
    celdaPeriodo.value =
      desde || hasta
        ? `Período: ${desde ? formatFecha(desde) : "el principio"} al ${hasta ? formatFecha(hasta) : "hoy"}`
        : "Período: todo lo cargado";
    celdaPeriodo.font = { bold: true, size: 11 };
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

    const borde = { style: "thin", color: { argb: "FFE2E8F0" } };
    filtradas.forEach((f) => {
      const fila = ws.addRow([
        formatFecha(f.fecha) + (f.provisorio ? " (provisorio)" : ""),
        f.persona?.apellidoNombre || "-",
        f.horaIngreso || "-",
        f.horaEgreso || "-",
        ...(conColchon
          ? [f.totalHoras || 0, jornalDe(f), f.horaIngreso2 || "-", f.horaEgreso2 || "-", f.horasColchon || 0]
          : [f.horaIngreso2 || "-", f.horaEgreso2 || "-", f.totalHoras || 0, jornalDe(f)]),
        f.tarea || "-",
      ]);
      fila.eachCell({ includeEmpty: true }, (cell, col) => {
        cell.border = { top: borde, left: borde, bottom: borde, right: borde };
        cell.alignment =
          col === 2 || col === colTarea
            ? { horizontal: "left", vertical: "top", wrapText: true }
            : { horizontal: "center", vertical: "top" };
        if (f.provisorio) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } };
      });
    });

    const filaTotal = ws.addRow(
      conColchon
        ? ["TOTAL", "", "", "", totalHoras, totalJornales, "", "", totalColchon, ""]
        : ["TOTAL", "", "", "", "", "", totalHoras, totalJornales, ""]
    );
    filaTotal.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.font = { bold: true, color: { argb: "FF1B4332" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F5EE" } };
      cell.border = { top: { style: "medium", color: { argb: "FF1B4332" } }, left: borde, bottom: borde, right: borde };
      cell.alignment = { horizontal: col === 1 ? "left" : "center", vertical: "middle" };
    });

    ws.columns = [
      { width: 14 },
      { width: 26 },
      { width: 10 },
      { width: 10 },
      { width: 10 },
      { width: 10 },
      { width: 10 },
      { width: 10 },
      ...(conColchon ? [{ width: 12 }] : []),
      { width: 70 },
    ];

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Jornalizados_${campo.replace(/\s+/g, "_")}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const estiloCelda = { fontSize: "0.78rem", height: "30px", padding: "2px 6px" };
  const estiloCeldaPisada = { ...estiloCelda, borderColor: "#dc2626", color: "#dc2626" };
  const obligatorio = !form.provisorio && <span className="text-danger">*</span>;
  const rotulo = (texto, rojo = false) => (
    <label className={rojo ? "text-danger d-block fw-semibold" : "text-muted d-block"} style={{ fontSize: "0.7rem" }}>
      {texto}
    </label>
  );
  const hora = (campoForm, texto, pisada = false) => (
    <div style={{ width: "78px" }}>
      {/* Sin texto no lleva rótulo: la fila del colchón usa los de arriba. */}
      {texto && rotulo(texto, pisada && campoForm === "horaIngreso2")}
      <Form.Control
        type="time"
        value={form[campoForm]}
        onChange={(e) => cambiar(campoForm, e.target.value)}
        style={pisada ? estiloCeldaPisada : estiloCelda}
        title={pisada ? avisoSolape : "Al menos un tramo con entrada y salida"}
      />
    </div>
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
        {/* Encabezado. El volver está en el navbar, arriba. */}
        <div className="d-flex align-items-center gap-2 mb-2 flex-wrap">
          <i className="bi bi-person-badge-fill" style={{ color: ROJO, fontSize: "1.05rem" }}></i>
          <span className="fw-bold" style={{ color: "#1b4332", fontSize: "1.05rem" }}>
            Jornalizados · {campo}
          </span>
          <Button
            size="sm"
            onClick={exportarExcel}
            disabled={filtradas.length === 0}
            className="rounded-3 px-3 d-flex align-items-center gap-2 ms-auto"
            style={{ backgroundColor: "#15803d", borderColor: "#15803d", fontSize: "0.78rem", height: "30px", fontWeight: 600 }}
            title="Exportar a Excel lo que se está viendo"
          >
            <i className="bi bi-file-earmark-excel-fill"></i>
            <span>Excel</span>
          </Button>
        </div>

        {/* Fila de carga: lo mismo que la planilla de partes hasta el total, y
            después la tarea realizada con lugar para escribir. */}
        {editable && (
          <Card className="shadow-sm border-0 rounded-3 px-2 py-2 bg-white flex-shrink-0 mb-2">
            <div className="d-flex align-items-start gap-2 flex-wrap" onKeyDown={alPresionarEnter}>
              <div style={{ width: "120px" }}>
                {rotulo(<>Fecha <span className="text-danger">*</span></>)}
                <Form.Control
                  type="date"
                  max={hoyStr()}
                  value={form.fecha}
                  onChange={(e) => cambiar("fecha", e.target.value)}
                  style={estiloCelda}
                />
              </div>

              <div style={{ width: "190px" }}>
                {rotulo(<>Personal <span className="text-danger">*</span></>)}
                <SelectBuscador
                  inputRef={refPersona}
                  opciones={opcionesPersonal}
                  valor={form.persona}
                  onChange={(v) => cambiar("persona", v)}
                  placeholder="—"
                  style={estiloCelda}
                />
              </div>

              {conColchon ? (
                // Berdina (30/11/2026): arriba el horario y su total; abajo,
                // pegado, el colchón de horas con su rótulo a la izquierda.
                // Los boxes del colchón no llevan rótulo: quedan justo debajo
                // de Entrada, Salida y Total, y así todo ocupa menos alto.
                <div className="d-flex flex-column" style={{ gap: "3px" }}>
                  <div className="d-flex align-items-end gap-2">
                    {hora("horaIngreso", "Entrada")}
                    {hora("horaEgreso", "Salida")}
                    <div style={{ width: "56px" }}>
                {rotulo("Total")}
                <div
                  className="d-flex align-items-center justify-content-center rounded-2 fw-bold"
                  style={{ ...estiloCelda, backgroundColor: "#e8f5ee", color: "#1b4332", border: "1px solid #a7d8bf" }}
                  title="Se calcula solo"
                >
                  {totalForm ? nfHoras.format(totalForm) : "—"}
                </div>
              </div>
                  </div>
                  {/* El rótulo cuelga a la izquierda, debajo de Personal: así
                      Entrada y Salida siguen pegadas a Personal y los boxes
                      del colchón quedan justo debajo. */}
                  <div
                    className="d-flex align-items-center gap-2"
                    style={{ marginLeft: `calc(-${ANCHO_ROTULO_COLCHON} - 0.5rem)` }}
                  >
                    <span
                      className="fw-semibold text-end"
                      style={{ width: ANCHO_ROTULO_COLCHON, fontSize: "0.7rem", lineHeight: 1.1, color: "#dc2626" }}
                    >
                      Colchón de horas
                    </span>
                    {hora("horaIngreso2", null, seSolapan)}
                    {hora("horaEgreso2", null, seSolapan)}
                    <div
                      className="d-flex align-items-center justify-content-center rounded-2 fw-bold"
                      style={{
                        ...estiloCelda,
                        width: "56px",
                        backgroundColor: "#fef08a",
                        color: "#dc2626",
                        border: "1px solid #facc15",
                      }}
                      title="Total colchón: suma al contador Colch. Hs. de la carga de datos"
                    >
                      {colchonForm ? nfHoras.format(colchonForm) : "—"}
                    </div>
                    <span className="fw-semibold text-nowrap" style={{ fontSize: "0.7rem", color: "#dc2626" }}>
                      Total colchón
                    </span>
                  </div>
                </div>
              ) : (
                <>
                  {hora("horaIngreso", "Entrada 1")}
                  {hora("horaEgreso", "Salida 1")}
                  {hora("horaIngreso2", "Entrada 2", seSolapan)}
                  {hora("horaEgreso2", "Salida 2", seSolapan)}
                  <div style={{ width: "56px" }}>
                {rotulo("Total")}
                <div
                  className="d-flex align-items-center justify-content-center rounded-2 fw-bold"
                  style={{ ...estiloCelda, backgroundColor: "#e8f5ee", color: "#1b4332", border: "1px solid #a7d8bf" }}
                  title="Se calcula solo"
                >
                  {totalForm ? nfHoras.format(totalForm) : "—"}
                </div>
              </div>
                </>
              )}

              <div style={{ alignSelf: "stretch", borderLeft: "7px solid #cbd5e1", margin: "0 2px" }} />

              <div style={{ flex: "1 1 320px", minWidth: "260px" }}>
                {rotulo(<>Tarea realizada {obligatorio}</>)}
                <Form.Control
                  as="textarea"
                  rows={3}
                  value={form.tarea}
                  onChange={(e) => cambiar("tarea", e.target.value)}
                  style={{ fontSize: "0.78rem", padding: "4px 6px", resize: "vertical" }}
                />
              </div>

              <div className="d-flex flex-column gap-1" style={{ paddingTop: "17px" }}>
                {/* Valores provisorios, como en la planilla de partes: se
                    guarda con fecha y personal, sin validar el resto. */}
                <button
                  type="button"
                  onClick={alternarProvisorio}
                  onKeyDown={(e) => e.stopPropagation()}
                  className="btn btn-sm d-flex align-items-center gap-1 rounded-3"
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
                      : "Guardar con valores provisorios, sin validar, para completar después"
                  }
                  aria-pressed={form.provisorio}
                >
                  <i className={`bi ${form.provisorio ? "bi-hourglass-split" : "bi-hourglass"}`}></i>
                  Provisorio
                </button>
                <Button
                  size="sm"
                  onClick={guardar}
                  disabled={guardando}
                  className="rounded-3 px-3 d-flex align-items-center justify-content-center gap-1"
                  style={{ backgroundColor: editando ? "#0e7490" : "#15803d", borderColor: "transparent", fontSize: "0.78rem", height: "30px", fontWeight: 600 }}
                  title="Guardar (Enter)"
                >
                  <i className={`bi bi-${editando ? "check-lg" : "plus-lg"}`}></i>
                  <span>{editando ? "Guardar" : "Agregar"}</span>
                </Button>
                {editando && (
                  <Button
                    size="sm"
                    variant="outline-secondary"
                    onClick={limpiarForm}
                    className="rounded-3 px-3"
                    style={{ fontSize: "0.78rem", height: "30px" }}
                  >
                    Cancelar
                  </Button>
                )}
              </div>
            </div>
          </Card>
        )}

        {/* Filtros */}
        <Card className="mb-2 p-2 shadow-sm border-0 rounded-3 flex-shrink-0">
          <div className="d-flex align-items-center gap-3 flex-wrap">
            <FiltroFecha etiqueta="Desde" valor={desde} onChange={setDesde} />
            <FiltroFecha etiqueta="Hasta" valor={hasta} onChange={setHasta} />
            <FiltroSelect
              etiqueta="Personal"
              ancho="190px"
              valor={filtroPersona}
              vacio="Todos"
              onChange={setFiltroPersona}
              opciones={personasCargadas}
            />
            {/* Los provisorios que quedan por completar: solo aparece cuando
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
                title={soloProvisorios ? "Mostrar todos" : "Mostrar solo los provisorios, sin completar"}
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
            {/* Resumen por personal (02/11/2026), como el de la carga de datos. */}
            <Button
              size="sm"
              onClick={() => navigate(`/produccion/jornalizados/${establecimiento}/resumen`)}
              className="rounded-3 px-3 d-flex align-items-center gap-2 ms-auto"
              style={{ backgroundColor: ROJO, borderColor: ROJO, fontSize: "0.78rem", height: "30px", fontWeight: 600 }}
              title="Resumen de los jornalizados"
            >
              <i className="bi bi-clipboard-data-fill"></i>
              <span>Resumen</span>
            </Button>
          </div>
        </Card>

        {/* Tabla */}
        <div
          className="flex-grow-1 shadow-sm rounded-3 bg-white"
          style={{ minHeight: 0, overflowY: "auto", overflowX: "auto", border: "1px solid #cbd5e1" }}
        >
          <Table size="sm" className="tabla-informe mb-0" style={{ width: "100%" }}>
            <thead style={{ position: "sticky", top: 0, zIndex: 10, backgroundColor: "#1b4332", color: "#fff" }}>
              <tr>
                <th style={th}>Fecha</th>
                <th style={th}>Personal</th>
                {conColchon ? (
                  <>
                    <th style={th}>Entrada</th>
                    <th style={th}>Salida</th>
                    <th style={th}>Total hs</th>
                    <th style={th} title="Un jornal por día con 6 hs o más">Jornales</th>
                    <th style={th}>Ent. colchón</th>
                    <th style={th}>Sal. colchón</th>
                    <th style={th}>Total colchón</th>
                  </>
                ) : (
                  <>
                    <th style={th}>Entrada 1</th>
                    <th style={th}>Salida 1</th>
                    <th style={th}>Entrada 2</th>
                    <th style={th}>Salida 2</th>
                    <th style={th}>Total hs</th>
                    <th style={th} title="Un jornal por día con 6 hs o más">Jornales</th>
                  </>
                )}
                <th style={th}>Tarea</th>
                {editable && <th style={th}></th>}
              </tr>
            </thead>
            <tbody>
              {filtradas.length === 0 ? (
                <tr>
                  <td colSpan={(editable ? 10 : 9) + (conColchon ? 1 : 0)} className="text-center text-muted py-4" style={td}>
                    {cargando
                      ? "Cargando…"
                      : hayFiltro
                        ? "Ningún jornalizado coincide con los filtros"
                        : "No hay jornalizados cargados"}
                  </td>
                </tr>
              ) : (
                <>
                  {filtradas.map((f) => (
                    <tr
                      key={f._id}
                      className={
                        [f.provisorio && "fila-provisoria", editando === f._id && "fila-editando"].filter(Boolean).join(" ") ||
                        undefined
                      }
                    >
                      <td style={{ ...td, fontWeight: 600, whiteSpace: "nowrap" }}>
                        {formatFecha(f.fecha)}
                        {f.provisorio && (
                          <i
                            className="bi bi-hourglass-split ms-1"
                            style={{ color: "#b45309" }}
                            title="Provisorio: faltan los datos reales. Edítelo, complételo y apague Provisorio."
                          ></i>
                        )}
                      </td>
                      <td style={{ ...td, textAlign: "left", whiteSpace: "nowrap" }}>{f.persona?.apellidoNombre || <Raya />}</td>
                      <td style={{ ...td, color: "#64748b" }}>{f.horaIngreso || <Raya />}</td>
                      <td style={{ ...td, color: "#64748b" }}>{f.horaEgreso || <Raya />}</td>
                      {!conColchon && (
                        <>
                          <td style={{ ...td, color: "#64748b" }}>{f.horaIngreso2 || <Raya />}</td>
                          <td style={{ ...td, color: "#64748b" }}>{f.horaEgreso2 || <Raya />}</td>
                        </>
                      )}
                      <td style={{ ...td, fontWeight: 700, color: "#1b4332" }}>
                        {f.totalHoras ? nfHoras.format(f.totalHoras) : <Raya />}
                      </td>
                      <td style={{ ...td, fontWeight: 600 }}>{jornalDe(f) || <Raya />}</td>
                      {conColchon && (
                        <>
                          <td style={{ ...td, color: "#64748b" }}>{f.horaIngreso2 || <Raya />}</td>
                          <td style={{ ...td, color: "#64748b" }}>{f.horaEgreso2 || <Raya />}</td>
                          <td style={td} title="Colchón de horas: suma al contador Colch. Hs. de la carga de datos">
                            {f.horasColchon ? (
                              <span className="px-2 rounded-2" style={ESTILO_COLCHON}>
                                {nfHoras.format(f.horasColchon)}
                              </span>
                            ) : (
                              <Raya />
                            )}
                          </td>
                        </>
                      )}
                      {/* La tarea se lee entera con el ojo. */}
                      <td style={td}>
                        {f.tarea ? (
                          <button
                            type="button"
                            onClick={() => verTarea(f)}
                            className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center justify-content-center rounded-2 p-0"
                            style={{ width: "22px", height: "22px" }}
                            title="Ver la tarea realizada"
                          >
                            <i className="bi bi-eye" style={{ fontSize: "0.75rem" }}></i>
                          </button>
                        ) : (
                          <Raya />
                        )}
                      </td>
                      {editable && (
                        <td style={td}>
                          <div className="d-flex justify-content-center gap-1">
                            <button
                              onClick={() => editar(f)}
                              className="btn btn-sm btn-outline-primary d-flex align-items-center justify-content-center rounded-2 p-0"
                              style={{ width: "22px", height: "22px" }}
                              title="Editar"
                            >
                              <i className="bi bi-pencil" style={{ fontSize: "0.7rem" }}></i>
                            </button>
                            <button
                              onClick={() => eliminar(f)}
                              className="btn btn-sm btn-outline-danger d-flex align-items-center justify-content-center rounded-2 p-0"
                              style={{ width: "22px", height: "22px" }}
                              title="Eliminar"
                            >
                              <i className="bi bi-trash" style={{ fontSize: "0.7rem" }}></i>
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                  <tr className="fila-total">
                    <td style={{ ...td, textAlign: "left", fontWeight: 700, color: "#1b4332" }}>TOTAL</td>
                    <td style={td} colSpan={conColchon ? 3 : 5}></td>
                    <td style={{ ...td, fontWeight: 700 }}>{nfHoras.format(totalHoras)}</td>
                    <td style={{ ...td, fontWeight: 700 }}>{totalJornales}</td>
                    {conColchon && (
                      <>
                        <td style={td} colSpan={2}></td>
                        <td style={td}>
                          <span className="px-2 rounded-2" style={ESTILO_COLCHON}>
                            {nfHoras.format(totalColchon)}
                          </span>
                        </td>
                      </>
                    )}
                    <td style={td} colSpan={editable ? 2 : 1}></td>
                  </tr>
                </>
              )}
            </tbody>
          </Table>
        </div>
      </Container>
    </div>
  );
}
