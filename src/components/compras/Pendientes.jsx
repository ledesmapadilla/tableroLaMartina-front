import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Container, Card, Table, Button } from 'react-bootstrap'
import Swal from 'sweetalert2'
import { exportarPlanilla } from '../../helpers/excel'
import { api } from '../../services/api'
import { GRUPOS_PEDIDO } from '../../utils/equipos'
import { BORDO, BORDO_SUAVE, th, thCentro, td, tdCentro } from './formato'
import { avisarSinOC, idsARetirar } from './avisos'
import { verDetallePedido, verHistorialPedido, conCreacion } from './detallePedido'
import {
  Raya,
  BotonAccion,
  BotonLimpiar,
  FiltroTexto,
  FiltroSelect,
  OjoPedido,
  CeldaOP,
} from './estilos'
import { useProveedorDeOP } from './proveedorOP'
import { fmtNro as fmtNroPedido, tipoPedido } from './nroPedido'
import NumeroPedido, { ReferenciaMarcas } from './NumeroPedido'

const URGENCIAS = ['Baja', 'Media', 'Alta', 'Crítica']
// Los grupos salen del catálogo de equipos (utils/equipos.js).
const GRUPOS = GRUPOS_PEDIDO

// Todo lo que el taller pidió y todavía no terminó: en análisis, esperando a
// Gerencia, para hacer la OP o para retirar.
const ESTADOS_VISIBLES = new Set(['Pedido', 'En analisis', 'Para analisis', 'Para revision', 'Autorizar', 'Para hacer OP', 'Para retirar'])

