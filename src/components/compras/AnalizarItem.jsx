import { useState, useEffect, useRef } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { Container, Card, Table, Button, Form } from 'react-bootstrap'
import Swal from 'sweetalert2'
import { api } from '../../services/api'
import { subirArchivo, borrarArchivo } from '../../services/archivos'
import { BORDO, BORDO_SUAVE, th, thCentro, td, tdCentro } from './formato'
import { Raya, BotonAccion } from './estilos'
import { opcionesDePrecio, opcionMinima, opcionElegida } from './precioElegido'
import { useMontoAutorizacion } from './montoAutorizacion'
import { usePermisos } from '../../context/permisos'
import { fmtNro } from './nroPedido'
import NumeroPedido from './NumeroPedido'

// Los adjuntos guardados de los ítems a la vista, por ítem y campo.
const CAMPOS_ARCHIVO = ["archivo", "archivo1", "archivo2", "archivo3"]
const archivosDe = (items, enVista) => {
  const mapa = {}
  ;(items || []).filter(i => enVista(i)).forEach(i => {
    CAMPOS_ARCHIVO.forEach(c => { if (i[c]?.url) mapa[`${i._id}:${c}`] = i[c] })
  })
  return mapa
}

const esParaAnalisis = (e) => e === 'Para analisis' || e === 'En analisis' || e === 'Pedido' || e === 'Para revision'

// Un ítem que ya pasó el análisis (para autorizar, para hacer OP) no se vuelve
// a analizar: se abre para ver lo que cargó el analista, sin editar. Entonces
// se muestran los ítems del pedido que están en ese mismo estado.
const estadoVistoDe = (state) =>
  state?.item && !esParaAnalisis(state.item.estado) ? state.item.estado : null
const itemEnVista = (estadoVisto) => (i) =>
  estadoVisto ? i.estado === estadoVisto : esParaAnalisis(i.estado)
const NOMBRE_ESTADO = { Autorizar: 'Autorizar Gcia.' }

// Un análisis ya hecho se puede corregir mientras no haya orden de pago.
const ESTADOS_EDITABLES = ['Autorizar', 'Para hacer OP']

const fmtPrecio = (v) =>
  v === '' || v === null || v === undefined
    ? ''
    : new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 2 }).format(v)

// `elegido` vacío es "el más barato"; 1, 2 o 3, el presupuesto elegido a mano.
const FORM_ITEM_INIT = { stock: '', proveedor1: '', precio1: '', proveedor2: '', precio2: '', proveedor3: '', precio3: '', elegido: '', observaciones: '' }

// Lo que se borra al volver un ítem a análisis: todo lo que cargó el analista.
const ANALISIS_EN_BLANCO = {
  stock: null,
  proveedor1: null,
  precio1: null,
  proveedor2: null,
  precio2: null,
  proveedor3: null,
  precio3: null,
  elegido: null,
  observaciones: null,
}

// Lo que el analista carga de cada ítem, tal como queda guardado.
const formDelItem = (i) => ({
  stock:         i.stock      != null ? String(i.stock)   : '',
  proveedor1:    i.proveedor1 ?? '',
  precio1:       i.precio1    != null ? String(i.precio1) : '',
  proveedor2:    i.proveedor2 ?? '',
  precio2:       i.precio2    != null ? String(i.precio2) : '',
  proveedor3:    i.proveedor3 ?? '',
  precio3:       i.precio3    != null ? String(i.precio3) : '',
  elegido:       i.elegido    != null ? String(i.elegido) : '',
  observaciones: i.observaciones ?? '',
})

// Cada proveedor son dos columnas (el proveedor y su precio), y los tres
// bloques seguidos se leían corridos: una línea marcada donde arranca cada
// proveedor deja ver de una cuál precio es de quién. La línea va en index.css
// (`.col-proveedor`) y no acá: el borde de `.tabla-informe` lleva !important y
// le gana a cualquier borde inline.

