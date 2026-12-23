import { useEffect, useMemo, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import Swal from "sweetalert2";
import { Container, Table, Button, Form, Modal, Row, Col, Card, InputGroup } from "react-bootstrap";
import { nuevoWorkbook } from "../../helpers/excel";
import SelectBuscador from "../shared/SelectBuscador";
import { usePermisos } from "../../context/permisos";
import { nombreEstablecimiento } from "../../utils/establecimientos";
import { masNuevaPrimero, esTodoElDia } from "../../utils/altoRendimiento";
import {
  CLIENTE_POR_DEFECTO,
  clienteDe,
  claveCliente,
  mismoCliente,
  useClientes,
  opcionesDeClientes,
} from "../../utils/clientes";

const API_VARIABLES = "/api/variables";
const API_TAREAS = "/api/tareas";

const soloFecha = (iso) => (iso || "").slice(0, 10);

const formatFecha = (iso) => {
  const [a, m, d] = soloFecha(iso).split("-");
  return d ? `${d}/${m}/${a}` : "—";
};

const hoyStr = () => {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
};

// Formato de moneda argentino: $ 12.500,00.
const formatPesos = (valor) =>
  valor === null || valor === undefined || valor === ""
    ? "—"
    : Number(valor).toLocaleString("es-AR", {
        style: "currency",
        currency: "ARS",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });

// Cantidad con separador de miles: 1.500 o 12,5.
const formatCantidad = (valor) =>
  valor === null || valor === undefined || valor === ""
    ? "—"
    : Number(valor).toLocaleString("es-AR", { maximumFractionDigits: 2 });

const ESTADOS = ["Todas", "Con precio", "Sin precio"];

// Lo que se descuenta del bruto para llegar al neto. El que se carga es el
// neto: el bruto es cuenta, acá y en el backend, que es el que lo guarda.
const RETENCION = 0.205;

const brutoDesdeNeto = (neto) => {
  const valor = Number(neto);
  if (neto === "" || neto === null || neto === undefined || !Number.isFinite(valor)) return null;
  return Math.round((valor / (1 - RETENCION)) * 100) / 100;
};

// El precio de alto rendimiento va con otro color de letra, para que no se
// confunda con el normal.
const COLOR_ALTO = "#b45309";

// Cómo se paga al llegar al objetivo (23/12/2026): se elige en cada precio.
const FORMAS_ALTO = [
  { valor: "objetivo", texto: "Por escalón", ayuda: "Del objetivo para arriba va al neto alto Rto.; lo anterior, al normal" },
  { valor: "todo", texto: "Todo o nada", ayuda: "Si llega al objetivo, todo lo del día va al neto alto Rto." },
];

const tieneAlto = (v) => Number(v?.cantAlto) > 0 && v?.netoAlto != null && v.netoAlto !== "";

// La forma de una carga: la elegida o, en las anteriores al 23/12/2026, la
// que le toca por la tarea. Vacía si no tiene alto rendimiento.
const formaDe = (v, nombreTarea) =>
  !tieneAlto(v) ? "" : esTodoElDia(nombreTarea, hoyStr(), v.formaAlto) ? "todo" : "objetivo";

// Para ordenar el historial y saber cuál rige: manda la vigencia, y si no está
// cargada se cae a la fecha de carga.
const cuandoRige = (v) => soloFecha(v.vigenciaDesde) || soloFecha(v.fecha) || "";

/**
 * Variables de la certificación: el precio con el que se paga cada tarea.
 *
 * La tabla muestra el precio vigente de cada tarea para el cliente elegido
 * arriba: cada cliente tiene su tabla (04/10/2026). Del 17/09 al 04/10 el
 * precio fue uno solo; los de esa época pasaron a Citrusvil.
 *
 * Cada carga de precio es una fila propia: la última vigencia es la que rige y
 * las anteriores quedan en el **historial** de esa tarea.
 *
 * No depende del mes ni del campo: por eso cuelga de
 * `/produccion/variables/remuneracion`, en la tarjeta Variables de la entrada
 * de Producción.
 *
 * Cada campo tiene sus precios (30/09/2026): Remuneración se abre en Berdina
 * y San Pablo. Del 18/09 al 30/09 fueron uno solo para todo Producción; al
 * separarlos, los dos arrancaron con la misma lista.
 */
function ProduccionVariables({ establecimiento = "caspinchango" }) {
  // Ver sin editar (tabla de Roles): los botones quedan a la vista pero
  // deshabilitados.
  const { puede } = usePermisos();
  const sinEditar = !puede("produccion.variables", "editar");
  // San Pablo no tiene precio de alto rendimiento (30/09/2026): sus columnas
  // y sus campos no se muestran.
  const conAlto = establecimiento !== "san-pablo";
  const siAlto = (...cosas) => (conAlto ? cosas : []);
  const [tareas, setTareas] = useState([]);
  const [precios, setPrecios] = useState([]);
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("Todas");
  // De qué cliente es la tabla que se mira. Arranca en Citrusvil, el que
  // viene puesto en cada parte.
  const [clienteSel, setClienteSel] = useState(CLIENTE_POR_DEFECTO);

  // Modal de carga / edición. `editando` es el id de la carga que se corrige;
  // en el alta va en null.
  const [showModal, setShowModal] = useState(false);
  const [editando, setEditando] = useState(null);
  const [tareaFija, setTareaFija] = useState(null);

  // Modal de historial: la fila que se está mirando.
  const [historialDe, setHistorialDe] = useState(null);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    control,
    formState: { errors, dirtyFields },
  } = useForm();

  // El bruto del modal se recalcula mientras se tipea el neto.
  const netoTipeado = watch("neto");
  const netoAltoTipeado = watch("netoAlto");

  const cargar = async () => {
    try {
      const [resTareas, resPrecios] = await Promise.all([
        // Las tareas son de La Martina y se comparten entre los dos campos.
        fetch(API_TAREAS),
        fetch(`${API_VARIABLES}?establecimiento=${establecimiento}`),
      ]);
      const datosTareas = resTareas.ok ? await resTareas.json() : [];
      const datosPrecios = resPrecios.ok ? await resPrecios.json() : [];
      setTareas(Array.isArray(datosTareas) ? datosTareas : []);
      setPrecios(Array.isArray(datosPrecios) ? datosPrecios : []);
    } catch {
      setTareas([]);
      setPrecios([]);
    }
  };

  useEffect(() => {
    cargar();
    // Se vuelve a pedir al pasar de un campo al otro.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [establecimiento]);

  // Los clientes salen del padrón (Altas › Clientes). En el selector van los
  // activos y, si no está entre ellos, el que se está mirando.
  const { activos: clientesActivos } = useClientes();
  const clientes = useMemo(
    () => opcionesDeClientes(clientesActivos, clienteSel).map((o) => o.valor),
    [clientesActivos, clienteSel]
  );

  // Las cargas del cliente elegido. Un precio sin cliente cuenta como de
  // Citrusvil (ver clienteDe).
  const preciosDelCliente = useMemo(
    () => precios.filter((p) => mismoCliente(p, { cliente: clienteSel })),
    [precios, clienteSel]
  );

  // Las cargas del cliente agrupadas por tarea, de la vigencia más nueva a la
  // más vieja.
  const historialPorTarea = useMemo(() => {
    const mapa = new Map();
    for (const p of preciosDelCliente) {
      const id = p.tarea?._id || p.tarea;
      if (!mapa.has(id)) mapa.set(id, []);
      mapa.get(id).push(p);
    }
    for (const lista of mapa.values()) {
      // Con la misma vigencia, la cargada última (masNuevaPrimero).
      lista.sort((a, b) => cuandoRige(b).localeCompare(cuandoRige(a)) || masNuevaPrimero(a, b));
    }
    return mapa;
  }, [preciosDelCliente]);

  // Una fila por tarea, con el precio que rige hoy.
  const filas = useMemo(
    () =>
      tareas
        .map((t) => {
          const historial = historialPorTarea.get(t._id) || [];
          return {
            _id: t._id,
            tarea: t.tarea,
            unidad: t.unidad || "",
            empresa: t.empresa || "",
            // La que cobra lo mismo que otra (07/11/2026): sus precios son los
            // de esa, de solo lectura.
            mismoPrecioQue: t.mismoPrecioQue ? tareas.find((o) => o._id === t.mismoPrecioQue) || null : null,
            vigente: historial[0] || null,
            historial,
          };
        })
        .sort((a, b) => a.tarea.localeCompare(b.tarea, "es", { sensitivity: "base" })),
    [tareas, historialPorTarea]
  );

  const filasFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return filas.filter((f) => {
      if (filtroEstado === "Con precio" && !f.vigente) return false;
      if (filtroEstado === "Sin precio" && f.vigente) return false;
      if (!q) return true;
      return [f.tarea, f.unidad, f.empresa].filter(Boolean).some((v) => v.toLowerCase().includes(q));
    });
  }, [filas, busqueda, filtroEstado]);

  // Los precios se cargan de a tandas: todos los de la lista arrancan la misma
  // vigencia. Se propone la primera vigencia que se cargó hoy, así solo hay que
  // escribirla en el primer precio del día.
  const vigenciaSugerida = useMemo(() => {
    const hoy = hoyStr();
    const delDia = precios
      .filter((p) => soloFecha(p.fecha) === hoy && p.vigenciaDesde)
      .sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || ""));
    return soloFecha(delDia[0]?.vigenciaDesde);
  }, [precios]);

  const conPrecio = filas.filter((f) => f.vigente).length;
  const hayFiltro = Boolean(busqueda) || filtroEstado !== "Todas";

  // Las tareas del desplegable del modal, ordenadas por nombre.
  const opcionesTareas = useMemo(
    () =>
      tareas
        // Las que toman el precio de otra no se cargan: el precio va en la otra.
        .filter((t) => !t.mismoPrecioQue)
        .sort((a, b) => a.tarea.localeCompare(b.tarea, "es", { sensitivity: "base" }))
        .map((t) => ({
          valor: t._id,
          texto: t.unidad ? `${t.tarea} (${t.unidad})` : t.tarea,
        })),
    [tareas]
  );

  // ── carga y edición ───────────────────────────────────────────────
  // Un solo botón para toda la tabla: se elige la tarea adentro del modal.
  const abrirAlta = (tarea = null) => {
    setEditando(null);
    setTareaFija(tarea);
    reset({
      tarea: tarea?._id || "",
      cliente: clienteSel,
      neto: "",
      cantAlto: "",
      netoAlto: "",
      formaAlto: "",
      fecha: hoyStr(),
      vigenciaDesde: vigenciaSugerida,
    });
    setShowModal(true);
  };

  // Editar corrige la carga, no agrega otra al historial.
  const abrirEditar = (carga) => {
    setEditando(carga._id);
    setTareaFija(carga.tarea);
    reset({
      tarea: carga.tarea?._id || "",
      cliente: clienteDe(carga),
      neto: carga.neto ?? "",
      cantAlto: carga.cantAlto ?? "",
      netoAlto: carga.netoAlto ?? "",
      formaAlto: formaDe(carga, carga.tarea?.tarea),
      fecha: soloFecha(carga.fecha),
      vigenciaDesde: soloFecha(carga.vigenciaDesde),
    });
    setShowModal(true);
  };

  /**
   * Desde la fila siempre se carga un precio NUEVO, nunca se pisa el vigente.
   *
   * Cambiar un precio es un hecho con fecha: el valor viejo tiene que quedar
   * en el historial para saber con qué se certificó cada mes. Pisarlo dejaba
   * una sola carga por tarea y el historial vacío. Para corregir una carga mal
   * tipeada está el lápiz de adentro del historial.
   *
   * El neto viene puesto con el que rige, que es lo que se va a retocar.
   */
  const nuevoPrecioDesdeFila = (f) => {
    setEditando(null);
    setTareaFija({ _id: f._id, tarea: f.tarea, unidad: f.unidad });
    reset({
      tarea: f._id,
      cliente: clienteSel,
      neto: f.vigente?.neto ?? "",
      cantAlto: f.vigente?.cantAlto ?? "",
      netoAlto: f.vigente?.netoAlto ?? "",
      formaAlto: formaDe(f.vigente, f.tarea),
      fecha: hoyStr(),
      vigenciaDesde: vigenciaSugerida,
    });
    setShowModal(true);
  };

  const cerrarModal = () => {
    setShowModal(false);
    setEditando(null);
    setTareaFija(null);
    reset();
  };

  const onSubmit = async (data) => {
    if (conAlto) {
      const vacio = (v) => v === "" || v === null || v === undefined;
      let falta = "";
      if (tieneAlto(data)) {
        if (!data.formaAlto) falta = "Elegí cómo se paga el alto rendimiento: por escalón o todo o nada.";
      } else if (vacio(data.cantAlto) && vacio(data.netoAlto)) {
        // Sin alto rendimiento no hay forma que guardar.
        data = { ...data, formaAlto: "" };
      } else if (data.formaAlto) {
        falta = "Completá el objetivo y el neto de alto rendimiento.";
      }
      if (falta) {
        Swal.fire({
          icon: "warning",
          title: "Faltan datos",
          text: falta,
          width: "320px",
          confirmButtonColor: "#1e293b",
        });
        return;
      }
      // Corregir otra cosa de una carga vieja no le cambia la regla: si no se
      // tocó la forma, sigue sin guardarse.
      const original = editando && precios.find((p) => p._id === editando);
      if (original && tieneAlto(original) && !original.formaAlto && !dirtyFields.formaAlto) {
        data = { ...data, formaAlto: "" };
      }
    }
    try {
      const res = await fetch(editando ? `${API_VARIABLES}/${editando}` : API_VARIABLES, {
        method: editando ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, establecimiento }),
      });
      if (res.ok) {
        cerrarModal();
        await cargar();
        // Se pasa a la tabla del cliente del precio, escrito como ya estaba
        // en la lista si es uno conocido.
        const conocido = clientes.find((c) => claveCliente(c) === claveCliente(data.cliente));
        setClienteSel(conocido || (data.cliente || "").trim() || CLIENTE_POR_DEFECTO);
        Swal.fire({
          icon: "success",
          title: editando ? "Precio actualizado" : "Precio cargado",
          timer: 1400,
          showConfirmButton: false,
        });
      } else {
        const err = await res.json().catch(() => ({}));
        Swal.fire({ icon: "error", title: "Error", text: err.error || "No se pudo guardar" });
      }
    } catch {
      Swal.fire({ icon: "error", title: "Sin conexión", text: "No se pudo conectar con el servidor" });
    }
  };

  // Devuelve true si se borró, para que el que llama sepa si cerrar el modal.
  const borrarCarga = async (carga, tareaTexto) => {
    // Borrar una carga no siempre deja la tarea sin precio: si tenía historial,
    // vuelve a regir la carga anterior. Conviene decirlo antes de borrar.
    const idTarea = carga.tarea?._id || carga.tarea;
    const anteriores = precios.filter(
      (p) =>
        p._id !== carga._id &&
        (p.tarea?._id || p.tarea) === idTarea &&
        mismoCliente(p, carga)
    );
    const quedaVigente = anteriores.sort(masNuevaPrimero)[0];

    const result = await Swal.fire({
      title: "¿Borrar este precio?",
      html: `<div style="font-size:0.86rem">${tareaTexto}<br><b>${formatPesos(carga.neto)}</b> neto — vigencia ${
        carga.vigenciaDesde ? formatFecha(carga.vigenciaDesde) : "sin fecha"
      }<div style="color:#64748b;margin-top:.5rem;font-size:0.8rem">${
        quedaVigente
          ? `Va a volver a regir <b>${formatPesos(quedaVigente.neto)}</b>, del ${formatFecha(
              quedaVigente.vigenciaDesde
            )}.`
          : "La tarea queda <b>sin precio</b>."
      }</div></div>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
      confirmButtonText: "Sí, borrar",
      cancelButtonText: "Cancelar",
    });
    if (!result.isConfirmed) return false;

    try {
      const res = await fetch(`${API_VARIABLES}/${carga._id}`, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        Swal.fire({ icon: "error", title: "Error", text: err.error || "No se pudo borrar" });
        return false;
      }
      await cargar();
      Swal.fire({ icon: "success", title: "Precio borrado", timer: 1200, showConfirmButton: false });
      return true;
    } catch {
      Swal.fire({ icon: "error", title: "Sin conexión", text: "No se pudo conectar con el servidor" });
      return false;
    }
  };

  // Borrar desde el modal de edición: es la forma de dejar una tarea sin
  // precio, que antes solo se podía hacer entrando al historial.
  const borrarDesdeModal = async () => {
    const carga = precios.find((p) => p._id === editando);
    if (!carga) return;
    const texto = tareaFija?.tarea || "Este precio";
    if (await borrarCarga(carga, texto)) {
      cerrarModal();
    }
  };

  // El historial se mira sobre los datos ya cargados: al borrar o editar se
  // recalcula solo con la fila que corresponde.
  const historialAbierto = useMemo(
    () => (historialDe ? filas.find((f) => f._id === historialDe) || null : null),
    [historialDe, filas]
  );

  // ── Excel ─────────────────────────────────────────────────────────
  const exportarExcel = async () => {
    const wb = await nuevoWorkbook();
    const ws = wb.addWorksheet("Variables");
    const columnas = [
      "#",
      "Tarea",
      "Unidad",
      "$ neto normal",
      "$ bruto normal",
      ...siAlto("Objetivo alto Rto.", "$ neto alto Rto.", "$ bruto alto Rto."),
      "Fecha",
      "Vigencia desde",
    ];

    ws.mergeCells(1, 1, 1, columnas.length);
    const celdaTitulo = ws.getCell("A1");
    celdaTitulo.value = `REMUNERACIÓN — ${nombreEstablecimiento(establecimiento).toUpperCase()} — ${clienteSel.toUpperCase()}`;
    celdaTitulo.font = { bold: true, size: 14 };
    celdaTitulo.alignment = { horizontal: "center", vertical: "middle" };
    ws.getRow(1).height = 28;

    ws.mergeCells(2, 1, 2, columnas.length);
    const celdaFecha = ws.getCell("A2");
    celdaFecha.value = `Fecha de emisión: ${formatFecha(hoyStr())}`;
    celdaFecha.font = { italic: true, size: 10, color: { argb: "FF64748B" } };
    celdaFecha.alignment = { horizontal: "center", vertical: "middle" };
    ws.getRow(2).height = 18;

    ws.addRow([]);

    const filaEncabezado = ws.addRow(columnas);
    filaEncabezado.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1B4332" } };
    });
    ws.getRow(4).height = 20;

    filasFiltradas.forEach((f, idx) => {
      const v = f.vigente;
      const fila = ws.addRow([
        idx + 1,
        f.tarea,
        f.unidad || "—",
        v?.neto ?? "—",
        v?.bruto ?? "—",
        ...siAlto(v?.cantAlto ?? "—", v?.netoAlto ?? "—", v?.brutoAlto ?? "—"),
        v?.fecha ? formatFecha(v.fecha) : "—",
        v?.vigenciaDesde ? formatFecha(v.vigenciaDesde) : "—",
      ]);
      fila.eachCell((cell) => {
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = {
          top: { style: "thin", color: { argb: "FFE2E8F0" } },
          bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
          left: { style: "thin", color: { argb: "FFE2E8F0" } },
          right: { style: "thin", color: { argb: "FFE2E8F0" } },
        };
      });
      fila.getCell(2).alignment = { horizontal: "left", vertical: "middle" };
      // Los importes van como número con formato de moneda, para que en el
      // Excel se puedan sumar.
      [4, 5, ...siAlto(7, 8)].forEach((col) => {
        if (typeof fila.getCell(col).value === "number") {
          fila.getCell(col).numFmt = '"$" #,##0.00';
        }
      });
      // El de alto rendimiento con otro color de letra, como en la pantalla.
      siAlto(6, 7, 8).forEach((col) => {
        fila.getCell(col).font = { color: { argb: "FFB45309" } };
      });
      // La cantidad, con las líneas de los costados más fuertes.
      if (conAlto) {
        const cant = fila.getCell(6);
        cant.border = {
          ...cant.border,
          left: { style: "medium", color: { argb: "FF475569" } },
          right: { style: "medium", color: { argb: "FF475569" } },
        };
        if (typeof cant.value === "number") cant.numFmt = "#,##0.##";
      }
    });

    ws.columns = [
      { width: 6 },
      { width: 44 },
      { width: 14 },
      { width: 16 },
      { width: 16 },
      ...siAlto({ width: 15 }, { width: 17 }, { width: 17 }),
      { width: 14 },
      { width: 16 },
    ];

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `remuneracion_${establecimiento}_${claveCliente(clienteSel).replace(/s+/g, "-")}_${hoyStr()}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Mismo encabezado que las tablas de los informes.
  const estiloTh = {
    backgroundColor: "#1b4332",
    color: "#fff",
    fontSize: "0.66rem",
    fontWeight: 600,
    verticalAlign: "middle",
    padding: "3px 5px",
    whiteSpace: "nowrap",
  };

  // Las dos fechas se confunden entre sí, así que la aclaración del modal va
  // también en el encabezado de la columna.
  const th = (texto, extra = {}, leyenda = "") => (
    <th
      style={{
        ...estiloTh,
        ...(leyenda ? { whiteSpace: "normal", lineHeight: 1.15 } : null),
        ...extra,
      }}
    >
      {texto}
      {leyenda && (
        <span
          className="d-block"
          style={{ fontSize: "0.6rem", fontWeight: 400, color: "rgba(255,255,255,0.65)" }}
        >
          {leyenda}
        </span>
      )}
    </th>
  );

  const raya = <span style={{ color: "#cbd5e1" }}>—</span>;

  // Al tocar el objetivo de alto rendimiento: cómo se paga esa tarea, con sus
  // números (30/11/2026). La regla sale de utils/altoRendimiento.js, la misma
  // que usa el pago, tomada a hoy.
  const explicarAlto = (f, v) => {
    const n = v.cantAlto;
    const esc = (t) =>
      String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const normal = `<b>${formatPesos(v.neto)}</b>`;
    const alto = `<b style="color:${COLOR_ALTO}">${formatPesos(v.netoAlto)}</b>`;
    const todo = esTodoElDia(f.tarea, hoyStr(), v.formaAlto);
    const casos = todo
      ? `<li>Con <b>menos de ${formatCantidad(n)}</b> en el día: todas al neto normal (${normal}).</li>
         <li>Con <b>${formatCantidad(n)} o más</b>: <b>todas</b> al neto de alto rendimiento (${alto}).</li>
         <li>Ejemplo: ${formatCantidad(n + 2)} en el día → las ${formatCantidad(n + 2)} a ${alto}.</li>`
      : `<li>Con <b>menos de ${formatCantidad(n)}</b> en el día: todas al neto normal (${normal}).</li>
         <li>Con <b>${formatCantidad(n)} o más</b>: las primeras ${formatCantidad(Math.max(n - 1, 0))} al neto normal (${normal}) y de la ${formatCantidad(n)}ª en adelante al neto de alto rendimiento (${alto}).</li>
         <li>Ejemplo: ${formatCantidad(n + 2)} en el día → ${formatCantidad(Math.max(n - 1, 0))} a ${normal} y 3 a ${alto}.</li>`;
    Swal.fire({
      icon: "info",
      title: esc(f.tarea),
      html: `<div style="text-align:left">
        <p style="margin-bottom:6px">Objetivo: <b>${formatCantidad(n)}</b>${f.unidad ? ` ${esc(f.unidad)}` : ""} por día. ${
          todo ? "Se paga <b>todo o nada</b>:" : "Se paga <b>por escalón</b>:"
        }</p>
        <ul style="padding-left:18px;margin-bottom:6px">${casos}</ul>
        <p style="margin:0;font-size:0.8rem">Se cuenta por persona, por día y por cliente.</p>
      </div>`,
      width: "380px",
      confirmButtonColor: "#1e293b",
    });
  };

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
      <Container
        fluid
        className="px-4 py-3 d-flex flex-column flex-grow-1"
        style={{ maxWidth: "1240px", width: "100%", margin: "0 auto", overflow: "hidden" }}
      >
        {/* Encabezado: título + acciones de toda la tabla. El volver está en el
            navbar de Producción, arriba. */}
        <div className="d-flex align-items-center justify-content-between gap-3 mb-3 flex-wrap">
          <div className="d-flex align-items-center gap-2">
            <div
              className="rounded-3 d-flex align-items-center justify-content-center"
              style={{
                width: "34px",
                height: "34px",
                backgroundColor: "#334155",
                color: "#fff",
                fontSize: "1.1rem",
                boxShadow: "0 2px 8px rgba(51, 65, 85, 0.3)",
              }}
            >
              <i className="bi bi-sliders"></i>
            </div>
            <div className="d-flex flex-column lh-sm">
              <span className="fw-bold" style={{ color: "#1b4332", fontSize: "1rem" }}>
                Remuneración · {nombreEstablecimiento(establecimiento)}
              </span>
              <span className="text-muted" style={{ fontSize: "0.78rem" }}>
                {conPrecio} de {filas.length} tareas con precio para {clienteSel} · rigen para todos los meses
              </span>
            </div>
          </div>

          <div className="d-flex align-items-center gap-2">
            <Button
              variant="success"
              size="sm"
              onClick={exportarExcel}
              disabled={filasFiltradas.length === 0}
              className="d-inline-flex align-items-center gap-1 rounded-3 px-3 shadow-sm"
              style={{ fontSize: "0.82rem", backgroundColor: "#15803d", borderColor: "#15803d" }}
              title="Exportar a Excel"
            >
              <i className="bi bi-file-earmark-excel-fill"></i>
              <span>Excel</span>
            </Button>

            {/* Un solo botón de carga para toda la tabla */}
            <Button
              size="sm"
              onClick={() => abrirAlta()}
              disabled={sinEditar || tareas.length === 0}
              title={sinEditar ? "Sin permiso para editar" : "Cargar un precio"}
              className="d-inline-flex align-items-center gap-1 rounded-3 px-3 shadow-sm"
              style={{
                backgroundColor: "#1b4332",
                borderColor: "#1b4332",
                fontSize: "0.82rem",
                fontWeight: 600,
              }}
            >
              <i className="bi bi-plus-lg"></i>
              <span>Cargar precio</span>
            </Button>
          </div>
        </div>

        {/* Cliente + buscador + estado */}
        <Card className="shadow-sm border-0 rounded-3 px-3 py-2 bg-white flex-shrink-0 mb-2">
          <div className="d-flex align-items-center gap-3 flex-wrap">
            {/* Cada cliente tiene su tabla de precios. No es un filtro: va
                siempre uno elegido, por eso no se pinta de rojo. */}
            <div className="d-flex align-items-center gap-2">
              <span className="fw-bold text-dark small flex-shrink-0" style={{ fontSize: "0.8rem" }}>
                Cliente:
              </span>
              <Form.Select
                size="sm"
                value={clienteSel}
                onChange={(e) => setClienteSel(e.target.value)}
                className="rounded-3 fw-bold"
                style={{
                  width: "170px",
                  fontSize: "0.82rem",
                  height: "32px",
                  padding: "3px 24px 3px 8px",
                  color: "#1b4332",
                  borderColor: "#1b4332",
                }}
                title="Elegir de qué cliente es la tabla de precios"
              >
                {clientes.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Form.Select>
            </div>

            <div style={{ width: "220px" }}>
              <div className="input-group input-group-sm">
                <span
                  className="input-group-text bg-light border-end-0 text-muted"
                  style={{ padding: "3px 9px", height: "32px" }}
                >
                  <i className="bi bi-search" style={{ fontSize: "0.8rem" }}></i>
                </span>
                <Form.Control
                  type="text"
                  placeholder="Buscar tarea..."
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  className={`border-start-0 ${busqueda ? "fw-bold filtro-activo" : ""}`}
                  style={{
                    fontSize: "0.82rem",
                    height: "32px",
                    padding: "3px 8px 3px 10px",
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
                    style={{ padding: "0 7px", height: "32px" }}
                  >
                    <i className="bi bi-x" style={{ fontSize: "0.9rem" }}></i>
                  </button>
                )}
              </div>
            </div>

            {/* Ver qué falta cargar es la mitad del trabajo de esta pantalla */}
            <div className="d-flex align-items-center gap-2">
              <span className="fw-bold text-dark small flex-shrink-0" style={{ fontSize: "0.8rem" }}>
                Estado:
              </span>
              <div className="input-group input-group-sm" style={{ width: "150px" }}>
                <Form.Select
                  size="sm"
                  value={filtroEstado}
                  onChange={(e) => setFiltroEstado(e.target.value)}
                  className={`rounded-3 ${filtroEstado !== "Todas" ? "rounded-end-0 border-end-0 fw-bold filtro-activo" : ""}`}
                  style={{
                    fontSize: "0.82rem",
                    height: "32px",
                    padding: "3px 24px 3px 8px",
                    color: filtroEstado !== "Todas" ? "#dc2626" : "#1e293b",
                    fontWeight: filtroEstado !== "Todas" ? "700" : "normal",
                  }}
                >
                  {ESTADOS.map((e) => (
                    <option key={e} value={e}>
                      {e}
                    </option>
                  ))}
                </Form.Select>
                {filtroEstado !== "Todas" && (
                  <button
                    className="btn btn-outline-secondary border-start-0 d-flex align-items-center justify-content-center"
                    type="button"
                    onClick={() => setFiltroEstado("Todas")}
                    title="Limpiar filtro"
                    style={{ padding: "0 6px", height: "32px" }}
                  >
                    <i className="bi bi-x" style={{ fontSize: "0.9rem" }}></i>
                  </button>
                )}
              </div>
            </div>

            {hayFiltro && (
              <span className="text-muted" style={{ fontSize: "0.78rem" }}>
                {filasFiltradas.length} de {filas.length}
              </span>
            )}
          </div>
        </Card>

        {/* Tabla: el precio vigente de cada tarea */}
        <div
          className="flex-grow-1 shadow-sm rounded-3 bg-white"
          style={{ overflowY: "auto", overflowX: "auto", border: "1px solid #cbd5e1" }}
        >
          {/* Mismo estilo que las tablas de los informes: cebra, hover y bordes
              los pone `tabla-informe` desde index.css. */}
          <Table
            className="text-center align-middle mb-0 tabla-informe"
            style={{ whiteSpace: "nowrap", fontSize: "0.7rem", width: "100%" }}
          >
            <thead
              style={{ position: "sticky", top: 0, zIndex: 10, backgroundColor: "#1b4332", color: "#fff" }}
            >
              <tr className="align-middle">
                {th("#", { width: "40px" })}
                {th("Tarea", { textAlign: "left" })}
                {th("Unidad", { width: "100px" })}
                {/* Primero el neto, que es el que se carga; el bruto es cuenta */}
                {th("$ neto normal", { width: "110px" })}
                {th("$ bruto normal", { width: "110px" })}
                {/* El de alto rendimiento, con su color de letra */}
                {conAlto && (
                  <th className="col-bordes-fuertes" style={{ ...estiloTh, width: "95px", color: "#fcd34d" }}>
                    Objetivo alto Rto.
                  </th>
                )}
                {conAlto && th("$ neto alto Rto.", { width: "110px", color: "#fcd34d" })}
                {conAlto && th("$ bruto alto Rto.", { width: "110px", color: "#fcd34d" })}
                {th("Fecha", { width: "125px" }, "Cuándo se cargó el valor")}
                {th("Vigencia desde", { width: "125px" }, "Desde cuándo se aplica")}
                {th("Acciones", { width: "125px" })}
              </tr>
            </thead>
            <tbody>
              {filasFiltradas.length === 0 ? (
                <tr>
                  <td colSpan={conAlto ? 11 : 8} className="text-muted py-4" style={{ fontSize: "0.8rem" }}>
                    {hayFiltro
                      ? "Ninguna tarea coincide con los filtros"
                      : "No hay tareas dadas de alta"}
                  </td>
                </tr>
              ) : (
                filasFiltradas.map((f, idx) => {
                  const v = f.vigente;
                  return (
                    <tr key={f._id}>
                      <td className="text-muted">{idx + 1}</td>
                      <td className="text-start fw-semibold text-dark">
                        {f.tarea}
                        {f.mismoPrecioQue && (
                          <span
                            className="ms-2 px-2 rounded-pill fw-normal"
                            style={{ fontSize: "0.66rem", backgroundColor: "#e0f2fe", color: "#075985" }}
                            title="Tiene el mismo precio que esa tarea: se carga allá y acá cambia solo"
                          >
                            = {f.mismoPrecioQue.tarea}
                          </span>
                        )}
                      </td>
                      <td className="text-secondary">{f.unidad || raya}</td>
                      <td className="fw-bold" style={{ color: "#1b4332" }}>
                        {v ? formatPesos(v.neto) : raya}
                      </td>
                      <td className="fw-bold" style={{ color: "#1b4332" }}>
                        {v ? formatPesos(v.bruto) : raya}
                      </td>
                      {conAlto && (
                        <>
                          <td className="fw-bold col-bordes-fuertes" style={{ color: COLOR_ALTO }}>
                            {v?.cantAlto != null ? (
                              <span
                                role="button"
                                onClick={() => explicarAlto(f, v)}
                                style={{ cursor: "pointer", textDecoration: "underline dotted" }}
                                title="Ver cómo se paga el alto rendimiento"
                              >
                                {formatCantidad(v.cantAlto)}
                              </span>
                            ) : (
                              raya
                            )}
                          </td>
                          <td className="fw-bold" style={{ color: COLOR_ALTO }}>
                            {v?.netoAlto != null ? formatPesos(v.netoAlto) : raya}
                          </td>
                          <td className="fw-bold" style={{ color: COLOR_ALTO }}>
                            {v?.brutoAlto != null ? formatPesos(v.brutoAlto) : raya}
                          </td>
                        </>
                      )}
                      <td className="text-secondary">{v?.fecha ? formatFecha(v.fecha) : raya}</td>
                      <td className="text-secondary">
                        {v?.vigenciaDesde ? formatFecha(v.vigenciaDesde) : raya}
                      </td>
                      <td>
                        <div
                          className="d-flex justify-content-center align-items-center"
                          style={{ gap: "10px" }}
                        >
                          {/* Siempre carga un precio nuevo con su vigencia: el
                              vigente queda en el historial. Corregir una carga
                              mal tipeada se hace desde el historial. */}
                          <button
                            onClick={() => nuevoPrecioDesdeFila(f)}
                            disabled={sinEditar || Boolean(f.mismoPrecioQue)}
                            className="btn btn-sm btn-outline-primary rounded-2 py-0 px-2"
                            style={{ height: "24px", fontSize: "0.72rem", fontWeight: 600 }}
                            title={
                              f.mismoPrecioQue
                                ? `El precio se carga en «${f.mismoPrecioQue.tarea}»`
                                : sinEditar
                                ? "Sin permiso para editar"
                                : v
                                ? "Cargar un precio nuevo: el actual pasa al historial"
                                : "Cargar el precio de esta tarea"
                            }
                          >
                            {v ? "Nuevo precio" : "Cargar"}
                          </button>
                          <button
                            onClick={() => setHistorialDe(f._id)}
                            disabled={f.historial.length === 0}
                            className="btn btn-sm btn-outline-secondary d-flex align-items-center justify-content-center rounded-2 p-0 position-relative"
                            style={{
                              width: "24px",
                              height: "24px",
                              opacity: f.historial.length ? 1 : 0.35,
                            }}
                            title={
                              f.historial.length
                                ? `Historial (${f.historial.length} ${f.historial.length === 1 ? "carga" : "cargas"})`
                                : "Sin cargas todavía"
                            }
                          >
                            <i className="bi bi-clock-history" style={{ fontSize: "0.8rem" }}></i>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </Table>
        </div>
      </Container>

      {/* Modal de carga / edición de un precio */}
      <Modal
        show={showModal}
        onHide={cerrarModal}
        centered
        contentClassName="border-0 shadow-lg rounded-4 overflow-visible"
      >
        <Modal.Header
          closeButton
          closeVariant="white"
          style={{
            backgroundColor: "#1b4332",
            color: "#fff",
            borderTopLeftRadius: "1rem",
            borderTopRightRadius: "1rem",
            borderBottom: "1px solid rgba(255,255,255,0.1)",
          }}
        >
          <Modal.Title className="fs-6 fw-bold d-flex align-items-center gap-2 text-white">
            <i className="bi bi-sliders" style={{ color: "#10b981" }}></i>
            <span>{editando ? "Editar" : "Cargar precio"}</span>
          </Modal.Title>
        </Modal.Header>
        <Form onSubmit={handleSubmit(onSubmit)}>
          <Modal.Body className="px-4 py-3" style={{ overflow: "visible" }}>
            {/* Compacto, con letra y campos chicos, para que entre sin scroll. */}
            <Row className="g-2">
              <Col md={12} className="text-center">
                <Form.Label className="fw-semibold text-dark mb-0" style={{ fontSize: "0.74rem" }}>
                  Tarea <span className="text-danger">*</span>
                </Form.Label>
                {/* Desplegable con buscador: la tarea se encuentra escribiendo
                    cualquier pedazo del nombre, no solo el comienzo. */}
                <div className="mx-auto" style={{ maxWidth: "240px" }}>
                  <Controller
                    name="tarea"
                    control={control}
                    rules={{ required: "Hay que elegir la tarea" }}
                    defaultValue=""
                    render={({ field }) => (
                      <SelectBuscador
                        opciones={opcionesTareas}
                        valor={field.value || ""}
                        onChange={field.onChange}
                        vacio="— Seleccionar —"
                        placeholder="— Seleccionar —"
                        // Editando no se cambia de tarea: para eso se borra y se
                        // carga de nuevo.
                        disabled={Boolean(editando)}
                        invalido={!!errors.tarea}
                        className="rounded-3 text-center"
                        style={{ fontSize: "0.76rem", height: "30px" }}
                        inputRef={field.ref}
                      />
                    )}
                  />
                  {/* El aviso va a mano: el invalid-feedback de Bootstrap pide
                      ser hermano del campo, y acá el input queda adentro. */}
                  {errors.tarea && (
                    <span className="text-danger d-block" style={{ fontSize: "0.78rem" }}>
                      {errors.tarea.message}
                    </span>
                  )}
                </div>
                {tareaFija?.unidad && (
                  <span className="text-muted d-block" style={{ fontSize: "0.66rem" }}>
                    Precio por {tareaFija.unidad.toLowerCase()}
                  </span>
                )}
              </Col>

              {/* El cliente al que se le paga este precio, del padrón de
                  Altas › Clientes: no se escribe a mano. */}
              <Col md={12} className="text-center">
                <Form.Label className="fw-semibold text-dark mb-0" style={{ fontSize: "0.74rem" }}>
                  Cliente <span className="text-danger">*</span>
                </Form.Label>
                <div className="mx-auto" style={{ maxWidth: "240px" }}>
                  <Controller
                    name="cliente"
                    control={control}
                    rules={{ validate: (v) => Boolean((v || "").trim()) || "Hay que elegir el cliente" }}
                    defaultValue=""
                    render={({ field }) => (
                      <SelectBuscador
                        opciones={opcionesDeClientes(clientesActivos, field.value)}
                        valor={field.value || ""}
                        onChange={field.onChange}
                        vacio={null}
                        placeholder="— Seleccionar —"
                        invalido={!!errors.cliente}
                        className="rounded-3 text-center"
                        style={{ fontSize: "0.76rem", height: "30px" }}
                        inputRef={field.ref}
                        title="El precio se aplica a los partes de este cliente"
                      />
                    )}
                  />
                  {errors.cliente && (
                    <span className="text-danger d-block" style={{ fontSize: "0.78rem" }}>
                      {errors.cliente.message}
                    </span>
                  )}
                </div>
                <span className="text-muted d-block" style={{ fontSize: "0.66rem" }}>
                  ¿Falta uno? Se da de alta en Altas › Clientes
                </span>
              </Col>

              {/* Se carga el neto; el bruto es cuenta y va al lado, para ver
                  contra qué número se está cargando. */}
              <Col md={6} className="text-center">
                <Form.Label className="fw-semibold text-dark mb-0" style={{ fontSize: "0.74rem" }}>
                  $ neto normal <span className="text-danger">*</span>
                </Form.Label>
                {/* El signo va en el prefijo del campo: adentro es un number,
                    que no admite el 12.500,00 con separadores. */}
                <InputGroup size="sm" className="mx-auto" style={{ maxWidth: "165px" }}>
                  <InputGroup.Text
                    className="bg-light text-muted fw-bold"
                    style={{ fontSize: "0.76rem" }}
                  >
                    $
                  </InputGroup.Text>
                  <Form.Control
                    size="sm"
                    type="number"
                    step="any"
                    className="text-center fw-bold"
                    style={{ fontSize: "0.76rem", color: "#1b4332" }}
                    {...register("neto", {
                      required: "Hay que cargar el neto",
                      min: { value: 0, message: "No puede ser negativo" },
                    })}
                    isInvalid={!!errors.neto}
                  />
                  <Form.Control.Feedback type="invalid" style={{ fontSize: "0.78rem" }}>
                    {errors.neto?.message}
                  </Form.Control.Feedback>
                </InputGroup>
              </Col>

              <Col md={6} className="text-center">
                <Form.Label className="fw-semibold text-dark mb-0" style={{ fontSize: "0.74rem" }}>$ bruto normal</Form.Label>
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center px-2 fw-bold mx-auto"
                  style={{
                    height: "30px",
                    maxWidth: "165px",
                    fontSize: "0.76rem",
                    backgroundColor: "#e8f5ee",
                    border: "1px solid #a7d8bf",
                    color: "#1b4332",
                  }}
                  title="Se calcula solo a partir del neto"
                >
                  {formatPesos(brutoDesdeNeto(netoTipeado))}
                </div>
                {/* La cuenta a la vista, para saber contra qué se está cargando */}
                <span className="text-muted d-block" style={{ fontSize: "0.66rem" }}>
                  Bruto = neto / (1 - {String(RETENCION).replace(".", ",")})
                </span>
              </Col>

              {/* El de alto rendimiento: optativo, misma cuenta, otro color.
                  San Pablo no lo tiene. */}
              {conAlto && (
                <>
                  <Col md={12} className="text-center">
                    <Form.Label className="fw-semibold mb-0" style={{ fontSize: "0.74rem", color: COLOR_ALTO }}>
                      Objetivo alto Rto.
                    </Form.Label>
                    <Form.Control
                      size="sm"
                      type="number"
                      step="any"
                      className="rounded-3 text-center fw-bold mx-auto"
                      style={{ fontSize: "0.76rem", maxWidth: "165px", color: COLOR_ALTO }}
                      {...register("cantAlto", {
                        min: { value: 0, message: "No puede ser negativa" },
                      })}
                      isInvalid={!!errors.cantAlto}
                    />
                    <Form.Control.Feedback type="invalid" style={{ fontSize: "0.78rem" }}>
                      {errors.cantAlto?.message}
                    </Form.Control.Feedback>
                  </Col>

                  <Col md={6} className="text-center">
                    <Form.Label className="fw-semibold mb-0" style={{ fontSize: "0.74rem", color: COLOR_ALTO }}>
                      $ neto alto Rto.
                    </Form.Label>
                    <InputGroup size="sm" className="mx-auto" style={{ maxWidth: "165px" }}>
                      <InputGroup.Text
                        className="bg-light text-muted fw-bold"
                        style={{ fontSize: "0.76rem" }}
                      >
                        $
                      </InputGroup.Text>
                      <Form.Control
                        size="sm"
                        type="number"
                        step="any"
                        className="text-center fw-bold"
                        style={{ fontSize: "0.76rem", color: COLOR_ALTO }}
                        {...register("netoAlto", {
                          min: { value: 0, message: "No puede ser negativo" },
                        })}
                        isInvalid={!!errors.netoAlto}
                      />
                      <Form.Control.Feedback type="invalid" style={{ fontSize: "0.78rem" }}>
                        {errors.netoAlto?.message}
                      </Form.Control.Feedback>
                    </InputGroup>
                  </Col>

                  <Col md={6} className="text-center">
                    <Form.Label className="fw-semibold mb-0" style={{ fontSize: "0.74rem", color: COLOR_ALTO }}>
                      $ bruto alto Rto.
                    </Form.Label>
                    <div
                      className="rounded-3 d-flex align-items-center justify-content-center px-2 fw-bold mx-auto"
                      style={{
                        height: "30px",
                        maxWidth: "165px",
                        fontSize: "0.76rem",
                        backgroundColor: "#fef3c7",
                        border: "1px solid #fcd34d",
                        color: COLOR_ALTO,
                      }}
                      title="Se calcula solo a partir del neto de alto rendimiento"
                    >
                      {formatPesos(brutoDesdeNeto(netoAltoTipeado))}
                    </div>
                  </Col>

                  {/* Los dos círculos: se activa uno solo */}
                  <Col md={12} className="text-center">
                    <div className="d-flex justify-content-center gap-3 mt-1">
                      {FORMAS_ALTO.map((o) => (
                        <Form.Check
                          key={o.valor}
                          type="radio"
                          id={`forma-alto-${o.valor}`}
                          value={o.valor}
                          label={
                            <>
                              <span className="fw-semibold">{o.texto}</span>
                              <span className="text-muted d-block" style={{ fontSize: "0.66rem", lineHeight: 1.2 }}>
                                ({o.ayuda})
                              </span>
                            </>
                          }
                          className="text-start mb-0 radio-punto-lleno"
                          style={{ fontSize: "0.76rem", color: COLOR_ALTO, flex: "1 1 0" }}
                          {...register("formaAlto")}
                        />
                      ))}
                    </div>
                  </Col>
                </>
              )}

              <Col md={6} className="text-center">
                <Form.Label className="fw-semibold text-dark mb-0" style={{ fontSize: "0.74rem" }}>
                  Fecha <span className="text-danger">*</span>
                </Form.Label>
                <Form.Control
                  size="sm"
                  type="date"
                  className="rounded-3 text-center mx-auto"
                  style={{ fontSize: "0.76rem", maxWidth: "165px" }}
                  {...register("fecha", { required: "Falta la fecha" })}
                  isInvalid={!!errors.fecha}
                />
                <Form.Control.Feedback type="invalid" style={{ fontSize: "0.78rem" }}>
                  {errors.fecha?.message}
                </Form.Control.Feedback>
                <span className="text-muted d-block" style={{ fontSize: "0.66rem" }}>
                  Cuándo se cargó el valor
                </span>
              </Col>

              <Col md={6} className="text-center">
                <Form.Label className="fw-semibold text-dark mb-0" style={{ fontSize: "0.74rem" }}>
                  Vigencia desde <span className="text-danger">*</span>
                </Form.Label>
                <Form.Control
                  size="sm"
                  type="date"
                  className="rounded-3 text-center mx-auto"
                  style={{ fontSize: "0.76rem", maxWidth: "165px" }}
                  {...register("vigenciaDesde", { required: "Falta la fecha de vigencia" })}
                  isInvalid={!!errors.vigenciaDesde}
                />
                <Form.Control.Feedback type="invalid" style={{ fontSize: "0.78rem" }}>
                  {errors.vigenciaDesde?.message}
                </Form.Control.Feedback>
                <span className="text-muted d-block" style={{ fontSize: "0.66rem" }}>
                  Desde cuándo se aplica
                </span>
              </Col>
            </Row>
          </Modal.Body>
          <Modal.Footer
            className="bg-light border-0 py-2 px-4"
            style={{ borderBottomLeftRadius: "1rem", borderBottomRightRadius: "1rem" }}
          >
            {/* Borrar es la forma de dejar la tarea sin precio. Solo al
                editar: en un alta todavía no hay nada que borrar. */}
            {editando && (
              <Button
                variant="outline-danger"
                size="sm"
                type="button"
                onClick={borrarDesdeModal}
                disabled={sinEditar}
                className="rounded-3 px-3 d-flex align-items-center gap-1 me-auto"
                style={{ fontSize: "0.84rem" }}
                title={
                  sinEditar
                    ? "Sin permiso para editar"
                    : "Borrar el precio y dejar la tarea sin valor cargado"
                }
              >
                <i className="bi bi-trash"></i>
                <span>Borrar precio</span>
              </Button>
            )}

            <Button
              variant="outline-secondary"
              size="sm"
              onClick={cerrarModal}
              className="rounded-3 px-3"
              style={{ fontSize: "0.84rem" }}
            >
              Cancelar
            </Button>
            <Button
              variant="success"
              size="sm"
              type="submit"
              disabled={sinEditar}
              title={sinEditar ? "Sin permiso para editar" : "Guardar"}
              className="rounded-3 px-3 shadow-sm d-flex align-items-center gap-1"
              style={{
                backgroundColor: "#15803d",
                borderColor: "#15803d",
                fontSize: "0.84rem",
                fontWeight: 600,
              }}
            >
              <i className="bi bi-check-lg"></i>
              <span>Guardar</span>
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* Modal de historial de una tarea */}
      <Modal
        show={Boolean(historialAbierto)}
        onHide={() => setHistorialDe(null)}
        centered
        size="lg"
        contentClassName="border-0 shadow-lg rounded-4"
      >
        <Modal.Header
          closeButton
          closeVariant="white"
          style={{
            backgroundColor: "#334155",
            color: "#fff",
            borderTopLeftRadius: "1rem",
            borderTopRightRadius: "1rem",
          }}
        >
          <Modal.Title className="fs-6 fw-bold d-flex align-items-center gap-2 text-white">
            <i className="bi bi-clock-history" style={{ color: "#cbd5e1" }}></i>
            <span>
              {historialAbierto?.tarea} · {clienteSel}
              {historialAbierto?.mismoPrecioQue && (
                <span className="fw-normal ms-2" style={{ fontSize: "0.78rem", opacity: 0.8 }}>
                  (= {historialAbierto.mismoPrecioQue.tarea})
                </span>
              )}
            </span>
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-0">
          {/* Mismo estilo que la tabla de atrás */}
          <Table
            className="text-center align-middle mb-0 tabla-informe"
            style={{ fontSize: "0.7rem", width: "100%" }}
          >
            <thead>
              <tr className="align-middle">
                {th("Vigencia desde", { width: "150px" }, "Desde cuándo se aplica")}
                {th("$ neto normal")}
                {th("$ bruto normal")}
                {conAlto && (
                  <th className="col-bordes-fuertes" style={{ ...estiloTh, color: "#fcd34d" }}>
                    Objetivo alto Rto.
                  </th>
                )}
                {conAlto && th("$ neto alto Rto.", { color: "#fcd34d" })}
                {conAlto && th("$ bruto alto Rto.", { color: "#fcd34d" })}
                {th("Fecha", { width: "150px" }, "Cuándo se cargó el valor")}
                {th("Acciones", { width: "110px" })}
              </tr>
            </thead>
            <tbody>
              {(historialAbierto?.historial || []).map((h, idx) => (
                <tr key={h._id}>
                  <td className="fw-semibold text-dark">
                    {h.vigenciaDesde ? formatFecha(h.vigenciaDesde) : raya}
                    {/* La primera es la que está rigiendo hoy */}
                    {idx === 0 && (
                      <span
                        className="ms-2 px-2 rounded-pill"
                        style={{
                          backgroundColor: "#dcfce7",
                          color: "#15803d",
                          fontSize: "0.68rem",
                          fontWeight: 700,
                        }}
                      >
                        vigente
                      </span>
                    )}
                  </td>
                  <td className="fw-bold" style={{ color: "#1b4332" }}>
                    {formatPesos(h.neto)}
                  </td>
                  <td className="fw-bold" style={{ color: "#1b4332" }}>
                    {formatPesos(h.bruto)}
                  </td>
                  {conAlto && (
                    <>
                      <td className="fw-bold col-bordes-fuertes" style={{ color: COLOR_ALTO }}>
                        {formatCantidad(h.cantAlto)}
                        {tieneAlto(h) && (
                          <span className="d-block fw-normal" style={{ fontSize: "0.62rem" }}>
                            {FORMAS_ALTO.find((o) => o.valor === formaDe(h, historialAbierto.tarea))?.texto}
                          </span>
                        )}
                      </td>
                      <td className="fw-bold" style={{ color: COLOR_ALTO }}>
                        {formatPesos(h.netoAlto)}
                      </td>
                      <td className="fw-bold" style={{ color: COLOR_ALTO }}>
                        {formatPesos(h.brutoAlto)}
                      </td>
                    </>
                  )}
                  <td className="text-secondary">{h.fecha ? formatFecha(h.fecha) : "—"}</td>
                  <td>
                    <div className="d-flex justify-content-center align-items-center" style={{ gap: "10px" }}>
                      <button
                        onClick={() => {
                          setHistorialDe(null);
                          abrirEditar(h);
                        }}
                        disabled={sinEditar || Boolean(h.heredadaDe)}
                        className="btn btn-sm btn-outline-primary d-flex align-items-center justify-content-center rounded-2 p-0"
                        style={{ width: "24px", height: "24px" }}
                        title={
                          h.heredadaDe
                            ? `Es el precio de «${h.heredadaDe.tarea}»: se corrige allá`
                            : sinEditar
                            ? "Sin permiso para editar"
                            : "Editar esta carga"
                        }
                      >
                        <i className="bi bi-pencil" style={{ fontSize: "0.8rem" }}></i>
                      </button>
                      <button
                        // Borrada la carga, el historial que se estaba mirando
                        // ya no es el mismo: se cierra y se vuelve a la tabla.
                        onClick={async () => {
                          if (await borrarCarga(h, historialAbierto.tarea)) setHistorialDe(null);
                        }}
                        disabled={sinEditar || Boolean(h.heredadaDe)}
                        className="btn btn-sm btn-outline-danger d-flex align-items-center justify-content-center rounded-2 p-0"
                        style={{ width: "24px", height: "24px" }}
                        title={
                          h.heredadaDe
                            ? `Es el precio de «${h.heredadaDe.tarea}»: se borra allá`
                            : sinEditar
                            ? "Sin permiso para editar"
                            : "Borrar esta carga"
                        }
                      >
                        <i className="bi bi-trash" style={{ fontSize: "0.8rem" }}></i>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Modal.Body>
        <Modal.Footer
          className="bg-light border-0 py-2 px-4"
          style={{ borderBottomLeftRadius: "1rem", borderBottomRightRadius: "1rem" }}
        >
          <span className="text-muted me-auto" style={{ fontSize: "0.76rem" }}>
            Rige el precio de la vigencia más nueva
          </span>
          <Button
            variant="outline-secondary"
            size="sm"
            onClick={() => setHistorialDe(null)}
            className="rounded-3 px-3"
            style={{ fontSize: "0.84rem" }}
          >
            Cerrar
          </Button>
        </Modal.Footer>
      </Modal>
    </div>
  );
}

export default ProduccionVariables;