export default function Pendientes({ taller }) {
  const navigate = useNavigate()
  const fmtNro = (n, origen, servicio, anual) => fmtNroPedido(n, taller, origen, servicio, anual)
  const apiBase = `/${taller}/pedidos`
  const titulo = taller === 'berdina' ? 'Berdina' : 'San Pablo'

  const [pedidos, setPedidos]   = useState([])
  // Pedidos múltiples abiertos con el ojo: sus ítems se muestran debajo, en
  // la misma tabla.
  const [abiertos, setAbiertos] = useState(() => new Set())
  // A qué proveedor se le compró cada ítem, para mostrarlo al lado de la OP.
  const proveedorDeOP = useProveedorDeOP()
  const FILTROS_INIT = { nro: '', fecha: '', cc: '', repuesto: '', urgencia: '', grupo: '', solicita: '' }
  const [filtros, setFiltros]   = useState(FILTROS_INIT)
  const setF     = (k, v) => setFiltros(f => ({ ...f, [k]: v }))
  const limpiar  = () => setFiltros(FILTROS_INIT)
  const hayFiltros = Object.values(filtros).some(v => v !== '')

  useEffect(() => {
    api.get(apiBase).then(setPedidos).catch(() => {})
  }, [apiBase])

  const items = pedidos.flatMap(p =>
    (p.items || [])
      .filter(i => ESTADOS_VISIBLES.has(i.estado))
      .map(item => ({ ...item, nro_pedido: p.nro_pedido, fecha: p.fecha, pedidoId: p._id }))
  )

  const lista = items.filter(item => {
    if (filtros.nro     && !fmtNro(item.nro_pedido, item.origen, item.servicio, item.reparacionAnual).includes(filtros.nro.toUpperCase())) return false
    if (filtros.fecha   && item.fecha?.slice(0, 10) !== filtros.fecha) return false
    if (filtros.cc      && !item.cc?.toLowerCase().includes(filtros.cc.toLowerCase())) return false
    if (filtros.repuesto && !item.nombre_repuesto?.toLowerCase().includes(filtros.repuesto.toLowerCase())) return false
    if (filtros.urgencia && item.urgencia !== filtros.urgencia) return false
    if (filtros.grupo   && item.grupo !== filtros.grupo) return false
    if (filtros.solicita && !item.solicita?.toLowerCase().includes(filtros.solicita.toLowerCase())) return false
    return true
  })

  const uniq     = (arr) => [...new Set(arr.filter(v => v !== null && v !== undefined && v !== ''))]
  const colapsar = (vals) => vals.length === 0 ? '' : vals.length === 1 ? vals[0] : 'Varios'

  const listaAgrupada = Object.values(
    lista.reduce((acc, item) => {
      const k = item.nro_pedido
      if (!acc[k]) acc[k] = []
      acc[k].push(item)
      return acc
    }, {})
  ).map(items => ({
    _agrupado:       true,
    _count:          items.length,
    _items:          items,
    _key:            items[0].nro_pedido,
    nro_pedido:      items[0].nro_pedido,
    origen:          items[0].origen,
    servicio:        items[0].servicio,
    reparacionAnual: items[0].reparacionAnual,
    anioReparacion: items[0].anioReparacion,
    fecha:           items[0].fecha,
    cc:              colapsar(uniq(items.map(i => i.cc))),
    nombre_repuesto: colapsar(uniq(items.map(i => i.nombre_repuesto))),
    cant:            colapsar(uniq(items.map(i => i.cant?.toString()))),
    unidad:          colapsar(uniq(items.map(i => i.unidad))),
    // Las vacías cuentan (28/10/2026): si solo algunos ítems tienen
    // descripción, es "Varios" y no la de esos ítems para todo el pedido.
    descripcion:     colapsar([...new Set(items.map(i => i.descripcion || ''))]),
    urgencia:        colapsar(uniq(items.map(i => i.urgencia))),
    grupo:           colapsar(uniq(items.map(i => i.grupo))),
    solicita:        colapsar(uniq(items.map(i => i.solicita))),
    estado:          colapsar(uniq(items.map(i => i.estado))),
    oc:              colapsar(uniq(items.map(i => i.oc))),
  }))

  // Siempre por pedido: los múltiples se abren con el ojo.
  const listaAMostrar = listaAgrupada
    .slice().sort((a, b) => new Date(b.fecha) - new Date(a.fecha))

  const alternarAbierto = (clave) =>
    setAbiertos((prev) => {
      const siguiente = new Set(prev)
      if (siguiente.has(clave)) siguiente.delete(clave)
      else siguiente.add(clave)
      return siguiente
    })

  // Las filas de la tabla: cada pedido y, debajo de los abiertos, sus ítems
  // marcados como anidados. Se dibujan con la misma fila que un ítem suelto.
  const filasAMostrar = listaAMostrar.flatMap((f) =>
    f._agrupado && f._count > 1 && abiertos.has(f._key)
      ? [f, ...f._items.map((i) => ({ ...i, _anidada: true }))]
      : [f]
  )

  const varios = () => <span className="text-muted fst-italic" style={{ fontSize: 12 }}>Varios</span>

  const badgeUrgencia = (u) => {
    if (u === 'Varios') return varios()
    const color = { Baja: '#6c757d', Media: '#c87800', Alta: '#dc3545', Crítica: '#dc3545' }
    return <span style={{ fontWeight: 600, color: color[u] || '#6c757d' }}>{u}</span>
  }

  const badgeEstado = (e) => {
    if (e === 'Varios') return varios()
    if (e === 'Para revision') return <span className="badge bg-warning">Para revision</span>
    const norm = e === 'Pedido' || e === 'En analisis' ? 'Para analisis' : e
    // Se lee como botón: lleva al análisis que hizo el analista.
    if (norm === 'Autorizar') {
      return (
        <span className="badge" style={{ backgroundColor: '#8b2035' }} title="Ver el análisis del analista">
          <i className="bi bi-clipboard-data me-1"></i>Autorizar Gcia.
        </span>
      )
    }
    const color = { 'Para analisis': 'primary', 'Para hacer OP': 'info', 'Para retirar': 'success' }
    return <span className={`badge bg-${color[norm] || 'secondary'}`}>{norm}</span>
  }

  const verDetalle = (item) =>
    verDetallePedido({
      titulo: `Pedido ${fmtNro(item.nro_pedido, item.origen, item.servicio, item.reparacionAnual)}${tipoPedido(item.servicio, item.reparacionAnual, item.anioReparacion)}`,
      items: item._items,
      conDescripcion: false,
    })

  const verMotivoRevision = async (item) => {
    try {
      const hist = await api.get(`${apiBase}/${item.pedidoId}/items/${item._id}/historial`)
      const revision = [...hist].reverse().find(h => h.estado === 'Para revision')
      const fecha = revision?.fecha ? new Date(revision.fecha).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '—'
      Swal.fire({
        icon: 'warning',
        title: 'Enviado a revisión',
        html: `<div style="text-align:left;font-size:14px">
          <div><strong>Repuesto:</strong> ${item.nombre_repuesto}</div>
          <div style="margin-top:6px"><strong>Enviado por:</strong> ${revision?.usuario || '—'}</div>
          <div><strong>Fecha:</strong> ${fecha}</div>
          ${revision?.nota ? `<div style="margin-top:10px;padding:10px;background:#fffbf0;border-left:3px solid #ffc107;border-radius:2px"><strong>Motivo:</strong> ${revision.nota}</div>` : '<div style="margin-top:6px;color:#888">Sin motivo registrado</div>'}
        </div>`,
        confirmButtonText: 'Cerrar',
        buttonsStyling: false,
        customClass: { confirmButton: 'btn btn-outline-secondary' },
      })
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Error', text: err.message })
    }
  }

  const verHistorial = async (item) => {
    try {
      const hist = await api.get(`${apiBase}/${item.pedidoId}/items/${item._id}/historial`)
      verHistorialPedido({
        titulo: `Historial · ${item.nombre_repuesto}`,
        secciones: [{ historial: conCreacion(hist, item) }],
      })
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Error', text: err.message })
    }
  }

  // Exporta con exceljs, la unica libreria de Excel del proyecto. El formato
  // (titulo, fecha, encabezado verde y bordes) lo pone el helper compartido.
  const exportarExcel = async () => {
    await exportarPlanilla({
      titulo: `Pendientes ${titulo} — La Martina`,
      columnas: [
      { titulo: "N° Pedido", ancho: 12 },
      { titulo: "Fecha", ancho: 12 },
      { titulo: "C.C.", ancho: 10 },
      { titulo: "Repuesto", ancho: 26 },
      { titulo: "Cant.", ancho: 8 },
      { titulo: "Un.", ancho: 8 },
      { titulo: "Descripción", ancho: 34 },
      { titulo: "Urgencia", ancho: 12 },
      { titulo: "Grupo", ancho: 16 },
      { titulo: "Solicita", ancho: 18 },
      { titulo: "Estado", ancho: 14 },
      { titulo: "O.P.", ancho: 12 },
    ],
      filas: lista.map((item) => [
      fmtNro(item.nro_pedido, item.origen, item.servicio, item.reparacionAnual),
      item.fecha?.slice(0, 10).split("-").reverse().join("/"),
      item.cc || "",
      item.nombre_repuesto,
      item.cant ?? "",
      item.unidad || "",
      item.descripcion || "",
      item.urgencia,
      item.grupo,
      item.solicita || "",
      item.estado === "Pedido" ? "Para analisis" : item.estado || "",
      item.oc || "",
    ]),
      hoja: "Pendientes",
      archivo: `Pendientes_${titulo.replace(" ", "")}_${new Date().toISOString().slice(0, 10)}.xlsx`,
    });
  }

  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: '#f8f9fa',
        height: '100%',
        overflow: 'hidden',
      }}
    >
      {/* La urgencia crítica pinta la fila. Va en un bloque propio porque
          .tabla-informe pinta el fondo sobre los td y un style en el tr no le
          gana. */}
      <style>{`
        .tabla-informe.tabla-pendientes tbody tr.fila-critica > td { background-color: #fee2e2; }
        .tabla-informe.tabla-pendientes tbody tr.fila-critica:hover > td { background-color: #fca5a5; }
      `}</style>

      {/* El ancho de la página lo fija el Container: encabezado, filtros y
          tabla comparten el mismo borde izquierdo y derecho. */}
      <Container
        fluid
        className="px-3 py-2 d-flex flex-column flex-grow-1"
        style={{ maxWidth: '1120px', width: '100%', margin: '0 auto', overflow: 'hidden' }}
      >
        {/* Encabezado. El volver está en el navbar de Compras, arriba. */}
        <div className="d-flex align-items-center gap-2 mb-2 flex-wrap" style={{ position: 'relative' }}>
          {/* Qué significan la S y la RA del número, al medio (16/12/2026). */}
          <ReferenciaMarcas style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)' }} />
          <span className="fw-bold" style={{ color: BORDO, fontSize: '1.05rem' }}>
            Pendientes
          </span>
          <span
            className="px-2 py-1 rounded-3"
            style={{ fontSize: '0.76rem', backgroundColor: BORDO_SUAVE, color: BORDO, fontWeight: 600 }}
          >
            {listaAMostrar.length} pedidos
          </span>

          <Button
            size="sm"
            onClick={exportarExcel}
            disabled={listaAMostrar.length === 0}
            className="rounded-3 px-3 d-flex align-items-center gap-2 ms-auto"
            style={{ backgroundColor: '#15803d', borderColor: '#15803d', fontSize: '0.78rem', height: '30px', fontWeight: 600 }}
            title="Exportar a Excel"
          >
            <i className="bi bi-file-earmark-excel-fill"></i>
            <span>Excel</span>
          </Button>
        </div>

        {/* Filtros: los siete en una sola fila, con el rótulo arriba del campo. */}
        <Card className="mb-3 p-2 shadow-sm border-0 rounded-3">
          <div className="d-flex align-items-end justify-content-center gap-2 flex-nowrap" style={{ overflowX: 'auto' }}>
            <FiltroTexto etiqueta="N°" ancho="72px" valor={filtros.nro} onChange={(v) => setF('nro', v)} placeholder="N°" />
            <FiltroTexto etiqueta="Fecha" ancho="132px" tipo="date" valor={filtros.fecha} onChange={(v) => setF('fecha', v)} />
            <FiltroTexto etiqueta="C.C." ancho="84px" valor={filtros.cc} onChange={(v) => setF('cc', v)} placeholder="C.C." />
            <FiltroTexto etiqueta="Repuesto" ancho="150px" valor={filtros.repuesto} onChange={(v) => setF('repuesto', v)} placeholder="Repuesto…" />
            <FiltroSelect etiqueta="Urgencia" ancho="104px" valor={filtros.urgencia} vacio="Todas" onChange={(v) => setF('urgencia', v)} opciones={URGENCIAS} />
            <FiltroSelect etiqueta="Grupo" ancho="128px" valor={filtros.grupo} vacio="Todos" onChange={(v) => setF('grupo', v)} opciones={GRUPOS} />
            <FiltroTexto etiqueta="Solicita" ancho="120px" valor={filtros.solicita} onChange={(v) => setF('solicita', v)} placeholder="Solicitante…" />

            {hayFiltros && <BotonLimpiar onClick={limpiar} />}
          </div>
        </Card>

        {/* La tabla ocupa el ancho de la página, el mismo que el encabezado. */}
        <div
          className="flex-grow-1 shadow-sm rounded-3 bg-white"
          style={{
            minHeight: 0,
            maxWidth: '100%',
            overflowY: 'auto',
            overflowX: 'auto',
            border: '1px solid #cbd5e1',
          }}
        >
          <Table className="mb-0 tabla-informe tabla-compras tabla-pendientes" style={{ width: '100%', minWidth: '1060px' }}>
            <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
              <tr>
                <th style={thCentro}>N° Pedido</th>
                <th style={thCentro}>Fecha</th>
                <th style={thCentro}>C.C.</th>
                <th style={th}>Repuesto</th>
                <th style={thCentro}>Cant.</th>
                <th style={thCentro}>Un.</th>
                <th style={thCentro}>Descripción</th>
                <th style={thCentro}>Urgencia</th>
                <th style={th}>Grupo</th>
                <th style={th}>Solicita</th>
                <th style={thCentro}>Estado</th>
                <th style={thCentro}>O.P. · Proveedor</th>
                <th style={thCentro}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {listaAMostrar.length === 0 ? (
                <tr>
                  <td colSpan={13} className="text-center text-muted py-4" style={td}>
                    {hayFiltros ? 'Ningún pendiente coincide con los filtros' : 'No hay pendientes'}
                  </td>
                </tr>
              ) : (
                filasAMostrar.map((item) => {
                  const multiple = item._agrupado && item._count > 1
                  const clickeable =
                    item.estado === 'Autorizar' || item.estado === 'Para revision' || item.estado === 'Para retirar'
                  return (
                    <tr
                      key={item._agrupado ? item._key : `${item._anidada ? 'sub-' : ''}${item._id}`}
                      className={`${item.urgencia === 'Crítica' ? 'fila-critica' : ''}${item._anidada ? ' fila-anidada' : ' inicio-pedido'}`}
                    >
                      {/* El pedido múltiple y sus ítems abiertos comparten la
                          línea bordó de la izquierda: se leen como un bloque. */}
                      <td
                        style={{
                          ...tdCentro,
                          fontWeight: multiple ? 700 : 400,
                          whiteSpace: 'nowrap',
                          borderLeft:
                            (item._agrupado && item._count > 1) || item._anidada ? `3px solid ${BORDO}` : undefined,
                        }}
                      >
                        {item._anidada ? (
                          <span style={{ color: '#94a3b8' }}>↳ <NumeroPedido texto={fmtNro(item.nro_pedido, item.origen, item.servicio, item.reparacionAnual)} /></span>
                        ) : (
                          <NumeroPedido texto={fmtNro(item.nro_pedido, item.origen, item.servicio, item.reparacionAnual)} />
                        )}
                        {item._agrupado && item._count > 1 && (
                          <OjoPedido abierto={abiertos.has(item._key)} onClick={() => alternarAbierto(item._key)} />
                        )}
                      </td>
                      <td style={tdCentro}>{item.fecha?.slice(0, 10).split('-').reverse().join('/')}</td>
                      <td style={tdCentro}>{item.cc === 'Varios' ? varios() : item.cc || <Raya />}</td>
                      <td style={td}>{item.nombre_repuesto === 'Varios' ? varios() : item.nombre_repuesto}</td>
                      <td style={tdCentro}>{item.cant === 'Varios' ? varios() : item.cant ?? <Raya />}</td>
                      <td style={tdCentro}>{item.unidad === 'Varios' ? varios() : item.unidad || <Raya />}</td>
                      <td style={tdCentro}>
                        {item.descripcion === 'Varios' ? (
                          varios()
                        ) : item.descripcion ? (
                          <div className="d-flex justify-content-center">
                            <BotonAccion
                              icono="bi-eye"
                              titulo="Ver la descripción"
                              onClick={() =>
                                Swal.fire({ title: 'Descripción', text: item.descripcion, confirmButtonText: 'Cerrar' })
                              }
                            />
                          </div>
                        ) : (
                          <Raya />
                        )}
                      </td>
                      <td style={tdCentro}>{badgeUrgencia(item.urgencia)}</td>
                      <td style={td}>{item.grupo === 'Varios' ? varios() : item.grupo}</td>
                      <td style={td}>{item.solicita === 'Varios' ? varios() : item.solicita || <Raya />}</td>
                      <td
                        style={{ ...tdCentro, cursor: clickeable ? 'pointer' : undefined }}
                        onClick={() => {
                          if (item.estado === 'Autorizar') {
                            // Lo que cargó el analista, sin poder editarlo: el
                            // mismo botón que en Pedidos.
                            navigate('/compras/pedidos/analisis', {
                              state: { item: { ...(item._agrupado ? item._items[0] : item), _src: taller } },
                            })
                          } else if (item.estado === 'Para revision') {
                            verMotivoRevision(item._agrupado ? item._items[0] : item)
                          } else if (item.estado === 'Para retirar' && item.oc && item.oc !== 'Varios') {
                            navigate(`/compras/op/${encodeURIComponent(item.oc)}`, { state: { retirar: idsARetirar(item) } })
                          } else if (item.estado === 'Para retirar') {
                            avisarSinOC(item)
                          }
                        }}
                      >
                        {badgeEstado(item.estado)}
                      </td>
                      <td style={tdCentro}><CeldaOP oc={item.oc} proveedor={proveedorDeOP(item)} /></td>
                      <td style={tdCentro}>
                        <div className="d-flex justify-content-center align-items-center" style={{ gap: '6px' }}>
                          <BotonAccion
                            icono="bi-clock-history"
                            titulo="Historial"
                            onClick={() => verHistorial(item._agrupado ? item._items[0] : item)}
                            deshabilitado={item._agrupado && item._count > 1}
                          />
                          {item._agrupado && item._count > 1 && (
                            <BotonAccion icono="bi-list-ul" titulo="Ver el detalle" onClick={() => verDetalle(item)} />
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </Table>
        </div>
      </Container>
    </div>
  )
}