// `soloVer` lo pone la ruta de los talleres (/compras/pedidos/analisis): el
// solicitante mira el análisis pero nunca lo procesa, aunque llegue sin ítem.
export default function AnalizarItem({ soloVer: soloVerProp = false }) {
  const navigate = useNavigate()
  const { state } = useLocation()
  // Sin "Editar" en Analista (tabla de Roles) el análisis se mira y no se
  // procesa, igual que cuando se entra desde los talleres.
  const { puede } = usePermisos()
  const soloVerForzado = soloVerProp || !puede('compras.analista', 'editar')
  const esComprador = !!state?.esComprador
  const estadoVisto = estadoVistoDe(state)
  const enVista = itemEnVista(estadoVisto)
  // El analista puede reabrir un análisis ya hecho para corregirlo; el
  // comprador y los talleres solo lo miran.
  const [editando, setEditando] = useState(false)
  // Desde este monto el pedido va a Gerencia; lo definen gerente y superadmin.
  const { monto: montoAutorizacion } = useMontoAutorizacion()
  const puedeEditar =
    Boolean(estadoVisto) && ESTADOS_EDITABLES.includes(estadoVisto) && !soloVerForzado && !esComprador
  const soloVer = soloVerForzado || esComprador || (Boolean(estadoVisto) && !editando)
  const dropdownRef = useRef(null)

  const [pedidos, setPedidos] = useState([])
  const [proveedores, setProveedores] = useState([])
  const [selectedKey, setSelectedKey] = useState(null)
  const [formsMap, setFormsMap] = useState({})
  const [focusMap, setFocusMap] = useState({})
  const [busqueda, setBusqueda] = useState('')
  const [showDropdown, setShowDropdown] = useState(false)
  // `${itemId}:${campo}` -> { url, nombre, publicId, tipo }, lo que quedó
  // guardado en el ítem. `campo` es archivo (el general) o archivo1-3 (el
  // presupuesto de cada proveedor, 22/12/2026).
  const [archivosMap, setArchivosMap] = useState({})
  const [subiendo, setSubiendo] = useState(null)
  // Ítems que el analista destildó para que no salgan todavía (26/09/2026).
  const [retenidos, setRetenidos] = useState(() => new Set())
  // Liberar parte de un ítem (26/09/2026): itemId -> cuántas unidades salen, y
  // qué pasa con las que no ({ accion: 'pendiente' | 'rechazar', motivo }).
  const [cantLiberar, setCantLiberar] = useState({})
  const [restoMap, setRestoMap] = useState({})

  useEffect(() => {
    const enVista = itemEnVista(estadoVistoDe(state))
    Promise.all([
      api.get('/berdina/pedidos').catch(() => []),
      api.get('/sanpablo/pedidos').catch(() => []),
      api.get('/proveedores').catch(() => []),
    ]).then(([berdina, sanpablo, provs]) => {
      const todos = [
        ...berdina.map(p => ({ ...p, _src: 'berdina' })),
        ...sanpablo.map(p => ({ ...p, _src: 'sanpablo' })),
      ].filter(p => (p.items || []).some(i => enVista(i)))
      setPedidos(todos)
      setProveedores(provs)

      const initForms = (pedido) => {
        const mapa = {}
        ;(pedido.items || []).filter(i => enVista(i)).forEach(i => {
          mapa[i._id] = formDelItem(i)
        })
        setFormsMap(mapa)
      }

      if (state?.item) {
        const key = `${state.item._src}-${state.item.nro_pedido}`
        setSelectedKey(key)
        setBusqueda(fmtNro(state.item.nro_pedido, state.item._src, state.item.origen, state.item.servicio, state.item.reparacionAnual))
        const pedido = todos.find(p => `${p._src}-${p.nro_pedido}` === key)
        if (pedido) {
          initForms(pedido)
          setArchivosMap(archivosDe(pedido.items, enVista))
        }
      }
    })
    // state no cambia mientras no se navegue: react-router devuelve la misma
    // location, así que ponerlo acá no dispara una recarga de más.
  }, [state])

  useEffect(() => {
    const handleClick = (e) => { if (dropdownRef.current && !dropdownRef.current.contains(e.target)) setShowDropdown(false) }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  const pedidosFiltrados = pedidos.filter(p =>
    fmtNro(p.nro_pedido, p._src, p.origen, p.servicio, p.reparacionAnual).toLowerCase().includes(busqueda.toLowerCase())
  )

  const esMultiple = (p) => (p.items || []).filter(i => enVista(i)).length > 1

  const pedidoSeleccionado = pedidos.find(p => `${p._src}-${p.nro_pedido}` === selectedKey)
  const itemsAMostrar = pedidoSeleccionado
    ? (pedidoSeleccionado.items || []).filter(i => enVista(i))
    : []

  // Un ítem no se procesa en blanco (22/09/2026): o tiene un precio cargado o
  // una observación que explique por qué no lo tiene (no se consigue, lo
  // cubre el stock, el proveedor todavía no contestó). Mientras falte alguno,
  // el botón de procesar queda deshabilitado.
  const itemSinCargar = (item) => {
    const form = formsMap[item._id] || FORM_ITEM_INIT
    return opcionesDePrecio(form).length === 0 && !form.observaciones.trim()
  }
  const itemsIncompletos = itemsAMostrar.filter(itemSinCargar)

  // Liberar de a partes (26/09/2026): en un pedido largo el analista no tiene
  // que esperar a tener todo. Procesa los ítems cargados y tildados, que pasan
  // al comprador (o a Gerencia), y el resto sigue en análisis dentro del mismo
  // pedido, con lo que ya se le cargó guardado. Al corregir un análisis ya
  // hecho no hay partes: se guardan todos los ítems a la vista.
  const liberaDeAPartes = !soloVer && !editando
  const itemsALiberar = liberaDeAPartes
    ? itemsAMostrar.filter(i => !itemSinCargar(i) && !retenidos.has(i._id))
    : itemsAMostrar
  const idsALiberar = new Set(itemsALiberar.map(i => i._id))
  const itemsEnEspera = itemsAMostrar.filter(i => !idsALiberar.has(i._id))

  const alternarRetenido = (itemId) =>
    setRetenidos(prev => {
      const siguiente = new Set(prev)
      if (siguiente.has(itemId)) siguiente.delete(itemId)
      else siguiente.add(itemId)
      return siguiente
    })

  // Lo que el pedido ya liberó en otras tandas (o, al corregir, los ítems que
  // están en otro estado). Cuenta para el umbral de Gerencia: el monto es el
  // del pedido entero, así partirlo no lo deja por debajo.
  const idsAMostrar = new Set(itemsAMostrar.map(i => i._id))
  const montoYaLiberado = (pedidoSeleccionado?.items || [])
    .filter(i => !idsAMostrar.has(i._id) && !esParaAnalisis(i.estado) && i.estado !== 'Rechazado')
    .reduce((acc, i) => acc + (opcionElegida(i)?.precio || 0) * (i.cant || 0), 0)

  // Cuántas unidades salen de cada ítem: todo lo pedido, salvo que el analista
  // baje la cantidad. Lo que no sale se separa en otro ítem del pedido (el
  // back, en /dividir), que queda en análisis o rechazado.
  const cantDe = (item) =>
    liberaDeAPartes && cantLiberar[item._id] !== undefined ? cantLiberar[item._id] : item.cant
  const esParcial = (item) => {
    const n = Number(cantDe(item))
    return typeof item.cant === 'number' && Number.isInteger(n) && n >= 1 && n < item.cant
  }
  const restoDe = (item) => restoMap[item._id] || { accion: 'pendiente', motivo: '' }
  const problemaDeCantidad = (item) => {
    const n = Number(cantDe(item))
    if (typeof item.cant !== 'number') return null
    if (!Number.isInteger(n) || n < 1 || n > item.cant) {
      return `${item.nombre_repuesto}: la cantidad a liberar va de 1 a ${item.cant}, en unidades enteras. Para no liberar nada, destildalo.`
    }
    if (esParcial(item) && restoDe(item).accion === 'rechazar' && !restoDe(item).motivo.trim()) {
      return `${item.nombre_repuesto}: escribí el motivo del rechazo de las ${item.cant - n} que no salen.`
    }
    return null
  }

  const calcularMontoTotal = () =>
    itemsALiberar.reduce((acc, item) => {
      // El monto que decide si va a autorizar sale del presupuesto elegido.
      const elegida = opcionElegida(formsMap[item._id] || FORM_ITEM_INIT)
      return acc + (elegida ? elegida.precio : 0) * (Number(cantDe(item)) || 0)
    }, 0)

  const elegirPedido = (p) => {
    const key = `${p._src}-${p.nro_pedido}`
    setSelectedKey(key)
    setBusqueda(fmtNro(p.nro_pedido, p._src, p.origen, p.servicio, p.reparacionAnual))
    setShowDropdown(false)
    setRetenidos(new Set())
    setCantLiberar({})
    setRestoMap({})
    setArchivosMap(archivosDe(p.items, enVista))
    const mapa = {}
    ;(p.items || []).filter(i => enVista(i)).forEach(i => {
      mapa[i._id] = formDelItem(i)
    })
    setFormsMap(mapa)
  }

  // Volver atrás un análisis, ítem por ítem (26/09/2026): el ítem vuelve a
  // "Para analisis" en blanco y sale de lo que ven Gerencia y el comprador. El
  // resto del pedido sigue donde estaba. Solo mientras no haya orden de pago;
  // el back lo controla también.
  //
  // Se borra lo cargado: si quedaba, al reabrir el pedido el ítem aparecía
  // analizado y tildado para liberar, y salía de nuevo sin querer. Lo que
  // tenía queda escrito en la nota del historial. El adjunto no se toca: puede
  // ser el que subió el taller al pedir.
  const resumenDelAnalisis = (item) => {
    const elegida = opcionElegida(item)
    const partes = []
    if (elegida) {
      partes.push(`${nombreProveedor(elegida.proveedor) || `Proveedor ${elegida.n}`} ${fmtPrecio(elegida.precio)}`)
    }
    if (item.observaciones) partes.push(`obs.: ${item.observaciones}`)
    return partes.length ? ` · tenía: ${partes.join(' · ')}` : ''
  }
  const puedeVolver = puedeEditar && !editando

  const volverAAnalisis = async (item) => {
    const { value: motivo, isConfirmed } = await Swal.fire({
      title: '¿Volver a análisis?',
      html: `<div style="font-weight:600;margin-bottom:8px">${item.nombre_repuesto}</div>
        <div style="font-size:14px;color:#64748b">Sale de ${NOMBRE_ESTADO[item.estado] || item.estado} y queda para analizar de nuevo, sin precios ni observaciones. Lo que tenía queda en el historial.</div>`,
      input: 'textarea',
      inputLabel: 'Motivo (opcional)',
      inputPlaceholder: 'Por qué se vuelve a analizar…',
      showCancelButton: true,
      confirmButtonText: 'Volver a análisis',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#b45309',
      cancelButtonColor: '#64748b',
    })
    if (!isConfirmed) return
    try {
      await api.put(`${rutaDelPedido()}/${pedidoSeleccionado._id}/items/${item._id}`, {
        estado: 'Para analisis',
        usuario: 'Analista',
        nota: `Análisis deshecho${motivo?.trim() ? `: ${motivo.trim()}` : ''}${resumenDelAnalisis(item)}`,
        ...ANALISIS_EN_BLANCO,
      })
      // Sale de la vista: acá se ven los ítems que siguen en el estado de antes.
      const quedan = itemsAMostrar.filter(i => i._id !== item._id)
      setPedidos(prev =>
        prev.map(p =>
          p._id !== pedidoSeleccionado._id
            ? p
            : {
                ...p,
                items: p.items.map(i =>
                  i._id === item._id ? { ...i, estado: 'Para analisis', ...ANALISIS_EN_BLANCO } : i
                ),
              }
        )
      )
      await Swal.fire({ icon: 'success', title: 'Vuelve a análisis', timer: 1400, showConfirmButton: false })
      if (quedan.length === 0) navigate(-1)
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Error', text: err.message })
    }
  }

  // Cancelar la edición descarta lo tocado: se vuelve a cargar lo guardado.
  const cancelarEdicion = () => {
    setEditando(false)
    if (pedidoSeleccionado) elegirPedido(pedidoSeleccionado)
  }

  // --- Adjuntos ---
  // El archivo se sube a Cloudinary (services/archivos.js) y en el ítem queda
  // guardada su URL, así se ve desde cualquier computadora. Se guarda en el
  // momento, sin esperar a procesar el análisis.
  const rutaDelPedido = () =>
    pedidoSeleccionado?._src === 'berdina' ? '/berdina/pedidos' : '/sanpablo/pedidos'

  // `campo` es "archivo" (el adjunto general, columna Adjunto) o archivo1-3,
  // el presupuesto de cada proveedor, que va debajo de su nombre (22/12/2026).
  const adjuntar = async (itemId, file, campo = 'archivo') => {
    if (!pedidoSeleccionado) return
    const clave = `${itemId}:${campo}`
    setSubiendo(clave)
    try {
      const archivo = await subirArchivo(file)
      await api.put(`${rutaDelPedido()}/${pedidoSeleccionado._id}/items/${itemId}`, { [campo]: archivo })
      setArchivosMap(m => ({ ...m, [clave]: archivo }))
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'No se pudo adjuntar', text: err.message, width: '300px' })
    } finally {
      setSubiendo(null)
    }
  }

  const quitarArchivo = async (itemId, campo = 'archivo') => {
    if (!pedidoSeleccionado) return
    const clave = `${itemId}:${campo}`
    const archivo = archivosMap[clave]
    try {
      // Primero se lo saca del ítem: si después falla el borrado en Cloudinary,
      // lo que queda es un archivo suelto y no un link roto en pantalla.
      await api.put(`${rutaDelPedido()}/${pedidoSeleccionado._id}/items/${itemId}`, { [campo]: null })
      setArchivosMap(m => {
        const resto = { ...m }
        delete resto[clave]
        return resto
      })
      await borrarArchivo(archivo || {})
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'No se pudo quitar el archivo', text: err.message, width: '300px' })
    }
  }

  // El link al archivo subido, con la cruz para sacarlo.
  const archivoSubido = (item, campo, archivo, ancho) => (
    <div className="d-flex align-items-center justify-content-center gap-1">
      <a
        href={archivo.url}
        target="_blank"
        rel="noreferrer"
        title={archivo.nombre || 'Ver el adjunto'}
        className="text-truncate"
        style={{ maxWidth: ancho, fontSize: 12 }}
      >
        <i className="bi bi-paperclip" /> {archivo.nombre || 'Ver'}
      </a>
      {!soloVer && (
        <button
          type="button"
          className="btn btn-sm btn-link text-danger p-0"
          style={{ lineHeight: 1 }}
          title="Quitar archivo"
          onClick={() => quitarArchivo(item._id, campo)}
        >
          <i className="bi bi-x-lg" />
        </button>
      )}
    </div>
  )

  const inputArchivo = (item, campo, deshabilitado) => (
    <input
      type="file"
      accept=".pdf,image/*,.xlsx,.xls,.csv,.doc,.docx"
      hidden
      disabled={deshabilitado}
      onChange={e => { const f = e.target.files?.[0]; if (f) adjuntar(item._id, f, campo); e.target.value = '' }}
    />
  )

  // El presupuesto de un proveedor, debajo de su nombre. Aparece cuando hay un
  // proveedor elegido (o un archivo ya subido); mirando sin editar, solo si
  // hay archivo.
  const archivoProveedor = (item, n) => {
    const campo = `archivo${n}`
    const archivo = archivosMap[`${item._id}:${campo}`]
    if (archivo) return <div className="mt-1">{archivoSubido(item, campo, archivo, 110)}</div>
    const form = formsMap[item._id] || FORM_ITEM_INIT
    if (soloVer || !form[`proveedor${n}`]) return null
    const estaSubiendo = subiendo === `${item._id}:${campo}`
    return (
      <div className="mt-1 text-center">
        <label
          className={`btn btn-link p-0 mb-0 text-decoration-none${estaSubiendo ? ' disabled' : ''}`}
          style={{ fontSize: 11, color: '#475569' }}
          title="Adjuntar el presupuesto de este proveedor"
        >
          {estaSubiendo ? (
            <>
              <span className="spinner-border spinner-border-sm me-1" role="status" /> Subiendo…
            </>
          ) : (
            <>
              <i className="bi bi-upload" /> Presupuesto
            </>
          )}
          {inputArchivo(item, campo, estaSubiendo)}
        </label>
      </div>
    )
  }

  const archivoCell = (item) => {
    const archivo = archivosMap[`${item._id}:archivo`]
    if (archivo) return archivoSubido(item, 'archivo', archivo, 80)
    const estaSubiendo = subiendo === `${item._id}:archivo`
    return (
      <label
        className={`btn btn-sm btn-outline-dark mb-0${soloVer || estaSubiendo ? ' disabled' : ''}`}
        style={{ fontSize: 12 }}
        title={soloVer ? 'Sin permiso para editar' : 'Adjuntar un PDF o una foto'}
      >
        {estaSubiendo ? (
          <>
            <span className="spinner-border spinner-border-sm me-1" role="status" /> Subiendo…
          </>
        ) : (
          <>
            <i className="bi bi-upload" /> Subir
          </>
        )}
        {inputArchivo(item, 'archivo', soloVer || estaSubiendo)}
      </label>
    )
  }

  const setF = (itemId, campo, valor) =>
    setFormsMap(m => ({ ...m, [itemId]: { ...(m[itemId] || FORM_ITEM_INIT), [campo]: valor } }))

  const setFoco = (itemId, campo, val) =>
    setFocusMap(m => ({ ...m, [`${itemId}_${campo}`]: val }))

  const getFoco = (itemId, campo) => !!focusMap[`${itemId}_${campo}`]

  const procesar = async () => {
    if (!pedidoSeleccionado || itemsALiberar.length === 0) return
    if (!liberaDeAPartes && itemsIncompletos.length) {
      Swal.fire({
        icon: 'warning',
        title: 'Falta cargar el análisis',
        html:
          'Cada ítem necesita un precio o una observación que explique por qué no lo tiene:<br/><b>' +
          itemsIncompletos.map(i => i.nombre_repuesto).join('</b>, <b>') + '</b>',
        confirmButtonColor: '#4a0812',
      })
      return
    }
    const problema = liberaDeAPartes ? itemsALiberar.map(problemaDeCantidad).find(Boolean) : null
    if (problema) {
      Swal.fire({ icon: 'warning', title: 'Revisá las cantidades', text: problema, confirmButtonColor: '#4a0812' })
      return
    }
    const partidos = liberaDeAPartes ? itemsALiberar.filter(esParcial) : []
    const monto = calcularMontoTotal()
    const montoPedido = monto + montoYaLiberado
    const nuevoEstado = montoPedido >= montoAutorizacion ? 'Autorizar' : 'Para hacer OP'
    // Al corregir un análisis el estado se recalcula con la misma regla: si
    // ahora supera el monto, vuelve a Gerencia para autorizar.
    const cambiaEstado = editando && nuevoEstado !== estadoVisto
    const parcial = itemsEnEspera.length > 0 || partidos.length > 0
    const result = await Swal.fire({
      title: editando
        ? '¿Guardar los cambios del análisis?'
        : itemsEnEspera.length > 0
          ? `¿Liberar ${itemsALiberar.length} de ${itemsAMostrar.length} ítems?`
          : '¿Procesar pedido?',
      html:
        `Monto ${parcial || montoYaLiberado ? 'de estos ítems' : 'total'}: <b>${fmtPrecio(monto)}</b>` +
        (montoYaLiberado
          ? `<br/>Con lo ya liberado, el pedido suma <b>${fmtPrecio(montoPedido)}</b>`
          : '') +
        `<br/>Estado → <b>${NOMBRE_ESTADO[nuevoEstado] || nuevoEstado}</b>` +
        (cambiaEstado ? '<br/><small style="color:#b45309">El pedido cambia de estado.</small>' : '') +
        partidos
          .map(i => {
            const n = Number(cantDe(i))
            const r = restoDe(i)
            return `<br/><small style="color:#b45309">${i.nombre_repuesto}: salen ${n} de ${i.cant}; ${
              i.cant - n
            } ${r.accion === 'rechazar' ? 'se rechazan' : 'siguen en análisis'}.</small>`
          })
          .join('') +
        (itemsEnEspera.length > 0
          ? `<br/><small style="color:#64748b">Siguen en análisis: ${itemsEnEspera
              .map(i => i.nombre_repuesto)
              .join(', ')}. Lo que ya les cargaste queda guardado.</small>`
          : ''),
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Procesar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#4a0812',
    })
    if (!result.isConfirmed) return
    try {
      const base = pedidoSeleccionado._src === 'berdina' ? '/berdina/pedidos' : '/sanpablo/pedidos'
      // Primero se separa lo que no sale: el ítem baja a la cantidad liberada y
      // el resto pasa a otro ítem del pedido. Uno por vez, que cada división
      // guarda el pedido entero.
      for (const item of partidos) {
        const r = restoDe(item)
        await api.put(`${base}/${pedidoSeleccionado._id}/items/${item._id}/dividir`, {
          cant: Number(cantDe(item)),
          resto: { accion: r.accion, motivo: r.motivo.trim() },
          usuario: 'Analista',
        })
      }
      await Promise.all(itemsAMostrar.map(item => {
        const form = formsMap[item._id] || FORM_ITEM_INIT
        // Vacío va como null y no como undefined: undefined no viaja en el
        // JSON, y al corregir un análisis un precio o proveedor borrado
        // quedaba con el valor viejo.
        const toNum = (v) => { const n = parseFloat(v); return isNaN(n) ? null : n }
        // Los que siguen en análisis guardan lo cargado sin cambiar de estado.
        const libera = idsALiberar.has(item._id)
        return api.put(`${base}/${pedidoSeleccionado._id}/items/${item._id}`, {
          ...(libera ? { estado: nuevoEstado, usuario: 'Analista' } : {}),
          // El historial tiene que distinguir la corrección del primer análisis.
          ...(libera && editando ? { nota: 'Análisis editado' } : {}),
          ...(libera && itemsEnEspera.length > 0 ? { nota: 'Liberado antes que el resto del pedido' } : {}),
          stock:      toNum(form.stock),
          proveedor1: form.proveedor1 || null,
          precio1:    toNum(form.precio1),
          proveedor2: form.proveedor2 || null,
          precio2:    toNum(form.precio2),
          proveedor3: form.proveedor3 || null,
          precio3:    toNum(form.precio3),
          elegido:    toNum(form.elegido),
          observaciones: form.observaciones?.trim() || null,
        })
      }))
      await Swal.fire({ icon: 'success', title: parcial ? 'Ítems liberados' : 'Procesado', timer: 1500, showConfirmButton: false })
      navigate(-1)
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Error', text: err.message })
    }
  }

  const precioInput = (item, campo) => {
    const form = formsMap[item._id] || FORM_ITEM_INIT
    const enFoco = getFoco(item._id, campo)
    return (
      <input
        type={enFoco ? 'number' : 'text'}
        min="0"
        className="form-control form-control-sm"
        style={{ fontSize: '0.8rem', height: '30px' }}
        value={enFoco ? form[campo] : fmtPrecio(form[campo])}
        onChange={e => setF(item._id, campo, e.target.value)}
        onFocus={() => setFoco(item._id, campo, true)}
        onBlur={() => setFoco(item._id, campo, false)}
        onKeyDown={e => { if (e.key === 'Enter') e.target.blur() }}
        placeholder="$"
        disabled={soloVer}
      />
    )
  }

  // La nota del analista sobre el ítem (22/09/2026): por qué eligió ese
  // presupuesto, qué le dijo el proveedor, lo que haga falta aclarar.
  // Arranca en una línea, como el resto de la fila, y se estira para abajo
  // —no para los costados, que se montaba sobre las columnas de al lado— así
  // la fila crece con él y la nota larga se lee entera sin desarmar la tabla.
  // El texto entero también se ve al pasar el mouse.
  const observacionesInput = (item) => {
    const form = formsMap[item._id] || FORM_ITEM_INIT
    return (
      <textarea
        rows={1}
        className="form-control form-control-sm"
        style={{ fontSize: '0.8rem', height: '30px', minHeight: '30px', width: '100%', resize: 'vertical' }}
        value={form.observaciones}
        onChange={e => setF(item._id, 'observaciones', e.target.value)}
        title={form.observaciones}
        disabled={soloVer}
      />
    )
  }

  const provSelect = (item, campo) => {
    const form = formsMap[item._id] || FORM_ITEM_INIT
    return (
      <select
        className={`form-select form-select-sm${form[campo] ? ' select-activo' : ''}`}
        style={form[campo] ? { backgroundImage: 'none' } : {}}
        value={form[campo]}
        onChange={e => setF(item._id, campo, e.target.value)}
        disabled={soloVer}
      >
        <option value="">—</option>
        {proveedores.map(p => <option key={p._id} value={p._id}>{p.razonsocial}</option>)}
      </select>
    )
  }

  // En el resumen, el proveedor con el que se cuenta cada ítem. Por defecto el
  // más barato; el analista puede elegir cualquiera que tenga precio. Elegir
  // el más barato lo deja en automático, así sigue al mínimo si cambian los
  // precios.
  const nombreProveedor = (id) => proveedores.find((p) => p._id === id)?.razonsocial || ''
  const selectorProveedor = (item, opciones, elegida) => {
    if (!elegida) return <Raya />
    const etiqueta = (o) => nombreProveedor(o.proveedor) || `Proveedor ${o.n}`
    if (soloVer) {
      return (
        <span>
          {etiqueta(elegida)}
          {!elegida.esMinima && (
            <span className="text-muted" style={{ fontSize: '0.66rem' }}> · elegido, no es el más bajo</span>
          )}
        </span>
      )
    }
    const minima = opcionMinima(opciones)
    return (
      <select
        className="form-select form-select-sm"
        style={{ fontSize: '0.74rem', minWidth: 180 }}
        value={String(elegida.n)}
        onChange={(e) => setF(item._id, 'elegido', Number(e.target.value) === minima.n ? '' : e.target.value)}
      >
        {opciones.map((o) => (
          <option key={o.n} value={o.n}>
            {etiqueta(o)} — {fmtPrecio(o.precio)}
            {o.n === minima.n ? ' (más bajo)' : ''}
          </option>
        ))}
      </select>
    )
  }

  // La cantidad en el resumen: al liberar, se puede bajar. Si sale menos de lo
  // pedido, se elige qué pasa con el resto: sigue en análisis (otro ítem, en
  // blanco) o se rechaza con motivo.
  const celdaCantidad = (item, espera) => {
    const editable = liberaDeAPartes && !espera && typeof item.cant === 'number' && item.cant > 1
    if (!editable) return item.cant || <Raya />
    const n = cantDe(item)
    const resto = restoDe(item)
    const queda = item.cant - Number(n)
    const setResto = (campo, valor) =>
      setRestoMap((m) => ({ ...m, [item._id]: { ...restoDe(item), [campo]: valor } }))
    return (
      <div className="d-flex flex-column align-items-center gap-1">
        <div className="d-flex align-items-center gap-1">
          <Form.Control
            type="number"
            min="1"
            max={item.cant}
            step="1"
            size="sm"
            className="rounded-3"
            style={{ width: 64, fontSize: '0.78rem', height: '28px' }}
            value={n ?? ''}
            onChange={(e) => setCantLiberar((m) => ({ ...m, [item._id]: e.target.value }))}
            title="Cuántas unidades salen ahora"
          />
          <span className="text-muted" style={{ fontSize: '0.7rem', whiteSpace: 'nowrap' }}>
            de {item.cant}
          </span>
        </div>
        {esParcial(item) && (
          <>
            <Form.Select
              size="sm"
              className="rounded-3"
              style={{ minWidth: 150, fontSize: '0.74rem', height: '28px' }}
              value={resto.accion}
              onChange={(e) => setResto('accion', e.target.value)}
            >
              <option value="pendiente">Dejar {queda} en análisis</option>
              <option value="rechazar">Rechazar {queda}</option>
            </Form.Select>
            {resto.accion === 'rechazar' && (
              <Form.Control
                size="sm"
                className="rounded-3"
                style={{ minWidth: 150, fontSize: '0.74rem', height: '28px' }}
                value={resto.motivo}
                onChange={(e) => setResto('motivo', e.target.value)}
                placeholder="Motivo del rechazo…"
              />
            )}
          </>
        )}
      </div>
    )
  }

  const fecha = pedidoSeleccionado?.fecha?.slice(0, 10).split('-').reverse().join('/') || '—'

  // Las celdas de la tabla de carga van alineadas arriba: al estirar una
  // observación la fila se hace alta y, centrados, los campos de al lado
  // quedaban flotando en el medio. El texto suelto lleva un poco más de aire
  // arriba para quedar a la misma altura que el texto de los campos.
  const tdCarga = { ...td, padding: '4px 5px', verticalAlign: 'top' }
  const tdCargaCentro = { ...tdCarga, textAlign: 'center' }
  const tdCargaTexto = { ...tdCarga, padding: '9px 5px 4px' }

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
      <Container
        fluid
        className="px-3 py-2 d-flex flex-column flex-grow-1"
        style={{ maxWidth: '1280px', width: '100%', margin: '0 auto', overflowY: 'auto' }}
      >
        {/* Encabezado. El volver está en el navbar de Compras, arriba. */}
        <div className="d-flex align-items-center gap-2 mb-3 flex-wrap flex-shrink-0">
          <span className="fw-bold" style={{ color: BORDO, fontSize: '1.05rem' }}>
            {editando ? 'Editar análisis' : soloVer ? 'Análisis del pedido' : 'Analizar ítem'}
          </span>
          <span
            className="px-2 py-1 rounded-3"
            style={{ fontSize: '0.76rem', backgroundColor: BORDO_SUAVE, color: BORDO, fontWeight: 600 }}
          >
            precios sin IVA
          </span>
          {estadoVisto && (
            <span className="badge" style={{ backgroundColor: '#8b2035', fontSize: '0.72rem' }}>
              {NOMBRE_ESTADO[estadoVisto] || estadoVisto}
            </span>
          )}

          {/* Solo el analista procesa. Un análisis ya hecho se abre para verlo
              y, mientras no haya orden de pago, se puede reabrir y corregir. */}
          {puedeEditar && !editando && (
            <Button
              size="sm"
              disabled={itemsAMostrar.length === 0}
              onClick={() => setEditando(true)}
              className="rounded-3 px-3 d-flex align-items-center gap-2 ms-auto"
              style={{ backgroundColor: '#b45309', borderColor: '#b45309', fontSize: '0.78rem', height: '30px', fontWeight: 600 }}
            >
              <i className="bi bi-pencil-square"></i>
              <span>Editar análisis</span>
            </Button>
          )}
          {editando && (
            <Button
              size="sm"
              variant="outline-secondary"
              onClick={cancelarEdicion}
              className="rounded-3 px-3 ms-auto"
              style={{ fontSize: '0.78rem', height: '30px' }}
            >
              Cancelar
            </Button>
          )}
          {/* Por qué el botón está en gris: qué ítems quedaron sin cargar. El
              aviso va a la vista y no solo en el title, que un botón
              deshabilitado no llega a mostrar. */}
          {editando && itemsIncompletos.length > 0 && (
            <span
              className="px-2 py-1 rounded-3"
              style={{ fontSize: '0.72rem', backgroundColor: '#fef3c7', color: '#b45309', fontWeight: 600 }}
              title={itemsIncompletos.map(i => i.nombre_repuesto).join(', ')}
            >
              <i className="bi bi-exclamation-triangle me-1" />
              {itemsIncompletos.length === 1
                ? 'Falta un precio o una observación en 1 ítem'
                : `Falta un precio o una observación en ${itemsIncompletos.length} ítems`}
            </span>
          )}
          {/* Liberando de a partes, los que no salen no traban el botón: se
              avisa cuántos quedan en análisis. */}
          {liberaDeAPartes && itemsEnEspera.length > 0 && (
            <span
              className="px-2 py-1 rounded-3 ms-auto"
              style={{ fontSize: '0.72rem', backgroundColor: '#fef3c7', color: '#b45309', fontWeight: 600 }}
              title={itemsEnEspera.map(i => i.nombre_repuesto).join(', ')}
            >
              <i className="bi bi-hourglass-split me-1" />
              {itemsEnEspera.length === 1
                ? '1 ítem sigue en análisis'
                : `${itemsEnEspera.length} ítems siguen en análisis`}
            </span>
          )}
          {!soloVer && (
            <Button
              size="sm"
              disabled={
                itemsALiberar.length === 0 || (editando && itemsIncompletos.length > 0)
              }
              onClick={procesar}
              className={`rounded-3 px-3 d-flex align-items-center gap-2${
                editando || itemsEnEspera.length > 0 ? '' : ' ms-auto'
              }`}
              style={{ backgroundColor: '#15803d', borderColor: '#15803d', fontSize: '0.78rem', height: '30px', fontWeight: 600 }}
              title={
                itemsALiberar.length === 0 && !editando
                  ? 'Cargá un precio o una observación en algún ítem y dejalo tildado'
                  : undefined
              }
            >
              <i className="bi bi-check-lg"></i>
              <span>
                {editando
                  ? 'Guardar cambios'
                  : itemsEnEspera.length > 0 && itemsALiberar.length > 0
                    ? `Procesar ${itemsALiberar.length} de ${itemsAMostrar.length}`
                    : 'Procesar'}
              </span>
            </Button>
          )}
        </div>

        {/* Buscador del pedido a analizar */}
        <Card className="mb-3 p-2 shadow-sm border-0 rounded-3 flex-shrink-0">
          <div ref={dropdownRef} className="d-flex flex-column" style={{ position: 'relative', width: '220px' }}>
            <span className="fw-bold text-dark mb-1" style={{ fontSize: '0.72rem' }}>
              N° Pedido
            </span>
            <Form.Control
              className={`rounded-3 ${selectedKey ? 'fw-bold filtro-activo' : ''}`}
              style={{
                fontSize: '0.82rem',
                height: '32px',
                padding: '3px 8px',
                color: selectedKey ? '#dc2626' : '#1e293b',
                fontWeight: selectedKey ? '700' : 'normal',
              }}
              value={busqueda}
              onChange={(e) => {
                setBusqueda(e.target.value)
                setShowDropdown(true)
              }}
              onFocus={() => {
                setBusqueda('')
                setShowDropdown(true)
              }}
              onBlur={() => {
                if (pedidoSeleccionado) setBusqueda(fmtNro(pedidoSeleccionado.nro_pedido, pedidoSeleccionado._src, pedidoSeleccionado.origen, pedidoSeleccionado.servicio, pedidoSeleccionado.reparacionAnual))
              }}
              placeholder="Buscar pedido…"
              autoComplete="off"
            />

            {showDropdown && pedidosFiltrados.length > 0 && (
              <div
                className="shadow-lg"
                style={{
                  position: 'absolute',
                  top: '100%',
                  left: 0,
                  zIndex: 100,
                  backgroundColor: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '12px',
                  width: 220,
                  maxHeight: 240,
                  overflowY: 'auto',
                }}
              >
                {pedidosFiltrados.map((p) => {
                  const key = `${p._src}-${p.nro_pedido}`
                  const multiple = esMultiple(p)
                  const elegido = key === selectedKey
                  return (
                    <div
                      key={key}
                      onMouseDown={() => elegirPedido(p)}
                      style={{
                        padding: '6px 12px',
                        cursor: 'pointer',
                        fontSize: '0.85rem',
                        fontWeight: multiple ? 700 : 500,
                        color: elegido ? BORDO : '#334155',
                        backgroundColor: elegido ? BORDO_SUAVE : 'transparent',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.backgroundColor = BORDO_SUAVE
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = elegido ? BORDO_SUAVE : 'transparent'
                      }}
                    >
                      <NumeroPedido texto={fmtNro(p.nro_pedido, p._src, p.origen, p.servicio, p.reparacionAnual)} />
                      {multiple && (
                        <span className="ms-1 text-muted" style={{ fontSize: '0.72rem', fontWeight: 400 }}>
                          ({(p.items || []).filter((i) => enVista(i)).length} ítems)
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </Card>

        {/* Carga de los tres presupuestos */}
        <div
          className="shadow-sm rounded-3 bg-white mb-3 flex-shrink-0"
          style={{ maxWidth: '100%', overflowX: 'auto', border: '1px solid #cbd5e1' }}
        >
          <Table className="mb-0 tabla-informe tabla-compras" style={{ tableLayout: 'fixed', width: '100%' }}>
            <colgroup>
              {liberaDeAPartes && <col style={{ width: '4%' }} />}
              <col style={{ width: '5%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '4%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: liberaDeAPartes || puedeVolver ? '14%' : '18%' }} />
              <col style={{ width: '11%' }} />
              {puedeVolver && <col style={{ width: '4%' }} />}
            </colgroup>
            <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
              <tr>
                {liberaDeAPartes && (
                  <th style={thCentro} title="Los tildados salen al procesar; el resto sigue en análisis">
                    Liberar
                  </th>
                )}
                <th style={thCentro}>Fecha</th>
                <th style={th}>Repuesto</th>
                <th style={thCentro}>Stock</th>
                <th style={thCentro}>Proveedor 1</th>
                <th style={thCentro}>Precio 1</th>
                <th className="col-proveedor" style={thCentro}>Proveedor 2</th>
                <th style={thCentro}>Precio 2</th>
                <th className="col-proveedor" style={thCentro}>Proveedor 3</th>
                <th style={thCentro}>Precio 3</th>
                <th style={thCentro}>Observaciones</th>
                <th style={thCentro} title="El adjunto general; el presupuesto de cada proveedor va debajo de su nombre">Adjunto</th>
                {puedeVolver && (
                  <th style={thCentro} title="Volver el ítem a análisis">
                    Volver
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {itemsAMostrar.length === 0 ? (
                <tr>
                  <td colSpan={liberaDeAPartes || puedeVolver ? 12 : 11} className="text-center text-muted py-4" style={td}>
                    {selectedKey ? 'Este pedido no tiene ítems para analizar' : 'Elegí un pedido para empezar'}
                  </td>
                </tr>
              ) : (
                itemsAMostrar.map((item) => (
                  <tr key={item._id}>
                    {/* Tildado por defecto: sale en cuanto tiene un precio o una
                        observación. Destildarlo lo guarda para una tanda
                        siguiente. */}
                    {liberaDeAPartes && (
                      <td style={{ ...tdCargaCentro, paddingTop: '9px' }}>
                        <Form.Check
                          type="checkbox"
                          className="d-inline-block m-0"
                          checked={idsALiberar.has(item._id)}
                          disabled={itemSinCargar(item)}
                          onChange={() => alternarRetenido(item._id)}
                          title={
                            itemSinCargar(item)
                              ? 'Falta un precio o una observación'
                              : idsALiberar.has(item._id)
                                ? 'Sale al procesar'
                                : 'Sigue en análisis'
                          }
                        />
                      </td>
                    )}
                    <td style={{ ...tdCargaTexto, textAlign: 'center' }}>{fecha}</td>
                    <td style={{ ...tdCargaTexto, fontWeight: 500 }}>{item.nombre_repuesto}</td>
                    <td style={tdCarga}>
                      <Form.Control
                        type="number"
                        min="0"
                        size="sm"
                        className="rounded-3"
                        style={{ fontSize: '0.8rem', height: '30px' }}
                        value={(formsMap[item._id] || FORM_ITEM_INIT).stock}
                        onChange={(e) => setF(item._id, 'stock', e.target.value)}
                        placeholder="0"
                        disabled={soloVer}
                      />
                    </td>
                    <td style={tdCarga}>{provSelect(item, 'proveedor1')}{archivoProveedor(item, 1)}</td>
                    <td style={tdCarga}>{precioInput(item, 'precio1')}</td>
                    <td className="col-proveedor" style={tdCarga}>{provSelect(item, 'proveedor2')}{archivoProveedor(item, 2)}</td>
                    <td style={tdCarga}>{precioInput(item, 'precio2')}</td>
                    <td className="col-proveedor" style={tdCarga}>{provSelect(item, 'proveedor3')}{archivoProveedor(item, 3)}</td>
                    <td style={tdCarga}>{precioInput(item, 'precio3')}</td>
                    <td style={tdCarga}>{observacionesInput(item)}</td>
                    <td style={tdCargaCentro}>{archivoCell(item)}</td>
                    {puedeVolver && (
                      <td style={tdCargaCentro}>
                        <div className="d-flex justify-content-center">
                          <BotonAccion
                            icono="bi-arrow-counterclockwise"
                            titulo="Volver este ítem a análisis"
                            variante="warning"
                            onClick={() => volverAAnalisis(item)}
                          />
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        </div>

        {/* Resumen: qué sale el pedido con el presupuesto que vale para cada
            ítem (el más barato, salvo que se elija otro). */}
        {itemsAMostrar.length > 0 &&
          (() => {
            const filas = itemsAMostrar.map((item) => {
              const form = formsMap[item._id] || FORM_ITEM_INIT
              const opciones = opcionesDePrecio(form)
              const elegida = opcionElegida(form)
              const cant = Number(cantDe(item)) || 0
              const total = elegida ? elegida.precio * cant : null
              return { item, opciones, elegida, cant, total, espera: !idsALiberar.has(item._id) }
            })
            // El total es lo que sale ahora; lo que sigue en análisis se ve
            // atenuado y no suma.
            const sumaTotal = filas.reduce((acc, r) => acc + (r.espera ? 0 : r.total || 0), 0)

            return (
              <div className="d-flex flex-column align-items-center flex-shrink-0 pb-3">
                <div className="fw-bold mb-2" style={{ color: BORDO, fontSize: '0.9rem' }}>
                  Resumen
                </div>

                <div
                  className="shadow-sm rounded-3 bg-white"
                  style={{ width: '820px', maxWidth: '100%', overflowX: 'auto', border: '1px solid #cbd5e1' }}
                >
                  <Table className="mb-0 tabla-informe tabla-compras" style={{ width: '100%' }}>
                    <thead>
                      <tr>
                        <th style={thCentro}>Fecha</th>
                        <th style={th}>Repuesto</th>
                        <th style={thCentro}>Cant.</th>
                        <th style={th}>Proveedor</th>
                        <th style={thCentro}>Precio unit.</th>
                        <th style={thCentro}>Precio total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filas.map(({ item, opciones, elegida, total, espera }) => (
                        <tr key={item._id} style={espera ? { opacity: 0.5 } : undefined}>
                          <td style={tdCentro}>{fecha}</td>
                          <td style={{ ...td, fontWeight: 500 }}>
                            {item.nombre_repuesto}
                            {espera && (
                              <span className="ms-1" style={{ fontSize: '0.66rem', color: '#b45309', fontWeight: 600 }}>
                                · sigue en análisis
                              </span>
                            )}
                          </td>
                          <td style={{ ...tdCentro, padding: '2px 5px' }}>{celdaCantidad(item, espera)}</td>
                          <td style={{ ...td, padding: '2px 5px' }}>{selectorProveedor(item, opciones, elegida)}</td>
                          <td style={tdCentro}>{elegida ? fmtPrecio(elegida.precio) : <Raya />}</td>
                          <td style={{ ...tdCentro, fontWeight: 600 }}>
                            {total !== null ? fmtPrecio(total) : <Raya />}
                          </td>
                        </tr>
                      ))}

                      {/* La fila de total va con la clase fila-total, si no el
                          hover le gana al fondo. */}
                      <tr className="fila-total">
                        <td style={{ ...td, fontWeight: 700, color: BORDO }}>TOTAL</td>
                        <td style={td} />
                        <td style={td} />
                        <td style={td} />
                        <td style={td} />
                        <td style={{ ...tdCentro, fontWeight: 700, color: BORDO }}>{fmtPrecio(sumaTotal)}</td>
                      </tr>
                    </tbody>
                  </Table>
                </div>

                <div className="mt-2 text-center" style={{ fontSize: '0.82rem', color: '#64748b' }}>
                  Total del pedido{' '}
                  <span className="fw-bold" style={{ color: BORDO }}>
                    {pedidoSeleccionado ? <NumeroPedido texto={fmtNro(pedidoSeleccionado.nro_pedido, pedidoSeleccionado._src, pedidoSeleccionado.origen, pedidoSeleccionado.servicio, pedidoSeleccionado.reparacionAnual)} /> : ''}
                  </span>
                  {filas.some((f) => f.elegida && !f.elegida.esMinima)
                    ? ', con proveedores elegidos a mano'
                    : ', con el precio más bajo de cada ítem'}
                </div>
                {/* Lo que el pedido ya liberó en tandas anteriores cuenta para
                    el umbral de Gerencia. */}
                {montoYaLiberado > 0 && (
                  <div className="text-center" style={{ fontSize: '0.78rem', color: '#64748b' }}>
                    Ya liberado de este pedido: <b>{fmtPrecio(montoYaLiberado)}</b> · con esto suma{' '}
                    <b style={{ color: BORDO }}>{fmtPrecio(montoYaLiberado + sumaTotal)}</b>
                  </div>
                )}
              </div>
            )
          })()}
      </Container>
    </div>
  )
}
