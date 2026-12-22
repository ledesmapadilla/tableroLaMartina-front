import { Raya } from './estilos'
import { verListaAdjuntos } from './adjuntosItem'
import { BORDO } from './formato'

/**
 * La celda de una tabla: sin adjuntos, la raya; con uno, "Ver" lo abre
 * derecho; con varios, "Ver (3)" abre la lista.
 */
export default function CeldaAdjuntos({ lista, titulo }) {
  if (!lista?.length) return <Raya />
  const estilo = { color: BORDO, fontWeight: 600, fontSize: '0.7rem' }
  if (lista.length === 1) {
    const [a] = lista
    return (
      <a
        href={a.archivo.url}
        target="_blank"
        rel="noreferrer"
        title={`${a.etiqueta}${a.archivo.nombre ? ` · ${a.archivo.nombre}` : ''}`}
        className="d-inline-flex align-items-center gap-1 text-decoration-none"
        style={estilo}
      >
        <i className="bi bi-paperclip"></i>
        <span>Ver</span>
      </a>
    )
  }
  return (
    <button
      type="button"
      onClick={() => verListaAdjuntos(lista, titulo)}
      className="btn btn-link p-0 d-inline-flex align-items-center gap-1 text-decoration-none"
      style={estilo}
      title="Ver los adjuntos"
    >
      <i className="bi bi-paperclip"></i>
      <span>Ver ({lista.length})</span>
    </button>
  )
}
