import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Container, Table, Button, Modal } from "react-bootstrap";
import { api } from "../../services/api";
import { cosechaDeParam } from "../../utils/cosechas";
import { FAMILIA_MANITOU, traerUnidades } from "../../utils/familiasReparacion";
import NavbarSanPablo from "../shared/NavbarSanPablo";
import IconoFamilia from "../shared/IconoFamilia";
import { th as thBase, td, tdCentro, thGrande, tdGrande } from "../compras/formato";
import { Raya } from "../compras/estilos";
import { opcionElegida } from "../compras/precioElegido";
import { exportarPlanilla } from "../../helpers/excel";
import { fmtPresupuesto } from "../compras/presupuestos";
import { fmtNro } from "../compras/nroPedido";

const COLOR = "#1e293b";
const VERDE = "#047857";
const ROJO = "#dc2626";
const GRIS = "#64748b";
const th = { ...thBase, backgroundColor: COLOR };
const thCentro = { ...th, textAlign: "center" };
const tdImporte = { ...tdCentro, whiteSpace: "nowrap" };
// La tabla principal, más grande que la del detalle (formato-tablas).
// Un poco más chica que thGrande/tdGrande.
const thG = { ...thGrande, backgroundColor: COLOR, fontSize: "0.76rem", padding: "7px 10px" };
const thGCentro = { ...thG, textAlign: "center" };
const tdG = { ...tdGrande, fontSize: "0.82rem", padding: "6px 10px" };
const tdGImporte = { ...tdG, textAlign: "center", whiteSpace: "nowrap" };
// La columna Total, destacada: encabezado verde y celdas con fondo.
const thTotal = { ...thGCentro, backgroundColor: VERDE };
const tdTotal = { ...tdGImporte, backgroundColor: "#e8f5ee", color: VERDE, fontWeight: 700 };
// La línea negra antes de los totales (Total, o Presupuestado en la
// comparación) es la clase col-corte de index.css: el borde de la tabla va
// con !important y un estilo en línea no le gana.

// Lo real que no tiene dónde ir (16/12/2026): los pedidos RA cargados en
// Compras no tienen sistema, y los de C.C. "Varios" no son de una unidad.
const SIN_SISTEMA = { id: "sin-sistema", titulo: "Sin sistema" };
const VARIOS = "Varios";

const fmtPrecio = (v) =>
  new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 }).format(v);

// Lo que suma un presupuesto: el precio del proveedor que vale por la
// cantidad que el repuesto tiene hoy en su Manitou (`cantActual`, del back;
// la del presupuesto si el repuesto ya no está), solo si el analista ya lo
// cotizó. Sin IVA, como cotiza.
const importeDe = (p) => {
  if (p.estado !== "Cotizado") return null;
  const precio = opcionElegida(p)?.precio;
  return precio ? precio * (p.cantActual ?? p.cant ?? 0) : null;
};

// Suma por sistema y por Manitou: { [sistema]: { [unidad]: importe } }.
const sumar = (lista, importe, unidad, unidades, sistemas) => {
  const tabla = {};
  for (const x of lista) {
    const v = importe(x);
    if (!v) continue;
    tabla[x.sistema] ??= {};
    tabla[x.sistema][unidad(x)] = (tabla[x.sistema][unidad(x)] || 0) + v;
  }
  const celda = (s, u) => tabla[s]?.[u] ?? 0;
  const porSistema = (s) => unidades.reduce((acc, u) => acc + celda(s, u), 0);
  const porUnidad = (u) => sistemas.reduce((acc, s) => acc + celda(s.id, u), 0);
  const total = sistemas.reduce((acc, s) => acc + porSistema(s.id), 0);
  return { celda, porSistema, porUnidad, total };
};

/**
 * Manitous › General › Presupuesto (09/10/2026). Desde el 16/12/2026 es solo
 * la comparación: lo presupuestado (lo cotizado en Presupuestos reparaciones)
 * contra lo gastado (lo pagado en las órdenes de pago de los pedidos de
 * reparación anual, RA, de la familia para esta cosecha, solo ítems para
 * retirar o retirados; también sin IVA). Arriba, una fila de cada cosa por
 * unidad; abajo, aparte, los totales con la diferencia. Un importe
 * presupuestado abre la tabla por sistema (la vieja página de presupuesto);
 * uno gastado, los ítems pagados. La página por sistema y el botón REAL se
 * borraron el 16/12/2026.
 */
