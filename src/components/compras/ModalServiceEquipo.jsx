import { useEffect, useState } from 'react'
import { Modal, Form, Button, Row, Col, Spinner } from 'react-bootstrap'
import { api } from '../../services/api'
import { BORDO, BORDO_SUAVE, campo } from './formato'
import SelectBuscador from '../shared/SelectBuscador'
import { FILTROS } from '../../utils/filtrosTractor'

// El turquesa de Repuestos, el mismo del círculo "Service equipo".
const TURQUESA = '#0e7490'

// El service es solo de tractores y colectivos (10/12/2026): los grupos del
// padrón que tienen filtros en Repuestos. El título del pedido sale de acá.
const GRUPOS_SERVICE = ['Tractores', 'Colectivos']

// Para el _tmpId de cada ítem: no choca con los de Date.now() del formulario.
let siguienteId = 0

const textoAlt = (a) => [a.marca, a.codigo].filter(Boolean).join(' ')

/**
 * Service equipo (10/12/2026): en el pedido nuevo de Compras, se elige grupo,
 * C.C. y si va el service completo (una cantidad para todos los filtros) o
 * solo algunos filtros (con su cantidad cada uno, 10/12/2026). Arma
 * un ítem por filtro con la marca y el código cargados en Tractores o
 * Colectivos › Repuestos en el nombre del repuesto (la primera marca; las
 * otras van como alternativas en la descripción).
 * No guarda nada: los ítems se suman al pedido y se pueden editar o quitar
 * como cualquier otro.
 */
