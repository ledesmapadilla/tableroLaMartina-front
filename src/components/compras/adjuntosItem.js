import Swal from 'sweetalert2'
import { BORDO } from './formato'
import { api } from '../../services/api'

/**
 * Los adjuntos de un ítem de pedido (22/12/2026).
 *
 * `archivo` es el adjunto general: el que sube el taller al pedir, o el
 * presupuesto que subía el analista antes de que hubiera uno por proveedor.
 * `archivo1`, `archivo2` y `archivo3` son los presupuestos de cada proveedor,
 * los que el analista adjunta al lado de cada precio.
 *
 * `nombreProveedor(id)` da la razón social. Las tablas que no tienen la lista
 * de proveedores no la pasan: el cartel la pide recién al abrirse.
 */
export const adjuntosDelItem = (item, nombreProveedor = () => '') => {
  if (!item) return []
  const lista = []
  if (item.archivo?.url) lista.push({ archivo: item.archivo, etiqueta: 'Adjunto' })
  ;[1, 2, 3].forEach((n) => {
    const archivo = item[`archivo${n}`]
    if (!archivo?.url) return
    const proveedor = nombreProveedor(item[`proveedor${n}`]) || `proveedor ${n}`
    lista.push({ archivo, etiqueta: `Presupuesto de ${proveedor}`, n, proveedorId: item[`proveedor${n}`] || null })
  })
  return lista
}

const escaparHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

// La lista de proveedores, una sola vez por sesión de la pantalla y solo si
// hace falta nombrar a alguno.
let proveedoresPedidos = null
const nombresDeProveedores = () => {
  if (!proveedoresPedidos) {
    proveedoresPedidos = api
      .get('/proveedores')
      .then((provs) => new Map((provs || []).map((p) => [p._id, p.razonsocial])))
      .catch(() => {
        proveedoresPedidos = null
        return new Map()
      })
  }
  return proveedoresPedidos
}

/** El cartel con todos los adjuntos, para cuando hay más de uno. */
export const verListaAdjuntos = async (listaOriginal, titulo = 'Adjuntos') => {
  let lista = listaOriginal
  if (lista.some((a) => a.proveedorId && /proveedor \d$/.test(a.etiqueta))) {
    const nombres = await nombresDeProveedores()
    lista = lista.map((a) =>
      a.proveedorId && nombres.get(a.proveedorId)
        ? { ...a, etiqueta: a.etiqueta.replace(/proveedor \d$/, nombres.get(a.proveedorId)) }
        : a
    )
  }
  return Swal.fire({
    title: titulo,
    html: lista
      .map(
        (a) => `<a href="${a.archivo.url}" target="_blank" rel="noreferrer"
          style="display:block;padding:10px 12px;margin-bottom:8px;border:1px solid #e2e8f0;
                 border-radius:10px;text-align:left;text-decoration:none;color:${BORDO};font-weight:600">
          <i class="bi bi-paperclip"></i> ${escaparHtml(a.etiqueta)}
          <div style="font-size:12px;color:#64748b;font-weight:400">${escaparHtml(a.archivo.nombre || '')}</div>
        </a>`
      )
      .join(''),
    showConfirmButton: false,
    showCloseButton: true,
    width: '360px',
  })
}