export default function PresupuestoManitous({ familia = FAMILIA_MANITOU }) {
  const { cosecha: param } = useParams();
  const cosecha = cosechaDeParam(param);
  const [presupuestos, setPresupuestos] = useState([]);
  const [reales, setReales] = useState([]);
  // Los C.C. de las columnas.
  const [unidades, setUnidades] = useState([]);
  const [cargando, setCargando] = useState(true);
  // El detalle de un número tocado: { tipo: "presupuesto" | "real", titulo, sistema?, unidad? }.
  const [detalle, setDetalle] = useState(null);
  const [proveedores, setProveedores] = useState([]);

  useEffect(() => {
    api
      .get("/proveedores")
      .then((data) => setProveedores(Array.isArray(data) ? data : []))
      .catch(() => setProveedores([]));
  }, []);
  const nombreProveedor = (id) => proveedores.find((p) => p._id === id)?.razonsocial || "";

  useEffect(() => {
    Promise.all([
      api.get("/presupuestos-reparaciones").catch(() => []),
      api.get(`/ingresos-sanpablo/chequeos/real?cosecha=${cosecha}${familia.consulta}`).catch(() => []),
      traerUnidades(familia),
    ])
      .then(([pres, real, lista]) => {
        const ccs = lista.map((u) => u.cc).sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
        setUnidades(ccs);
        setPresupuestos((Array.isArray(pres) ? pres : []).filter((p) => p.cosecha === cosecha && ccs.includes(p.cc)));
        setReales(Array.isArray(real) ? real : []);
      })
      .finally(() => setCargando(false));
  }, [cosecha, familia]);

  // En la comparación se suman la fila y la columna de lo que no tiene
  // sistema o unidad, solo si hay algo.
  const sistemas =
    reales.some((r) => r.sistema === SIN_SISTEMA.id) ? [...familia.sistemas, SIN_SISTEMA] : familia.sistemas;
  const columnas = reales.some((r) => r.unidad === VARIOS) ? [...unidades, VARIOS] : unidades;
  const tituloColumna = (u) => (u === VARIOS ? VARIOS : `${familia.nombre} ${u}`);
  const pres = sumar(presupuestos, importeDe, (p) => p.cc, columnas, sistemas);
  const real = sumar(reales, (r) => r.total, (r) => r.unidad, columnas, sistemas);
  const sinCotizar = presupuestos.filter((p) => importeDe(p) === null).length;

  // Cada importe se toca y abre su detalle: lo que lo forma.
  const tocable = (v, d, tipo) =>
    v ? (
      <button
        type="button"
        onClick={() => setDetalle({ ...d, tipo })}
        className="btn btn-link p-0 text-decoration-none"
        style={{ color: "inherit", fontWeight: "inherit", fontSize: "inherit" }}
        title="Ver el detalle"
      >
        {fmtPrecio(v)}
      </button>
    ) : (
      <Raya />
    );
  const importe = (v, d) => tocable(v, d, "presupuesto");
  const importeReal = (v, d) => tocable(v, d, "real");
  // En REAL, un importe presupuestado abre la tabla por sistema (16/12/2026).
  const importeTabla = (v, d) => tocable(v, d, "tabla");

  // Presupuestado menos gastado: positivo sobra (verde), negativo se pasó (rojo).
  const diferencia = (p, r) => {
    if (!p && !r) return <Raya />;
    const d = p - r;
    return <span style={{ color: d < 0 ? ROJO : VERDE }}>{`${d > 0 ? "+" : ""}${fmtPrecio(d)}`}</span>;
  };

  // La tabla del presupuesto por sistema (16/12/2026): la abre un importe
  // presupuestado (la página por sistema y el botón REAL se borraron). `cols`
  // son las unidades que se muestran; con una sola no lleva columna Total.
  const presTabla = sumar(presupuestos, importeDe, (p) => p.cc, unidades, familia.sistemas);
  const tablaPresupuesto = (cols) => {
    const conTotal = cols.length > 1;
    const porSistema = (s) => cols.reduce((acc, u) => acc + presTabla.celda(s, u), 0);
    const total = cols.reduce((acc, u) => acc + presTabla.porUnidad(u), 0);
    const todas = cols.length === unidades.length;
    return (
      <Table className="mb-0 tabla-informe" style={{ width: "100%" }}>
        <thead>
          <tr>
            <th style={thG}>Sistema</th>
            {cols.map((u) => (
              <th key={u} style={thGCentro}>
                {tituloColumna(u)}
              </th>
            ))}
            {conTotal && <th className="col-corte" style={thTotal}>Total</th>}
          </tr>
        </thead>
        <tbody>
          {cargando ? (
            <tr>
              <td colSpan={cols.length + 2} className="text-center text-muted py-4" style={td}>
                Cargando…
              </td>
            </tr>
          ) : (
            <>
              {familia.sistemas.map((s) => {
                const dSistema = todas
                  ? { titulo: `${s.titulo} · Todas las ${familia.plural}`, sistema: s.id }
                  : { titulo: `${s.titulo} · ${cols.map(tituloColumna).join(", ")}`, sistema: s.id, unidad: cols.length === 1 ? cols[0] : undefined };
                return (
                  <tr key={s.id}>
                    <td style={{ ...tdG, fontWeight: 600 }}>{s.titulo}</td>
                    {cols.map((u) => {
                      const d = { titulo: `${s.titulo} · ${tituloColumna(u)}`, sistema: s.id, unidad: u };
                      return (
                        <td key={u} style={tdGImporte}>
                          {importe(presTabla.celda(s.id, u), d)}
                        </td>
                      );
                    })}
                    {conTotal && <td className="col-corte" style={tdTotal}>{importe(porSistema(s.id), dSistema)}</td>}
                  </tr>
                );
              })}
              <tr className="fila-total">
                <td style={{ ...tdG, fontWeight: 700, color: COLOR }}>TOTAL</td>
                {cols.map((u) => {
                  const d = { titulo: `${tituloColumna(u)} · Todos los sistemas`, unidad: u };
                  return (
                    <td key={u} style={{ ...tdGImporte, fontWeight: 700, color: COLOR }}>
                      {importe(presTabla.porUnidad(u), d)}
                    </td>
                  );
                })}
                {conTotal && (
                  <td className="col-corte" style={{ ...tdTotal, backgroundColor: "#d1fae5" }}>
                    {total ? importe(total, { titulo: `Todas las ${familia.plural}` }) : fmtPrecio(0)}
                  </td>
                )}
              </tr>
            </>
          )}
        </tbody>
      </Table>
    );
  };

  const tituloSistema = (id) => sistemas.find((s) => s.id === id)?.titulo || id;
  const ordenSistema = (id) => sistemas.findIndex((s) => s.id === id);
  const enDetalle = (sistema, unidad) =>
    (!detalle.sistema || sistema === detalle.sistema) && (!detalle.unidad || unidad === detalle.unidad);

  const lineasPresupuesto =
    detalle?.tipo === "presupuesto"
      ? presupuestos
          .filter((p) => importeDe(p) !== null && unidades.includes(p.cc) && enDetalle(p.sistema, p.cc))
          .sort((a, b) => a.cc.localeCompare(b.cc) || ordenSistema(a.sistema) - ordenSistema(b.sistema) || a.nro - b.nro)
      : [];
  // En el real, un renglón por ítem de OP; un pedido sin OP todavía, uno solo.
  const lineasReal =
    detalle?.tipo === "real"
      ? reales
          .filter((r) => enDetalle(r.sistema, r.unidad))
          .sort((a, b) => a.unidad.localeCompare(b.unidad) || ordenSistema(a.sistema) - ordenSistema(b.sistema))
          .flatMap((r) => (r.ops.length ? r.ops.map((o, i) => ({ r, o, clave: `${r.repuesto}-${i}` })) : [{ r, o: null, clave: r.repuesto }]))
      : [];
  const totalDetalle =
    detalle?.tipo === "real"
      ? lineasReal.reduce((acc, l) => acc + (l.o?.total || 0), 0)
      : lineasPresupuesto.reduce((acc, p) => acc + importeDe(p), 0);

  const exportarExcel = () =>
    exportarPlanilla({
          titulo: `Reparaciones San Pablo — ${familia.plural}: presupuestado vs. gastado — Cosecha ${param}`,
          columnas: [
            { titulo: "", ancho: 16 },
            ...columnas.map((u) => ({ titulo: tituloColumna(u), ancho: 16, moneda: true })),
            { titulo: "Total", ancho: 18, moneda: true },
          ],
          filas: [
            ["Presupuestado", ...columnas.map(pres.porUnidad), pres.total],
            ["Gastado", ...columnas.map(real.porUnidad), real.total],
            ["Diferencia", ...columnas.map((u) => pres.porUnidad(u) - real.porUnidad(u)), pres.total - real.total],
          ],
          hoja: "Comparación",
          archivo: `sanpablo_${familia.id}_presupuesto_vs_gastado_${param}_${new Date().toISOString().slice(0, 10)}.xlsx`,
        });

  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        backgroundColor: "#f8f9fa",
        height: "100%",
        maxHeight: "100vh",
        overflow: "hidden",
      }}
    >
      <NavbarSanPablo
        icono={<i className="bi bi-currency-dollar"></i>}
        volverA={`/reparaciones/sanpablo/${param}/${familia.ruta}/general`}
      />

      <Container
        fluid
        className="px-3 py-3 d-flex flex-column flex-grow-1"
        style={{ maxWidth: "1200px", width: "100%", margin: "0 auto", overflow: "hidden" }}
      >
        <div className="d-flex align-items-center gap-3 mb-3 pb-2 flex-wrap" style={{ borderBottom: `3px solid ${familia.color}` }}>
          <div
            className="d-flex align-items-center justify-content-center"
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "12px",
              background: familia.gradiente,
              boxShadow: familia.sombra,
              flexShrink: 0,
            }}
          >
            <IconoFamilia familia={familia} size="1.6rem" />
          </div>
          <div>
            <div className="fw-bold" style={{ fontSize: "1.5rem", lineHeight: 1, color: familia.color, letterSpacing: "0.02em" }}>
              {familia.nombre.toUpperCase()} · PRESUPUESTADO <span style={{ textTransform: "none" }}>vs.</span> GASTADO
            </div>
            <div className="text-secondary fw-semibold" style={{ fontSize: "0.82rem" }}>
              Lo cotizado contra lo pagado en las OP de los pedidos RA, sin IVA · Cosecha {param}
            </div>
          </div>
          <div className="ms-auto" />
          <Button
            size="sm"
            onClick={exportarExcel}
            disabled={cargando}
            className="rounded-3 px-3 d-flex align-items-center gap-2"
            style={{ backgroundColor: "#15803d", borderColor: "#15803d", fontSize: "0.78rem", height: "30px", fontWeight: 600 }}
            title="Exportar a Excel"
          >
            <i className="bi bi-file-earmark-excel-fill"></i>
            <span>Excel</span>
          </Button>
        </div>

        {(
          /* La comparación (16/12/2026): sin dividir por sistema. Arriba lo
             de cada unidad, presupuestado y gastado; abajo, aparte, los
             totales con la diferencia. */
          <>
            <div
              className="shadow-sm rounded-3 bg-white"
              style={{ flex: "0 0 auto", maxWidth: "100%", overflow: "auto", border: "1px solid #cbd5e1" }}
            >
              <Table className="mb-0 tabla-informe" style={{ width: "100%" }}>
                <thead>
                  <tr>
                    <th style={thG}></th>
                    {columnas.map((u) => (
                      <th key={u} style={thGCentro}>
                        {tituloColumna(u)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {cargando ? (
                    <tr>
                      <td colSpan={columnas.length + 1} className="text-center text-muted py-4" style={td}>
                        Cargando…
                      </td>
                    </tr>
                  ) : (
                    <>
                      <tr>
                        <td style={{ ...tdG, fontWeight: 600 }}>Presupuestado</td>
                        {columnas.map((u) => (
                          <td key={u} style={{ ...tdGImporte, color: GRIS }}>
                            {importeTabla(pres.porUnidad(u), { titulo: tituloColumna(u), unidad: u })}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td style={{ ...tdG, fontWeight: 600 }}>Gastado</td>
                        {columnas.map((u) => (
                          <td
                            key={u}
                            style={{ ...tdGImporte, fontWeight: 700, color: real.porUnidad(u) > pres.porUnidad(u) ? ROJO : COLOR }}
                          >
                            {importeReal(real.porUnidad(u), { titulo: tituloColumna(u), unidad: u })}
                          </td>
                        ))}
                      </tr>
                    </>
                  )}
                </tbody>
              </Table>
            </div>

            {!cargando && (
              <div
                className="shadow-sm rounded-3 bg-white mt-5 align-self-center"
                style={{ flex: "0 0 auto", maxWidth: "100%", overflow: "auto", border: "1px solid #cbd5e1" }}
              >
                <Table className="mb-0 tabla-informe">
                  <thead>
                    <tr>
                      <th style={{ ...thGCentro, minWidth: "170px" }}>Presupuestado</th>
                      <th style={{ ...thGCentro, minWidth: "170px" }}>Gastado</th>
                      <th style={{ ...thGCentro, minWidth: "170px" }}>Diferencia</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ ...tdGImporte, fontWeight: 700, color: GRIS }}>
                        {pres.total ? importeTabla(pres.total, { titulo: `Todas las ${familia.plural}` }) : fmtPrecio(0)}
                      </td>
                      <td style={{ ...tdGImporte, fontWeight: 700, color: real.total > pres.total ? ROJO : COLOR }}>
                        {real.total ? importeReal(real.total, { titulo: `Todas las ${familia.plural}` }) : fmtPrecio(0)}
                      </td>
                      <td style={{ ...tdGImporte, fontWeight: 700 }}>{diferencia(pres.total, real.total)}</td>
                    </tr>
                  </tbody>
                </Table>
              </div>
            )}
          </>
        )}

        {!cargando && (
          <div className="text-muted mt-2" style={{ fontSize: "0.76rem" }}>
            {`Presupuestado: lo cotizado. Gastado: lo pagado en las órdenes de pago de los pedidos de reparación anual, RA, de las ${familia.plural} para la cosecha ${param}; solo los ítems para retirar o retirados. Cada importe se toca y abre su detalle. Diferencia en rojo: se gastó más de lo presupuestado.`}
            {sinCotizar === 1
              ? " 1 repuesto mandado a cotizar todavía no tiene precio: no suma."
              : sinCotizar > 1
                ? ` ${sinCotizar} repuestos mandados a cotizar todavía no tienen precio: no suman.`
                : ""}
          </div>
        )}
      </Container>

      {/* El detalle de un número: lo que lo forma, cotizado o pagado. */}
      <Modal
        show={Boolean(detalle)}
        onHide={() => setDetalle(null)}
        centered
        scrollable
        // La tabla por sistema es angosta (16/12/2026): con una sola unidad va en el
        // tamaño común, con todas en lg; los detalles de repuestos siguen en xl.
        size={detalle?.tipo === "tabla" ? (detalle.unidad ? undefined : "lg") : "xl"}
        contentClassName="border-0 shadow-lg rounded-4"
      >
        <Modal.Header
          closeButton
          closeVariant="white"
          style={{
            backgroundColor: COLOR,
            color: "#fff",
            borderTopLeftRadius: "1rem",
            borderTopRightRadius: "1rem",
            borderBottom: "1px solid rgba(255,255,255,0.1)",
          }}
        >
          <Modal.Title className="fs-6 fw-normal d-flex align-items-center gap-2 text-white">
            <i className={`bi ${detalle?.tipo === "real" ? "bi-receipt" : "bi-currency-dollar"}`}></i>
            <span>
              {detalle?.tipo === "real" ? "Gastado" : "Presupuesto"} · {detalle?.titulo}
            </span>
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-3">
          <div className="rounded-3 bg-white" style={{ border: "1px solid #cbd5e1", overflowX: "auto" }}>
            {detalle?.tipo === "tabla" ? (
              tablaPresupuesto(detalle.unidad ? [detalle.unidad] : unidades)
            ) : detalle?.tipo === "real" ? (
              <Table className="mb-0 tabla-informe" style={{ width: "100%" }}>
                <thead>
                  <tr>
                    <th style={thCentro}>N°</th>
                    {!detalle?.unidad && <th style={thCentro}>{familia.nombre}</th>}
                    <th style={th}>Ítem</th>
                    <th style={th}>Repuesto</th>
                    <th style={thCentro}>Cant.</th>
                    <th style={th}>Proveedor</th>
                    <th style={thCentro}>Precio unit.</th>
                    <th style={thCentro}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {lineasReal.map(({ r, o, clave }) => (
                    // Las columnas del detalle del presupuesto, sin Sistema
                    // (16/12/2026); el N° es el del pedido y la OP queda en
                    // el cartel al pasar el mouse.
                    <tr key={clave} title={o?.op ? `Pagado en ${o.op}` : undefined}>
                      <td style={{ ...tdCentro, whiteSpace: "nowrap" }}>
                        {r.nro_pedido ? fmtNro(r.nro_pedido, "sanpablo", r.origen, r.servicio, r.reparacionAnual) : <Raya />}
                      </td>
                      {!detalle?.unidad && <td style={tdCentro}>{r.unidad}</td>}
                      <td style={td}>{r.item || <Raya />}</td>
                      <td style={{ ...td, fontWeight: 600 }}>{r.nombre_repuesto}</td>
                      <td style={tdCentro}>{o ? `${o.cant ?? ""} ${r.unidad_medida || ""}` : <Raya />}</td>
                      <td style={td}>{(o && nombreProveedor(o.proveedor)) || <Raya />}</td>
                      <td style={tdImporte}>{o?.precio_unitario ? fmtPrecio(o.precio_unitario) : <Raya />}</td>
                      <td style={{ ...tdImporte, fontWeight: 700 }}>{o?.total ? fmtPrecio(o.total) : <Raya />}</td>
                    </tr>
                  ))}
                  <tr className="fila-total">
                    <td colSpan={8 - (detalle?.unidad ? 1 : 0) - 1} style={{ ...td, fontWeight: 700, color: COLOR }}>
                      TOTAL
                    </td>
                    <td style={{ ...tdImporte, fontWeight: 700, color: COLOR }}>{fmtPrecio(totalDetalle)}</td>
                  </tr>
                </tbody>
              </Table>
            ) : (
              <Table className="mb-0 tabla-informe" style={{ width: "100%" }}>
                <thead>
                  <tr>
                    <th style={thCentro}>N°</th>
                    {!detalle?.unidad && <th style={thCentro}>{familia.nombre}</th>}
                    {!detalle?.sistema && <th style={th}>Sistema</th>}
                    <th style={th}>Ítem</th>
                    <th style={th}>Repuesto</th>
                    <th style={thCentro}>Cant.</th>
                    <th style={th}>Proveedor</th>
                    <th style={thCentro}>Precio unit.</th>
                    <th style={thCentro}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {lineasPresupuesto.map((p) => (
                    <tr key={p._id}>
                      <td style={{ ...tdCentro, whiteSpace: "nowrap" }}>{fmtPresupuesto(p.nro)}</td>
                      {!detalle?.unidad && <td style={tdCentro}>{p.cc}</td>}
                      {!detalle?.sistema && <td style={td}>{tituloSistema(p.sistema)}</td>}
                      <td style={td}>{p.item || <Raya />}</td>
                      <td style={{ ...td, fontWeight: 600 }}>{p.nombre_repuesto}</td>
                      <td style={tdCentro}>
                        {p.cantActual ?? p.cant} {p.unidad}
                      </td>
                      <td style={td}>{nombreProveedor(opcionElegida(p)?.proveedor) || <Raya />}</td>
                      <td style={tdImporte}>{fmtPrecio(opcionElegida(p).precio)}</td>
                      <td style={{ ...tdImporte, fontWeight: 700 }}>{fmtPrecio(importeDe(p))}</td>
                    </tr>
                  ))}
                  <tr className="fila-total">
                    <td colSpan={9 - (detalle?.unidad ? 1 : 0) - (detalle?.sistema ? 1 : 0) - 1} style={{ ...td, fontWeight: 700, color: COLOR }}>
                      TOTAL
                    </td>
                    <td style={{ ...tdImporte, fontWeight: 700, color: COLOR }}>{fmtPrecio(totalDetalle)}</td>
                  </tr>
                </tbody>
              </Table>
            )}
          </div>
          <div className="mt-2 text-muted" style={{ fontSize: "0.7rem" }}>
            {detalle?.tipo === "tabla"
              ? "Sin IVA. Lo cotizado, por sistema. Cada importe se toca y muestra sus repuestos."
              : detalle?.tipo === "real"
              ? "Sin IVA. Lo pagado en las órdenes de pago de los pedidos RA, solo ítems para retirar o retirados; un ítem comprado en partes tiene un renglón por OP."
              : `Sin IVA. Precio del proveedor elegido por el analista, por la cantidad de hoy en la ${familia.nombre}.`}
          </div>
        </Modal.Body>
      </Modal>
    </div>
  );
}