export default function ModalServiceEquipo({ show, onHide, onAgregar, centrosCosto }) {
  const [filtrosPorCc, setFiltrosPorCc] = useState(null)
  const [grupo, setGrupo] = useState('')
  const [cc, setCc] = useState('')
  const [cant, setCant] = useState('1')
  const [completo, setCompleto] = useState(true)
  const [elegidos, setElegidos] = useState(() => new Set())
  // Elegir filtros: la cantidad de cada uno, por campo (sin tocar, 1).
  const [cantPorFiltro, setCantPorFiltro] = useState({})

  // Los filtros se piden una vez, la primera vez que se abre.
  useEffect(() => {
    if (!show || filtrosPorCc) return
    api.get('/filtros-cc')
      .then((d) => setFiltrosPorCc(d && typeof d === 'object' ? d : {}))
      .catch(() => setFiltrosPorCc({}))
  }, [show, filtrosPorCc])

  const limpiar = () => {
    setGrupo('')
    setCc('')
    setCant('1')
    setCantPorFiltro({})
    setCompleto(true)
    setElegidos(new Set())
  }

  const cerrar = () => {
    limpiar()
    onHide()
  }

  const grupos = GRUPOS_SERVICE.filter((g) => centrosCosto.some((c) => c.grupo === g))
  const ccs = centrosCosto
    .filter((c) => (grupo ? c.grupo === grupo : GRUPOS_SERVICE.includes(c.grupo)))
    .map((c) => ({
      valor: c.cc,
      texto: c.cc,
      detalle: c.marca || '',
      // Los que tienen filtros cargados, primero en la lista.
      destacada: Boolean(filtrosPorCc?.[String(c.cc).trim().toUpperCase()]),
    }))
    .sort((a, b) => Number(b.destacada) - Number(a.destacada))

  const elegirCc = (v) => {
    setCc(v)
    const centro = centrosCosto.find((c) => c.cc === v)
    if (centro?.grupo) setGrupo(centro.grupo)
    setElegidos(new Set())
  }

  const elegirGrupo = (g) => {
    setGrupo(g)
    if (cc && !centrosCosto.some((c) => c.cc === cc && c.grupo === g)) setCc('')
  }

  const filtrosDelCc = cc ? filtrosPorCc?.[String(cc).trim().toUpperCase()] || {} : {}
  const sinFiltros = Boolean(cc) && filtrosPorCc && !FILTROS.some((f) => filtrosDelCc[f.campo]?.length)
  // Completo: los filtros que el equipo tiene cargados (si no tiene ninguno
  // cargado, los cuatro, sin código).
  const cargados = FILTROS.filter((f) => filtrosDelCc[f.campo]?.length)
  const aPedir = completo ? (cargados.length ? cargados : FILTROS) : FILTROS.filter((f) => elegidos.has(f.campo))

  const alternar = (campoFiltro) =>
    setElegidos((prev) => {
      const s = new Set(prev)
      if (s.has(campoFiltro)) s.delete(campoFiltro)
      else s.add(campoFiltro)
      return s
    })

  const cantDe = (campoFiltro) => (completo ? cant : cantPorFiltro[campoFiltro] ?? '1')
  const cantValida = (v) => Number.isInteger(Number(v)) && Number(v) >= 1 && String(v).trim() !== ''
  const valido = grupo && cc && aPedir.length > 0 && aPedir.every((f) => cantValida(cantDe(f.campo)))
  const sinLetras = (e) => ['e', 'E', '+', '-', '.', ','].includes(e.key) && e.preventDefault()

  const agregar = (e) => {
    e.preventDefault()
    if (!valido) return
    onAgregar(
      aPedir.map((f) => {
        const [primera, ...otras] = filtrosDelCc[f.campo] || []
        // El código va en el nombre del repuesto ("Filtro de aire MAN
        // C20457"); en la descripción quedan solo las otras marcas, si hay.
        const nombre = primera ? `${f.titulo} ${textoAlt(primera)}` : f.titulo
        const descripcion = [
          primera ? '' : 'Sin código cargado en Repuestos',
          otras.length ? `Alternativas: ${otras.map(textoAlt).join(' / ')}` : '',
        ].filter(Boolean).join(' — ')
        return {
          nombre_repuesto: nombre,
          cant: String(Number(cantDe(f.campo))),
          unidad: 'un',
          descripcion,
          urgencia: 'Media',
          grupo,
          cc,
          estado: 'Para analisis',
          _serviceEquipo: true,
          _tmpId: `service-${++siguienteId}`,
        }
      })
    )
    cerrar()
  }

  return (
    <Modal show={show} onHide={cerrar} centered size="lg" contentClassName="border-0 shadow-lg rounded-4">
      <Modal.Header
        closeButton
        closeVariant="white"
        style={{ backgroundColor: TURQUESA, color: '#fff', borderTopLeftRadius: '1rem', borderTopRightRadius: '1rem' }}
      >
        <Modal.Title className="fs-6 fw-bold d-flex align-items-center gap-2 text-white">
          <i className="bi bi-funnel-fill"></i>
          <span>Service equipo</span>
        </Modal.Title>
      </Modal.Header>
      <Form onSubmit={agregar}>
        <Modal.Body className="p-4">
          {!filtrosPorCc ? (
            <div className="text-center text-muted py-4">
              <Spinner animation="border" size="sm" className="me-2" />
              Cargando filtros…
            </div>
          ) : (
            <>
              <Row className="g-3">
                <Col md={completo ? 5 : 6}>
                  <Form.Label className="fw-semibold text-dark small mb-1">
                    Grupo <span className="text-danger">*</span>
                  </Form.Label>
                  <SelectBuscador
                    opciones={grupos.map((g) => ({ valor: g, texto: g }))}
                    valor={grupo}
                    onChange={elegirGrupo}
                    placeholder="Elegir grupo…"
                    className="rounded-3"
                    style={campo}
                    colores={{ marcada: BORDO_SUAVE, elegida: BORDO }}
                  />
                </Col>
                <Col md={completo ? 5 : 6}>
                  <Form.Label className="fw-semibold text-dark small mb-1">
                    C.C. <span className="text-danger">*</span>
                  </Form.Label>
                  <SelectBuscador
                    opciones={ccs}
                    valor={cc}
                    onChange={elegirCc}
                    placeholder="Buscar C.C.…"
                    className="rounded-3"
                    style={campo}
                    colores={{ marcada: BORDO_SUAVE, elegida: BORDO }}
                  />
                </Col>
                {/* Con Elegir filtros la cantidad va al lado de cada uno. */}
                {completo && (
                <Col md={2}>
                  <Form.Label className="fw-semibold text-dark small mb-1">
                    Cant. <span className="text-danger">*</span>
                  </Form.Label>
                  <Form.Control
                    type="number"
                    min="1"
                    className="rounded-3"
                    style={campo}
                    value={cant}
                    onChange={(e) => setCant(e.target.value)}
                    onKeyDown={sinLetras}
                    title="Cuántos de cada filtro"
                  />
                </Col>
                )}
              </Row>

              {/* Completo o filtro por filtro */}
              <div className="d-flex gap-2 mt-4 mb-3">
                {[
                  { valor: true, texto: 'Service completo', icono: 'bi-check2-all' },
                  { valor: false, texto: 'Elegir filtros', icono: 'bi-ui-checks' },
                ].map((o) => (
                  <Button
                    key={o.texto}
                    type="button"
                    size="sm"
                    onClick={() => setCompleto(o.valor)}
                    className="rounded-3 px-3 d-flex align-items-center gap-2"
                    style={{
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      backgroundColor: completo === o.valor ? TURQUESA : '#fff',
                      borderColor: TURQUESA,
                      color: completo === o.valor ? '#fff' : TURQUESA,
                    }}
                  >
                    <i className={`bi ${o.icono}`}></i>
                    <span>{o.texto}</span>
                  </Button>
                ))}
              </div>

              {!cc ? (
                <div className="text-muted small">Elegí el C.C. para ver sus filtros.</div>
              ) : (
                <>
                  {sinFiltros && (
                    <div className="small mb-2" style={{ color: '#b45309' }}>
                      <i className="bi bi-exclamation-triangle-fill me-1"></i>
                      El C.C. {cc} no tiene filtros cargados en Repuestos: los ítems van sin código.
                    </div>
                  )}
                  <div className="d-flex flex-column gap-1">
                    {FILTROS.map((f) => {
                      const lista = filtrosDelCc[f.campo] || []
                      const va = aPedir.some((x) => x.campo === f.campo)
                      return (
                        <div key={f.campo} className="d-flex align-items-center gap-2">
                        {!completo && (
                          <Form.Control
                            type="number"
                            min="1"
                            size="sm"
                            className="rounded-3 flex-shrink-0"
                            style={{ ...campo, width: '64px', height: '28px' }}
                            value={cantDe(f.campo)}
                            disabled={!va}
                            onChange={(e) => setCantPorFiltro((p) => ({ ...p, [f.campo]: e.target.value }))}
                            onKeyDown={sinLetras}
                            title={`Cantidad de ${f.titulo.toLowerCase()}`}
                          />
                        )}
                        <Form.Check
                          className="mb-0"
                          id={`service-${f.campo}`}
                          type="checkbox"
                          checked={va}
                          disabled={completo}
                          onChange={() => alternar(f.campo)}
                          label={
                            <span style={{ fontSize: '0.84rem' }}>
                              <span className="fw-semibold">{f.titulo}</span>
                              <span className="text-muted">
                                {' — '}
                                {lista.length ? lista.map(textoAlt).join(' / ') : 'sin código cargado'}
                              </span>
                            </span>
                          }
                        />
                        </div>
                      )
                    })}
                  </div>
                </>
              )}
            </>
          )}
        </Modal.Body>
        <Modal.Footer className="bg-light border-0 py-2 px-4" style={{ borderBottomLeftRadius: '1rem', borderBottomRightRadius: '1rem' }}>
          <Button variant="outline-secondary" size="sm" onClick={cerrar} className="rounded-3 px-3 py-1" style={{ fontSize: '0.84rem' }}>
            Cancelar
          </Button>
          <Button
            size="sm"
            type="submit"
            disabled={!valido}
            className="rounded-3 px-3 py-1 shadow-sm d-flex align-items-center gap-1"
            style={{ backgroundColor: '#15803d', borderColor: '#15803d', fontSize: '0.84rem', fontWeight: 600 }}
          >
            <i className="bi bi-plus-lg"></i>
            <span>
              Agregar {aPedir.length} ítem{aPedir.length === 1 ? '' : 's'}
            </span>
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  )
}
