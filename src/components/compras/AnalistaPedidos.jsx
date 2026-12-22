import { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { Container, Card, Table, Button, Form, Modal, Row, Col } from 'react-bootstrap'
import Swal from 'sweetalert2'
import { verDetallePedido, verHistorialPedido, conCreacion } from './detallePedido'
import UmbralAutorizacion from './UmbralAutorizacion'
import { exportarPlanilla } from '../../helpers/excel'
import { api } from '../../services/api'
import { GRUPOS_PEDIDO } from '../../utils/equipos'
import { BORDO, BORDO_SUAVE, campo, th, thCentro, td, tdCentro, COLOR_NRO_MULTIPLE, COLOR_NRO_SIMPLE } from './formato'
import { avisarSinOC, idsARetirar } from './avisos'
import { usePermisos } from '../../context/permisos'
import { useAuth } from '../../context/AuthContext'
import { sePuedeApurar, sePuedeApurarFila, apuroDeLaFila, itemsDeLaFila, cuando } from './apuro'
import {
  Raya,
  BotonAccion,
  FiltroTexto,
  FiltroSelect,
  OjoPedido,
  CeldaOP,
} from './estilos'
import { useProveedorDeOP } from './proveedorOP'
import { fmtNro, tipoPedido } from './nroPedido'
import NumeroPedido, { ReferenciaMarcas } from './NumeroPedido'
import CeldaAdjuntos from './CeldaAdjuntos'
import { adjuntosDelItem } from './adjuntosItem'


const URGENCIAS      = ['Baja', 'Media', 'Alta']
const ESTADOS        = ['Para analisis', 'Para hacer OP', 'Autorizar', 'Para retirar', 'Retirado', 'Rechazado']
// Los grupos salen del catálogo de equipos (utils/equipos.js).
const GRUPOS = GRUPOS_PEDIDO
const ESTABLECIMIENTOS = ['Berdina', 'San Pablo']

const ITEM_INIT = { nombre_repuesto: '', cant: '', unidad: '', descripcion: '', urgencia: 'Media', grupo: 'Tractores', cc: '', estado: 'Pendiente' }

export default function AnalistaPedidos() {
  const navigate = useNavigate()
  const esComprador = useLocation().pathname === '/compras/comprador'
  // La misma pantalla es la del analista y la del comprador, así que el
  // permiso que pide es el de la etapa en la que está parada. Sin "Editar" se
  // mira pero no se toca: antes, con solo "Ver" en Comprador, el analista
  // entraba acá y podía mover el circuito (19/09/2026).
  const { puede } = usePermisos()
  const { user } = useAuth()
  const sinEditar = !puede(esComprador ? 'compras.comprador' : 'compras.analista', 'editar')
  const [pedidos, setPedidos] = useState([])
  const [form, setForm] = useState(ITEM_INIT)
  const [editPedidoId, setEditPedidoId] = useState(null)
  const [editItemId, setEditItemId] = useState(null)
  const [editSrc, setEditSrc] = useState(null)
  // El estado con el que se abrió el formulario: si era "Rechazado", el
  // analista lo puede devolver a "Para analisis" (25/09/2026).
  const [estadoOriginal, setEstadoOriginal] = useState(null)
  const reabrible = !esComprador && estadoOriginal === 'Rechazado'
  const [showModal, setShowModal] = useState(false)
  // Pedidos múltiples abiertos con el ojo: sus ítems se muestran debajo, en
  // la misma tabla.
  const [abiertos, setAbiertos] = useState(() => new Set())
  // A qué proveedor se le compró cada ítem, para mostrarlo al lado de la OP.
  const proveedorDeOP = useProveedorDeOP()
  const [selectedId, setSelectedId] = useState(null)
  // La pantalla abre sin filtrar, con todos los estados a la vista
  // (22/09/2026): ni el analista ni el comprador arrancan filtrados por su
  // etapa. El único filtro que sigue puesto solo es el de Gerencia, que mira
  // nada más lo que tiene para autorizar.
  const FILTROS_INIT = { nro: '', fecha: '', cc: '', repuesto: '', urgencia: '', grupo: '', solicita: '', estado: '', establecimiento: '' }
  const [filtros, setFiltros] = useState(FILTROS_INIT)
  const setF = (k, v) => setFiltros(f => ({ ...f, [k]: v }))
  // Cada filtro se saca con su propia cruz: la cruz que los limpiaba todos de
  // una se fue, que borraba de golpe lo que se estaba mirando.
  const hayFiltros = Object.values(filtros).some((v) => v !== '')

  // La carga vive adentro del efecto y `cargar()` solo pide una vuelta más:
  // así el que trae los datos es el efecto, que es quien puede cancelarse si
  // la pantalla se cierra antes de que contesten las dos APIs.
  const [recarga, setRecarga] = useState(0)
  const cargar = () => setRecarga(n => n + 1)

  useEffect(() => {
    let vigente = true
    ;(async () => {
      const [berdina, sanpablo] = await Promise.all([
        api.get('/berdina/pedidos').catch(() => []),
        api.get('/sanpablo/pedidos').catch(() => []),
      ])
      if (!vigente) return
      setPedidos([
        ...berdina.map(p => ({ ...p, _src: 'berdina' })),
        ...sanpablo.map(p => ({ ...p, _src: 'sanpablo' })),
      ])
    })()
    return () => { vigente = false }
  }, [recarga])

  const items = pedidos.flatMap(p =>
    (p.items || []).map(item => ({
      ...item,
      nro_pedido: p.nro_pedido,
      fecha: p.fecha,
      pedidoId: p._id,
      // El adjunto del pedido entero, si lo tiene (28/09/2026).
      archivoPedido: p.archivo,
      // El título del pedido de varios ítems (28/10/2026).
      tituloPedido: p.titulo,
      _src: p._src,
    }))
  )

  const lista = items.filter(item => {
    const normEstado = (item.estado === 'Pedido' || item.estado === 'En analisis' || item.estado === 'Para revision') ? 'Para analisis' : item.estado
    // El comprador ve todo desde que el taller lo carga (22/12/2026): antes
    // los ítems en análisis no le aparecían hasta que el analista los soltaba.
    if (filtros.nro && !fmtNro(item.nro_pedido, item._src, item.origen, item.servicio, item.reparacionAnual).includes(filtros.nro.toUpperCase())) return false
    if (filtros.fecha && item.fecha?.slice(0, 10) !== filtros.fecha) return false
    if (filtros.cc && !item.cc?.toLowerCase().includes(filtros.cc.toLowerCase())) return false
    if (filtros.repuesto && !item.nombre_repuesto?.toLowerCase().includes(filtros.repuesto.toLowerCase())) return false
    if (filtros.urgencia && item.urgencia !== filtros.urgencia) return false
    if (filtros.grupo && item.grupo !== filtros.grupo) return false
    if (filtros.solicita && !item.solicita?.toLowerCase().includes(filtros.solicita.toLowerCase())) return false
    // "Para analisis" muestra solo lo que está para analizar: antes dejaba
    // pasar también los "Para retirar", que tienen su propia opción.
    if (filtros.estado && normEstado !== filtros.estado) return false
    if (filtros.establecimiento && item._src !== filtros.establecimiento.toLowerCase().replace(' ', '')) return false
    return true
  })

  // Los adjuntos que se ven en una fila: los del ítem si es uno solo (el
  // general y el presupuesto de cada proveedor, 22/12/2026), el del pedido
  // entero si es la fila en negrita de un pedido de varios ítems.
  const adjuntosDeFila = (fila, unItem) =>
    unItem
      ? adjuntosDelItem(unItem)
      : fila._agrupado && fila._count > 1 && fila.archivoPedido?.url
        ? [{ archivo: fila.archivoPedido, etiqueta: 'Todo el pedido' }]
        : []

  const uniq = (arr) => [...new Set(arr.filter(v => v !== null && v !== undefined && v !== ''))]
  const colapsar = (vals) => vals.length === 0 ? '' : vals.length === 1 ? vals[0] : 'Varios'

  const listaAgrupada = Object.values(
    lista.reduce((acc, item) => {
      const k = `${item._src}-${item.nro_pedido}`
      if (!acc[k]) acc[k] = []
      acc[k].push(item)
      return acc
    }, {})
  ).map(items => ({
    _agrupado: true,
    _count: items.length,
    _items: items,
    _key: `${items[0]._src}-${items[0].nro_pedido}`,
    _src: items[0]._src,
    nro_pedido: items[0].nro_pedido,
    origen: items[0].origen,
    servicio: items[0].servicio,
    reparacionAnual: items[0].reparacionAnual,
    anioReparacion: items[0].anioReparacion,
    fecha: items[0].fecha,
    archivoPedido: items[0].archivoPedido,
    tituloPedido: items[0].tituloPedido,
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

  const abrirEditar = (item) => {
    setForm({
      nombre_repuesto: item.nombre_repuesto,
      cant: item.cant || '',
      unidad: item.unidad || '',
      descripcion: item.descripcion || '',
      urgencia: item.urgencia,
      grupo: item.grupo,
      cc: item.cc || '',
      estado: item.estado,
    })
    setEditPedidoId(item.pedidoId)
    setEditItemId(item._id)
    setEditSrc(item._src)
    setEstadoOriginal(item.estado)
    setShowModal(true)
  }

  const cerrar = () => { setForm(ITEM_INIT); setEditPedidoId(null); setEditItemId(null); setEditSrc(null); setEstadoOriginal(null); setShowModal(false) }

  const guardar = async (e) => {
    e.preventDefault()
    try {
      const { cant, ...rest } = form
      const reabre = reabrible && rest.estado === 'Para analisis'
      const payload = {
        ...rest,
        usuario: 'Analista',
        ...(cant !== '' && cant != null ? { cant: Number(cant) } : {}),
        ...(reabre ? { nota: 'Rechazo deshecho' } : {}),
      }
      const base = editSrc === 'berdina' ? '/berdina/pedidos' : '/sanpablo/pedidos'
      await api.put(`${base}/${editPedidoId}/items/${editItemId}`, payload)
      cargar()
      cerrar()
      Swal.fire({ icon: 'success', title: 'Guardado', timer: 1500, showConfirmButton: false })
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Error', text: err.message })
    }
  }

  const rechazar = async (item) => {
    const { value: motivo, isConfirmed } = await Swal.fire({
      title: '¿Rechazar repuesto?',
      html: `<div style="font-weight:600;margin-bottom:8px">${item.nombre_repuesto}</div>`,
      input: 'textarea',
      inputLabel: 'Motivo del rechazo',
      inputPlaceholder: 'Explicá el motivo...',
      showCancelButton: true,
      confirmButtonText: 'Rechazar',
      cancelButtonText: 'Cancelar',
      buttonsStyling: false,
      customClass: { confirmButton: 'btn btn-outline-danger me-2', cancelButton: 'btn btn-outline-secondary' },
      preConfirm: (val) => {
        if (!val?.trim()) { Swal.showValidationMessage('El motivo es obligatorio'); return false }
        return val.trim()
      },
    })
    if (!isConfirmed) return
    try {
      const base = item._src === 'berdina' ? '/berdina/pedidos' : '/sanpablo/pedidos'
      await api.put(`${base}/${item.pedidoId}/items/${item._id}`, {
        estado: 'Rechazado',
        usuario: esComprador ? 'Comprador' : 'Analista',
        nota: motivo,
      })
      cargar()
      Swal.fire({ icon: 'success', title: 'Rechazado', timer: 1500, showConfirmButton: false })
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Error', text: err.message })
    }
  }

  // Deshace el rechazo: el ítem vuelve a "Para analisis". El motivo queda en el
  // historial, junto al rechazo que se deshace.
  const volverAAnalisis = async (item) => {
    const { value: motivo, isConfirmed } = await Swal.fire({
      title: '¿Volver a análisis?',
      html: `<div style="font-weight:600;margin-bottom:8px">${item.nombre_repuesto}</div>
        <div style="font-size:14px;color:#64748b">El rechazo se deshace y el repuesto sigue el circuito normal.</div>`,
      input: 'textarea',
      inputLabel: 'Motivo (opcional)',
      inputPlaceholder: 'Por qué se vuelve a analizar...',
      showCancelButton: true,
      confirmButtonText: 'Volver a análisis',
      cancelButtonText: 'Cancelar',
      buttonsStyling: false,
      customClass: { confirmButton: 'btn btn-outline-primary me-2', cancelButton: 'btn btn-outline-secondary' },
    })
    if (!isConfirmed) return
    try {
      const base = item._src === 'berdina' ? '/berdina/pedidos' : '/sanpablo/pedidos'
      await api.put(`${base}/${item.pedidoId}/items/${item._id}`, {
        estado: 'Para analisis',
        usuario: 'Analista',
        nota: motivo?.trim() ? `Rechazo deshecho: ${motivo.trim()}` : 'Rechazo deshecho',
      })
      cargar()
      Swal.fire({ icon: 'success', title: 'Vuelve a análisis', timer: 1500, showConfirmButton: false })
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Error', text: err.message })
    }
  }

  // Exporta con exceljs, la unica libreria de Excel del proyecto. El formato
  // (titulo, fecha, encabezado verde y bordes) lo pone el helper compartido.
  const exportarExcel = async () => {
    await exportarPlanilla({
      titulo: "Pedidos — La Martina (Berdina + San Pablo)",
      columnas: [
        { titulo: "Taller", ancho: 14 },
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
        item._src === "berdina" ? "Berdina" : "San Pablo",
        fmtNro(item.nro_pedido, item._src, item.origen, item.servicio, item.reparacionAnual),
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
      hoja: "Pedidos",
      archivo: `Pedidos_Analista_${new Date().toISOString().slice(0, 10)}.xlsx`,
    });
  }


  // --- Apurar ---
  // La campana le reclama al que tiene la tarea pendiente. Se guarda en el
  // item y el back la borra sola cuando el pedido cambia de estado
  // (compras/apuro.js).
  const apurar = async (fila) => {
    // Solo los items que esperan a otro: en un pedido con estados mezclados
    // no tiene sentido apurar los que ya se resolvieron.
    const items = itemsDeLaFila(fila).filter((i) => sePuedeApurar(i.estado, puede, user?.rol))
    if (items.length === 0) return
    try {
      await Promise.all(
        items.map((item) => {
          const base = item._src === 'berdina' ? '/berdina/pedidos' : '/sanpablo/pedidos'
          return api.put(base + '/' + item.pedidoId + '/items/' + item._id, {
            apuro: { fecha: new Date().toISOString(), por: user?.nombre || 'Alguien' },
          })
        })
      )
      cargar()
      // Sin confirmación previa: se toca la campana y queda apurado. El aviso
      // va centrado, como el resto de los de Compras.
      Swal.fire({ icon: 'success', title: 'Pedido apurado', timer: 1500, showConfirmButton: false })
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Error', text: err.message })
    }
  }

  const celdaApuro = (fila) => {
    const apuro = apuroDeLaFila(fila)
    if (apuro) {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            Swal.fire({
              icon: 'info',
              title: 'Pedido apurado',
              text: (apuro.por || 'Alguien') + ' lo apuró el ' + cuando(apuro.fecha) + '.',
            })
          }}
          className="btn btn-link p-0 d-inline-flex align-items-center"
          style={{ color: '#ff0000' }}
          title={'Apurado por ' + (apuro.por || 'alguien') + ' el ' + cuando(apuro.fecha)}
        >
          <i className="bi bi-bell-fill" style={{ fontSize: '0.9rem' }}></i>
        </button>
      )
    }
    if (!sePuedeApurarFila(fila, puede, user?.rol)) return <Raya />
    return (
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); apurar(fila) }}
        className="btn btn-link p-0 d-inline-flex align-items-center"
        style={{ color: '#94a3b8' }}
        title="Apurar: avisarle al que lo tiene pendiente"
      >
        <i className="bi bi-bell" style={{ fontSize: '0.9rem' }}></i>
      </button>
    )
  }

  const verDetalle = (item) =>
    verDetallePedido({ titulo: `Pedido ${fmtNro(item.nro_pedido, item._src, item.origen, item.servicio, item.reparacionAnual)}${tipoPedido(item.servicio, item.reparacionAnual, item.anioReparacion)}`, items: item._items || [item] })

  const verMotivoRevision = async (item) => {
    try {
      const base = item._src === 'berdina' ? '/berdina/pedidos' : '/sanpablo/pedidos'
      const hist = await api.get(`${base}/${item.pedidoId}/items/${item._id}/historial`)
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

  const verMotivoRechazo = async (item) => {
    try {
      const base = item._src === 'berdina' ? '/berdina/pedidos' : '/sanpablo/pedidos'
      const hist = await api.get(`${base}/${item.pedidoId}/items/${item._id}/historial`)
      const rechazo = [...hist].reverse().find(h => h.estado === 'Rechazado' || h.estado === 'Cancelado')
      const fecha = rechazo?.fecha ? new Date(rechazo.fecha).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '—'
      // El analista puede deshacer un rechazo: el ítem vuelve a "Para analisis"
      // y sigue el circuito de siempre (25/09/2026). Solo lo rechazado; lo que
      // canceló el taller no.
      const puedeReabrir = !esComprador && item.estado === 'Rechazado'
      const { isDenied } = await Swal.fire({
        icon: 'error',
        title: 'Pedido rechazado',
        html: `<div style="text-align:left;font-size:14px">
          <div><strong>Repuesto:</strong> ${item.nombre_repuesto}</div>
          <div style="margin-top:6px"><strong>Rechazado por:</strong> ${rechazo?.usuario || '—'}</div>
          <div><strong>Fecha:</strong> ${fecha}</div>
          ${rechazo?.nota ? `<div style="margin-top:10px;padding:10px;background:#fff5f5;border-left:3px solid #dc3545;border-radius:2px"><strong>Motivo:</strong> ${rechazo.nota}</div>` : '<div style="margin-top:6px;color:#888">Sin motivo registrado</div>'}
        </div>`,
        confirmButtonText: 'Cerrar',
        showDenyButton: puedeReabrir,
        denyButtonText: 'Volver a análisis',
        buttonsStyling: false,
        customClass: {
          confirmButton: 'btn btn-outline-secondary',
          denyButton: `btn btn-outline-primary me-2${sinEditar ? ' disabled' : ''}`,
        },
        reverseButtons: true,
      })
      if (isDenied && !sinEditar) await volverAAnalisis(item)
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Error', text: err.message })
    }
  }

  const verMotivoRetirado = async (item) => {
    try {
      const base = item._src === 'berdina' ? '/berdina/pedidos' : '/sanpablo/pedidos'
      const hist = await api.get(`${base}/${item.pedidoId}/items/${item._id}/historial`)
      const retirado = [...hist].reverse().find(h => h.estado === 'Retirado')
      const fecha = retirado?.fecha ? new Date(retirado.fecha).toLocaleString('es-AR', { dateStyle: 'short' }) : '—'
      Swal.fire({
        icon: 'success',
        title: 'Retirado',
        html: `<div style="text-align:left;font-size:14px">
          <div><strong>Repuesto:</strong> ${item.nombre_repuesto}</div>
          <div style="margin-top:6px"><strong>Retirado por:</strong> ${retirado?.usuario || '—'}</div>
          <div><strong>Fecha:</strong> ${fecha}</div>
          ${retirado?.nota ? `<div style="margin-top:10px;padding:10px;background:#f0fff4;border-left:3px solid #198754;border-radius:2px"><strong>Observaciones:</strong> ${retirado.nota}</div>` : '<div style="margin-top:6px;color:#888">Sin observaciones</div>'}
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
      const base = item._src === 'berdina' ? '/berdina/pedidos' : '/sanpablo/pedidos'
      const hist = await api.get(`${base}/${item.pedidoId}/items/${item._id}/historial`)
      verHistorialPedido({
        titulo: `Historial · ${item.nombre_repuesto}`,
        secciones: [{ historial: conCreacion(hist, item) }],
      })
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Error', text: err.message })
    }
  }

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
    if (e === 'Retirado') return <span className="badge" style={{ backgroundColor: '#6f42c1' }}>Retirado</span>
    const color = { 'Para analisis': 'primary', 'Para hacer OP': 'info', Pendiente: 'secondary', 'En proceso': 'warning', 'Para retirar': 'success', Completado: 'success', Cancelado: 'danger', Rechazado: 'danger' }
    return <span className={`badge bg-${color[norm] || 'secondary'}`}>{norm}</span>
  }

  // Lo que viene de Reparaciones San Pablo (SP-R…) va en un verde más claro
  // que el de San Pablo, para distinguirlo de un vistazo.
  const badgeEstablecimiento = (src, origen) => {
    if (src === 'Varios') return varios()
    return (
      <span
        className="badge"
        style={{
          backgroundColor: src === 'berdina' ? BORDO : origen === 'reparaciones' ? '#16a34a' : '#166534',
          color: origen === 'reparaciones' && src !== 'berdina' ? '#052e16' : undefined,
          fontSize: '0.62rem',
          letterSpacing: 0.3,
        }}
      >
        {src === 'berdina' ? 'Berdina' : 'San Pablo'}
      </span>
    )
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
      {/* La urgencia crítica pinta la fila, y la fila elegida se marca con el
          fondo de edición del formato. Van en un bloque propio porque
          .tabla-informe pinta el fondo sobre los td y un style en el tr no le
          gana. */}
      <style>{`
        .tabla-informe.tabla-analista tbody tr.fila-critica > td { background-color: #fee2e2; }
        .tabla-informe.tabla-analista tbody tr.fila-critica:hover > td { background-color: #fca5a5; }
        .tabla-informe.tabla-analista tbody tr.fila-elegida > td { background-color: #e0f2fe; }
        .tabla-informe.tabla-analista thead th { font-weight: 700; }
      `}</style>

      {/* El ancho de la página lo fija el Container: encabezado, filtros y
          tabla comparten el mismo borde izquierdo y derecho. */}
      <Container
        fluid
        className="px-3 py-2 d-flex flex-column flex-grow-1"
        style={{ maxWidth: '1180px', width: '100%', margin: '0 auto', overflow: 'hidden' }}
      >
        {/* Encabezado. El volver está en el navbar de Compras, arriba. */}
        <div className="d-flex align-items-center gap-2 mb-2 flex-wrap" style={{ position: 'relative' }}>
          {/* Qué significan la S y la RA del número, al medio (16/12/2026). */}
          <ReferenciaMarcas style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)' }} />
          <span className="fw-bold" style={{ color: BORDO, fontSize: '1.05rem' }}>
            {esComprador ? 'Compras' : 'Pedidos'}
          </span>
          <span
            className="px-2 py-1 rounded-3"
            style={{ fontSize: '0.76rem', backgroundColor: BORDO_SUAVE, color: BORDO, fontWeight: 600 }}
          >
            {/* El chip cuenta lo que hay en la tabla. Antes nombraba la etapa
                ("Para análisis"), pero la pantalla ya no arranca filtrada por
                ella y el número era de todos los estados (22/09/2026). */}
            {filtros.estado || 'Todos los estados'} · {listaAMostrar.length}
          </span>

          {/* El comprador arma la orden; el analista analiza el ítem elegido. */}
          {esComprador ? (
            <Button
              size="sm"
              onClick={() => navigate('/compras/comprador/op')}
              disabled={sinEditar}
              title={sinEditar ? 'Sin permiso para editar' : 'Armar la orden de pago'}
              className="rounded-3 px-3 d-flex align-items-center gap-2 ms-auto"
              style={{ backgroundColor: BORDO, borderColor: BORDO, fontSize: '0.78rem', height: '30px', fontWeight: 600 }}
            >
              <i className="bi bi-receipt"></i>
              <span>Generar orden de pago</span>
            </Button>
          ) : (
            <Button
              size="sm"
              onClick={() => {
                const item = selectedId ? lista.find((i) => i._id === selectedId) : null
                navigate('/compras/analista/analizar', { state: item ? { item } : undefined })
              }}
              className="rounded-3 px-3 d-flex align-items-center gap-2 ms-auto"
              style={{ backgroundColor: '#3730a3', borderColor: '#3730a3', fontSize: '0.78rem', height: '30px', fontWeight: 600 }}
              title={selectedId ? 'Analizar el ítem elegido' : 'Sin ítem elegido: abre el análisis vacío'}
            >
              <i className="bi bi-clipboard-data-fill"></i>
              <span>Analizar</span>
            </Button>
          )}

          <Button
            size="sm"
            onClick={exportarExcel}
            disabled={listaAMostrar.length === 0}
            className="rounded-3 px-3 d-flex align-items-center gap-2"
            style={{ backgroundColor: '#15803d', borderColor: '#15803d', fontSize: '0.78rem', height: '30px', fontWeight: 600 }}
            title="Exportar a Excel"
          >
            <i className="bi bi-file-earmark-excel-fill"></i>
            <span>Excel</span>
          </Button>
        </div>

        {/* El comprador tiene que saber a partir de qué monto hay que pedir
            autorización a Gerencia. */}
        {esComprador && <UmbralAutorizacion />}

        {/* Filtros: los nueve en una sola fila, con el rótulo arriba del campo. */}
        <Card className="mb-3 p-2 shadow-sm border-0 rounded-3">
          <div className="d-flex align-items-end justify-content-center gap-2 flex-nowrap" style={{ overflowX: 'auto' }}>
            <FiltroTexto etiqueta="N°" ancho="72px" valor={filtros.nro} onChange={(v) => setF('nro', v)} placeholder="N°" />
            <FiltroTexto etiqueta="Fecha" ancho="130px" tipo="date" valor={filtros.fecha} onChange={(v) => setF('fecha', v)} />
            <FiltroTexto etiqueta="C.C." ancho="82px" valor={filtros.cc} onChange={(v) => setF('cc', v)} placeholder="C.C." />
            <FiltroTexto etiqueta="Repuesto" ancho="140px" valor={filtros.repuesto} onChange={(v) => setF('repuesto', v)} placeholder="Repuesto…" />
            <FiltroSelect etiqueta="Urgencia" ancho="104px" valor={filtros.urgencia} vacio="Todas" onChange={(v) => setF('urgencia', v)} opciones={URGENCIAS} />
            <FiltroSelect etiqueta="Grupo" ancho="120px" valor={filtros.grupo} vacio="Todos" onChange={(v) => setF('grupo', v)} opciones={GRUPOS} />
            <FiltroTexto etiqueta="Solicita" ancho="115px" valor={filtros.solicita} onChange={(v) => setF('solicita', v)} placeholder="Solicitante…" />
            <FiltroSelect etiqueta="Estado" ancho="150px" valor={filtros.estado} vacio="Todos" onChange={(v) => setF('estado', v)} opciones={ESTADOS} destacado />
            <FiltroSelect etiqueta="Taller" ancho="112px" valor={filtros.establecimiento} vacio="Todos" onChange={(v) => setF('establecimiento', v)} opciones={ESTABLECIMIENTOS} />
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
          <Table className="mb-0 tabla-informe tabla-compras tabla-analista" style={{ width: '100%', minWidth: '1120px' }}>
            <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
              <tr>
                <th style={thCentro}>Taller</th>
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
                <th style={thCentro}>Adjunto</th>
                <th style={thCentro}>Apuro</th>
                <th style={{ ...thCentro, width: 110 }}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {listaAMostrar.length === 0 ? (
                <tr>
                  <td colSpan={16} className="text-center text-muted py-4" style={td}>
                    {hayFiltros ? 'Ningún pedido coincide con los filtros' : 'No hay pedidos'}
                  </td>
                </tr>
              ) : (
                filasAMostrar.map((item) => {
                  const id = item._agrupado ? item._key : `sub-${item._id}`
                  const multiple = item._agrupado && item._count > 1
                  // El ítem que representa la fila cuando es uno solo: un
                  // pedido de un ítem o un ítem abierto con el ojo. Esas filas
                  // se eligen, se editan, se rechazan y se analizan.
                  const unItem = item._anidada ? item : item._count === 1 ? item._items[0] : null
                  const porItem = Boolean(unItem)
                  const elegida = porItem && selectedId === unItem._id
                  // Lo que está en análisis el comprador lo mira, pero
                  // editarlo o rechazarlo es del analista (22/12/2026).
                  const enAnalisis =
                    esComprador && porItem && ['Pedido', 'En analisis', 'Para revision', 'Para analisis'].includes(unItem.estado)
                  const bloqueado = sinEditar || enAnalisis
                  const motivoBloqueo = sinEditar ? 'Sin permiso para editar' : 'Todavía está en análisis'
                  const clickeableEstado =
                    item.estado === 'Autorizar' ||
                    item.estado === 'Para hacer OP' ||
                    item.estado === 'Rechazado' ||
                    item.estado === 'Cancelado' ||
                    item.estado === 'Para revision' ||
                    item.estado === 'Para retirar' ||
                    item.estado === 'Retirado'
                  return (
                    <tr
                      key={id}
                      className={`${item.urgencia === 'Crítica' ? 'fila-critica' : ''}${elegida ? ' fila-elegida' : ''}${item._anidada ? ' fila-anidada' : ' inicio-pedido'}`}
                      style={{ cursor: porItem ? 'pointer' : 'default' }}
                      onClick={() => {
                        if (porItem) setSelectedId(elegida ? null : unItem._id)
                      }}
                    >
                      <td style={tdCentro}>{badgeEstablecimiento(item._src, item.origen)}</td>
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
                        {/* El número abre el detalle del pedido: qué se pidió,
                            para qué equipo y con qué descripción. */}
                        {item._anidada ? (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); verDetalle(item) }}
                            className="btn btn-link p-0 align-baseline"
                            style={{
                              fontSize: 'inherit',
                              fontWeight: 700,
                              color: '#94a3b8',
                              textDecoration: 'underline',
                            }}
                            title="Ver el detalle del pedido"
                          >
                            ↳ <NumeroPedido texto={fmtNro(item.nro_pedido, item._src, item.origen, item.servicio, item.reparacionAnual)} />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); verDetalle(item) }}
                            className="btn btn-link p-0 align-baseline"
                            style={{
                              fontSize: 'inherit',
                              fontWeight: 700,
                              color: item._count > 1 ? COLOR_NRO_MULTIPLE : COLOR_NRO_SIMPLE,
                              textDecoration: 'underline',
                            }}
                            title="Ver el detalle del pedido"
                          >
                            <NumeroPedido texto={fmtNro(item.nro_pedido, item._src, item.origen, item.servicio, item.reparacionAnual)} />
                          </button>
                        )}
                        {item._agrupado && item._count > 1 && (
                          <OjoPedido abierto={abiertos.has(item._key)} onClick={() => alternarAbierto(item._key)} />
                        )}
                      </td>
                      <td style={tdCentro}>{item.fecha?.slice(0, 10).split('-').reverse().join('/')}</td>
                      <td style={tdCentro}>{item.cc === 'Varios' ? varios() : item.cc || <Raya />}</td>
                      <td style={td}>
                        {/* En un pedido de varios ítems, su título si lo tiene. */}
                        {item._agrupado && item._count > 1 && item.tituloPedido ? (
                          <span style={{ color: BORDO }}>{item.tituloPedido}</span>
                        ) : item.nombre_repuesto === 'Varios' ? varios() : item.nombre_repuesto}
                      </td>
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
                        style={{ ...tdCentro, cursor: clickeableEstado ? 'pointer' : undefined }}
                        onClick={(e) => {
                          e.stopPropagation()
                          if (item.estado === 'Autorizar' || item.estado === 'Para hacer OP') {
                            // Abre el análisis ya hecho para verlo; un pedido
                            // múltiple muestra todos sus ítems en ese estado.
                            navigate('/compras/analista/analizar', {
                              state: { item: unItem || item._items[0], esComprador },
                            })
                          } else if (item.estado === 'Rechazado' || item.estado === 'Cancelado') {
                            verMotivoRechazo(item._agrupado ? item._items[0] : item)
                          } else if (item.estado === 'Para revision') {
                            verMotivoRevision(item._agrupado ? item._items[0] : item)
                          } else if (item.estado === 'Para retirar' && item.oc && item.oc !== 'Varios') {
                            navigate(`/compras/op/${encodeURIComponent(item.oc)}`, { state: { retirar: idsARetirar(item) } })
                          } else if (item.estado === 'Para retirar') {
                            avisarSinOC(item)
                          } else if (item.estado === 'Retirado') {
                            verMotivoRetirado(item._agrupado ? item._items[0] : item)
                          }
                        }}
                      >
                        {badgeEstado(item.estado)}
                      </td>
                      <td style={tdCentro}><CeldaOP oc={item.oc} proveedor={proveedorDeOP(item)} /></td>
                      {/* El presupuesto que subió el analista o el taller. Acá
                          solo se mira: adjuntar es de ellos (tabla de Roles).
                          En la fila en negrita de un pedido de varios ítems
                          va el adjunto del pedido entero. */}
                      <td style={tdCentro} onClick={(e) => e.stopPropagation()}>
                        <CeldaAdjuntos lista={adjuntosDeFila(item, unItem)} titulo={`Adjuntos · ${item.nombre_repuesto}`} />
                      </td>
                      <td style={tdCentro} onClick={(e) => e.stopPropagation()}>{celdaApuro(item)}</td>
                      <td style={tdCentro} onClick={(e) => e.stopPropagation()}>
                        <div className="d-flex justify-content-center align-items-center" style={{ gap: '6px' }}>
                          <BotonAccion
                            icono="bi-clock-history"
                            titulo="Historial"
                            onClick={() => verHistorial(item._agrupado ? item._items[0] : item)}
                            deshabilitado={item._agrupado && item._count > 1}
                          />
                          {porItem && (
                            <BotonAccion
                              icono="bi-pencil"
                              titulo={bloqueado ? motivoBloqueo : 'Editar'}
                              variante="primary"
                              deshabilitado={bloqueado}
                              onClick={() => abrirEditar(unItem)}
                            />
                          )}
                          {porItem && (
                            <BotonAccion
                              icono="bi-x-lg"
                              titulo={bloqueado ? motivoBloqueo : 'Rechazar'}
                              variante="danger"
                              deshabilitado={bloqueado}
                              onClick={() => rechazar(unItem)}
                            />
                          )}
                          {item._count > 1 && (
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

      {/* Modal Editar ítem */}
      <Modal show={showModal} onHide={cerrar} centered contentClassName="border-0 shadow-lg rounded-4">
        <Modal.Header
          closeButton
          closeVariant="white"
          style={{
            backgroundColor: BORDO,
            color: '#fff',
            borderTopLeftRadius: '1rem',
            borderTopRightRadius: '1rem',
            borderBottom: '1px solid rgba(255,255,255,0.1)',
          }}
        >
          <Modal.Title className="fs-6 fw-bold d-flex align-items-center gap-2 text-white">
            <i className="bi bi-pencil-square" style={{ color: '#f59e0b' }}></i>
            <span>Editar ítem</span>
          </Modal.Title>
        </Modal.Header>
        <Form onSubmit={guardar}>
          <Modal.Body className="p-4">
            <Row className="g-3">
              <Col md={12}>
                <Form.Label className="fw-semibold text-dark small mb-1">
                  Nombre repuesto <span className="text-danger">*</span>
                </Form.Label>
                <Form.Control
                  className="rounded-3"
                  style={campo}
                  value={form.nombre_repuesto}
                  onChange={(e) => setForm({ ...form, nombre_repuesto: e.target.value })}
                  required
                />
              </Col>

              <Col md={4}>
                <Form.Label className="fw-semibold text-dark small mb-1">Cant.</Form.Label>
                <Form.Control
                  type="number"
                  min="1"
                  className="rounded-3"
                  style={campo}
                  value={form.cant}
                  onChange={(e) => setForm({ ...form, cant: e.target.value })}
                />
              </Col>

              <Col md={4}>
                <Form.Label className="fw-semibold text-dark small mb-1">
                  Unidad <span className="text-danger">*</span>
                </Form.Label>
                <Form.Control
                  className="rounded-3"
                  style={campo}
                  placeholder="Ej: un, kg, mts"
                  value={form.unidad}
                  onChange={(e) => setForm({ ...form, unidad: e.target.value })}
                  required
                />
              </Col>

              <Col md={4}>
                <Form.Label className="fw-semibold text-dark small mb-1">C.C.</Form.Label>
                <Form.Control
                  className="rounded-3"
                  style={campo}
                  value={form.cc}
                  onChange={(e) => setForm({ ...form, cc: e.target.value })}
                />
              </Col>

              <Col md={12}>
                <Form.Label className="fw-semibold text-dark small mb-1">Descripción</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={2}
                  className="rounded-3"
                  style={campo}
                  value={form.descripcion}
                  onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
                />
              </Col>

              <Col md={4}>
                <Form.Label className="fw-semibold text-dark small mb-1">
                  Grupo <span className="text-danger">*</span>
                </Form.Label>
                <Form.Select
                  className="rounded-3"
                  style={campo}
                  value={form.grupo}
                  onChange={(e) => setForm({ ...form, grupo: e.target.value })}
                >
                  {GRUPOS.map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </Form.Select>
              </Col>

              <Col md={4}>
                <Form.Label className="fw-semibold text-dark small mb-1">
                  Urgencia <span className="text-danger">*</span>
                </Form.Label>
                <Form.Select
                  className="rounded-3"
                  style={campo}
                  value={form.urgencia}
                  onChange={(e) => setForm({ ...form, urgencia: e.target.value })}
                >
                  {(form.urgencia === 'Crítica' ? [...URGENCIAS, 'Crítica'] : URGENCIAS).map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </Form.Select>
              </Col>

              {/* El estado no se edita a mano: lo mueve el circuito del pedido.
                  La excepción es el rechazado, que el analista puede devolver
                  a "Para analisis" para que siga el circuito normal. */}
              <Col md={4}>
                <Form.Label className="fw-semibold text-dark small mb-1">Estado</Form.Label>
                {reabrible ? (
                  <Form.Select
                    className="rounded-3"
                    style={campo}
                    value={form.estado}
                    onChange={(e) => setForm((f) => ({ ...f, estado: e.target.value }))}
                  >
                    <option value="Rechazado">Rechazado</option>
                    <option value="Para analisis">Para analisis</option>
                  </Form.Select>
                ) : (
                  <Form.Control
                    className="rounded-3"
                    style={{ ...campo, backgroundColor: '#f8f9fa', cursor: 'default' }}
                    value={form.estado === 'Pedido' ? 'Para analisis' : form.estado}
                    readOnly
                  />
                )}
              </Col>
            </Row>
          </Modal.Body>
          <Modal.Footer
            className="bg-light border-0 py-2 px-4"
            style={{ borderBottomLeftRadius: '1rem', borderBottomRightRadius: '1rem' }}
          >
            <Button
              variant="outline-secondary"
              size="sm"
              onClick={cerrar}
              className="rounded-3 px-3 py-1"
              style={{ fontSize: '0.84rem' }}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              type="submit"
              disabled={sinEditar}
              title={sinEditar ? 'Sin permiso para editar' : 'Guardar'}
              className="rounded-3 px-3 py-1 shadow-sm d-flex align-items-center gap-1"
              style={{ backgroundColor: '#15803d', borderColor: '#15803d', fontSize: '0.84rem', fontWeight: 600 }}
            >
              <i className="bi bi-check-lg"></i>
              <span>Guardar</span>
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>
    </div>
  )
}
