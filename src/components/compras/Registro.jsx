import { useEffect, useMemo, useState } from 'react'
import { Container, Card, Table } from 'react-bootstrap'
import Swal from 'sweetalert2'
import { api } from '../../services/api'
import { BORDO, th, thCentro, td, tdCentro } from './formato'
import { Raya, FiltroTexto, FiltroSelect, BotonAccion } from './estilos'
import { nombreRol } from '../../utils/permisosCatalogo'

// Lo que sigue a /api en la ruta, con el nombre que se lee en pantalla.
const SECCIONES = {
  auth: 'Login',
  partes: 'Partes diarios',
  periodos: 'Períodos',
  gasoil: 'Gasoil',
  op: 'Órdenes de pago',
  berdina: 'Pedidos Berdina',
  sanpablo: 'Pedidos San Pablo',
  'presupuestos-reparaciones': 'Presupuestos reparaciones',
  stock: 'Almacén',
  'centros-costo': 'Centros de costo',
  personal: 'Personal',
  tareas: 'Tareas',
  clientes: 'Clientes',
  proveedores: 'Proveedores',
  usuarios: 'Usuarios',
  roles: 'Roles',
  variables: 'Variables',
  lotes: 'Lotes',
  admisibles: 'Admisibles',
  descuentos: 'Descuentos',
  jornalizados: 'Jornalizados',
  cambios: 'Cambios de certificación',
  'ingresos-sanpablo': 'Ingresos San Pablo',
  tractores: 'Tractores',
  camionetas: 'Camionetas',
  colectivos: 'Colectivos',
  visitas: 'Visitas',
  archivos: 'Archivos',
  // Las pantallas que se abren (05/11/2026): lo primero de la dirección.
  '': 'Principal',
  compras: 'Compras',
  produccion: 'Producción',
  colectivo: 'Colectivos',
  reparaciones: 'Reparaciones',
  pendientes: 'Pendientes de reunión',
  inicio: 'Inicio',
}
const nombreSeccion = (s) => SECCIONES[s] || s || ''

// Qué hizo, dicho como se dice (05/11/2026; antes Alta, Cambio, Baja).
// Las vistas ("Miró") no se guardan más desde el 14/12/2026.
const ACCIONES = { alta: 'Cargó', cambio: 'Editó', baja: 'Borró', login: 'Entró' }
const COLOR_ACCION = { Cargó: '#15803d', Editó: '#1d4ed8', Borró: '#b91c1c', Entró: '#475569' }
// Cómo se nombra un alta o una baja en la columna Qué.
const TIPO_CAMBIO = { alta: 'Alta', cambio: 'Cambio', baja: 'Baja' }

/**
 * Qué hizo el renglón. Un PUT que crea o borra (las observaciones de gasoil,
 * por ejemplo) dice lo que de verdad pasó, si el back anotó el antes y el
 * después.
 */
const accionDe = (f) => {
  if (f.accion === 'login') return ACCIONES.login
  const tipos = [...new Set((f.cambios || []).map((c) => c.tipo))]
  return ACCIONES[tipos.length === 1 ? tipos[0] : f.accion]
}

const resumenDe = (f) => {
  if (f.accion === 'login') return f.ok ? 'Entró al sistema' : 'Intento de entrar'
  if (!f.cambios?.length) return f.ruta.replace(/^\/api\//, '')
  // Las altas o bajas iguales van juntas, con cuántas son: subir el Excel
  // contable carga cientos de filas de una vez.
  const partes = new Map()
  for (const c of f.cambios) {
    const texto = c.tipo === 'cambio' ? `${c.modelo}: ${(c.campos || []).map((x) => x.campo).join(', ')}` : `${TIPO_CAMBIO[c.tipo]} de ${c.modelo.toLowerCase()}`
    partes.set(texto, (partes.get(texto) || 0) + 1)
  }
  return [...partes].map(([texto, n]) => (n > 1 ? `${texto} (×${n})` : texto)).join(' · ')
}

const ZONA = 'America/Argentina/Buenos_Aires'
// Mismo formato de fecha que el resto del proyecto: dd/mm/aaaa.
const formatFecha = (aaaammdd) => aaaammdd.split('-').reverse().join('/')
// Un momento, en hora argentina (UTC−3): el día dd/mm/aaaa y la hora HH:mm.
const fechaHora = (iso) => {
  const [dia, hora] = new Date(new Date(iso).getTime() - 3 * 3600000).toISOString().split('T')
  return { fecha: formatFecha(dia), hora: hora.slice(0, 5) }
}
const hoy = (menosDias = 0) => {
  const d = new Date(Date.now() - menosDias * 86400000)
  return d.toLocaleDateString('en-CA', { timeZone: ZONA })
}

// Un número de la tabla del resumen: en gris si es cero.
const Cuenta = ({ n, color }) =>
  n ? <span style={{ fontWeight: 600, color }}>{n}</span> : <span style={{ color: '#cbd5e1' }}>0</span>

/**
 * Una fila por usuario (05/11/2026): cuántas veces entró, cuánto cargó, editó
 * y borró, cuántas veces puso mal la contraseña y en qué secciones anduvo. El
 * ojo lleva a sus renglones. Sin pantallas vistas desde el 14/12/2026.
 */
function ResumenUsuarios({ filas, cargando, onVer }) {
  const total = (k) => filas.reduce((s, f) => s + (f[k] || 0), 0)
  const tdTotal = { ...tdCentro, fontWeight: 700 }
  return (
    <Table className="mb-0 tabla-informe tabla-compras" style={{ width: '100%', minWidth: '900px' }}>
      <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
        <tr>
          <th style={th}>Usuario</th>
          <th style={thCentro}>Entró</th>
          <th style={thCentro}>Cargó</th>
          <th style={thCentro}>Editó</th>
          <th style={thCentro}>Borró</th>
          <th style={thCentro} title="Las veces que quiso entrar con la contraseña mal">Contraseña mal</th>
          <th style={th}>Dónde cargó, editó o borró</th>
          <th style={thCentro}>Última vez</th>
          <th style={thCentro}>Ver</th>
        </tr>
      </thead>
      <tbody>
        {filas.length === 0 ? (
          <tr>
            <td colSpan={9} className="text-center text-muted py-4" style={td}>
              {cargando ? 'Cargando…' : 'No hay nada anotado en esas fechas'}
            </td>
          </tr>
        ) : (
          <>
            {filas.map((f) => {
              const ultima = f.ultima ? fechaHora(f.ultima) : null
              return (
                <tr key={f.usuario || 'sin-usuario'}>
                  <td style={td}>
                    <span style={{ fontWeight: 500 }}>{f.nombre || f.usuario || 'Sin usuario'}</span>
                    {f.rol && <span className="text-muted"> · {nombreRol(f.rol)}</span>}
                  </td>
                  <td style={tdCentro}><Cuenta n={f.entradas} color={COLOR_ACCION['Entró']} /></td>
                  <td style={tdCentro}><Cuenta n={f.altas} color={COLOR_ACCION['Cargó']} /></td>
                  <td style={tdCentro}><Cuenta n={f.cambios} color={COLOR_ACCION['Editó']} /></td>
                  <td style={tdCentro}><Cuenta n={f.bajas} color={COLOR_ACCION['Borró']} /></td>
                  <td style={tdCentro}><Cuenta n={f.entradasFallidas} color="#b91c1c" /></td>
                  <td style={{ ...td, maxWidth: '320px' }}>
                    {f.secciones.length ? f.secciones.map((x) => `${nombreSeccion(x.seccion)} (${x.n})`).join(' · ') : <Raya />}
                  </td>
                  <td style={{ ...tdCentro, whiteSpace: 'nowrap' }}>{ultima ? `${ultima.fecha} ${ultima.hora}` : <Raya />}</td>
                  <td style={tdCentro}>
                    <div className="d-flex justify-content-center">
                      <BotonAccion icono="bi-eye" titulo="Ver sus renglones" onClick={() => onVer(f)} />
                    </div>
                  </td>
                </tr>
              )
            })}
            <tr>
              <td style={{ ...td, fontWeight: 700 }}>TOTAL</td>
              <td style={tdTotal}>{total('entradas')}</td>
              <td style={tdTotal}>{total('altas')}</td>
              <td style={tdTotal}>{total('cambios')}</td>
              <td style={tdTotal}>{total('bajas')}</td>
              <td style={tdTotal}>{total('entradasFallidas')}</td>
              <td style={td} colSpan={3}></td>
            </tr>
          </>
        )}
      </tbody>
    </Table>
  )
}

/**
 * El registro de cambios (25/10/2026): quién hizo qué y cuándo. Solo el
 * superadmin. Cada alta, cambio o baja que se guardó, y cada intento de
 * entrar. Se guarda 30 días (desde el 14/12/2026; antes un año).
 *
 * Sin detalle ni resultado desde el 14/12/2026: el registro dice qué se tocó
 * (y en un cambio, qué campos), no los valores. Así pesa menos en la base.
 *
 * El back filtra por días; usuario, sección y acción se filtran acá, con las
 * opciones de todo el período.
 */
export default function Registro() {
  const [desde, setDesde] = useState(hoy(7))
  const [hasta, setHasta] = useState(hoy())
  const [filas, setFilas] = useState([])
  const [recortado, setRecortado] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [usuario, setUsuario] = useState('')
  const [seccion, setSeccion] = useState('')
  const [accion, setAccion] = useState('')
  // El resumen por usuario (05/11/2026): qué hizo cada uno en esas fechas.
  const [verResumen, setVerResumen] = useState(false)
  const [resumen, setResumen] = useState([])
  const [cargandoResumen, setCargandoResumen] = useState(false)

  useEffect(() => {
    if (!verResumen) return
    let vigente = true
    api
      .get(`/registro/resumen?desde=${desde}&hasta=${hasta}`)
      .then((r) => vigente && setResumen(Array.isArray(r) ? r : []))
      .catch((err) => {
        if (vigente) Swal.fire({ icon: 'error', title: 'No se pudo cargar el resumen', text: err.message })
      })
      .finally(() => vigente && setCargandoResumen(false))
    return () => {
      vigente = false
    }
  }, [verResumen, desde, hasta])

  useEffect(() => {
    let vigente = true
    api
      .get(`/registro?desde=${desde}&hasta=${hasta}`)
      .then((r) => {
        if (!vigente) return
        setFilas(r.filas || [])
        setRecortado(Boolean(r.recortado))
      })
      .catch((err) => {
        if (vigente) Swal.fire({ icon: 'error', title: 'No se pudo cargar el registro', text: err.message })
      })
      .finally(() => {
        if (vigente) setCargando(false)
      })
    return () => {
      vigente = false
    }
  }, [desde, hasta])

  // Cambiar las fechas vuelve a pedir el registro.
  const cambiarDesde = (v) => {
    setCargando(true)
    setCargandoResumen(true)
    setDesde(v || hoy(7))
  }
  const cambiarHasta = (v) => {
    setCargando(true)
    setCargandoResumen(true)
    setHasta(v || hoy())
  }

  const quien = (f) => f.nombre || f.usuario || 'Sin usuario'
  const opciones = useMemo(
    () => ({
      usuarios: [...new Set(filas.map(quien))].sort((a, b) => a.localeCompare(b)),
      secciones: [...new Set(filas.map((f) => nombreSeccion(f.seccion)))].sort((a, b) => a.localeCompare(b)),
      acciones: Object.values(ACCIONES).filter((a) => filas.some((f) => accionDe(f) === a)),
    }),
    [filas]
  )
  const lista = filas.filter(
    (f) =>
      (!usuario || quien(f) === usuario) &&
      (!seccion || nombreSeccion(f.seccion) === seccion) &&
      (!accion || accionDe(f) === accion)
  )
  const hayFiltro = Boolean(usuario || seccion || accion)

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', backgroundColor: '#f8f9fa', height: '100%', overflow: 'hidden' }}>
      <Container
        fluid
        className="px-4 py-3 d-flex flex-column flex-grow-1"
        style={{ maxWidth: '1200px', width: '100%', margin: '0 auto', overflow: 'hidden' }}
      >
        {/* Encabezado. El volver está en el navbar de Compras, arriba. */}
        <div className="d-flex align-items-center gap-2 mb-3 flex-wrap">
          <span className="fw-bold" style={{ color: BORDO, fontSize: '1.05rem' }}>
            Registro de cambios
          </span>
          <span className="text-muted" style={{ fontSize: '0.78rem' }}>
            Quién cargó, cambió o borró qué, y cuándo. Se guarda 30 días.
          </span>
        </div>

        <Card className="mb-3 p-2 shadow-sm border-0 rounded-3 flex-shrink-0">
          <div className="d-flex flex-wrap align-items-end gap-2">
            <FiltroTexto etiqueta="Desde" ancho="150px" tipo="date" valor={desde} onChange={cambiarDesde} />
            <FiltroTexto etiqueta="Hasta" ancho="150px" tipo="date" valor={hasta} onChange={cambiarHasta} />
            {!verResumen && (
              <>
                <FiltroSelect etiqueta="Usuario" ancho="190px" valor={usuario} vacio="Todos" onChange={setUsuario} opciones={opciones.usuarios} />
                <FiltroSelect etiqueta="Sección" ancho="190px" valor={seccion} vacio="Todas" onChange={setSeccion} opciones={opciones.secciones} />
                <FiltroSelect etiqueta="Acción" ancho="130px" valor={accion} vacio="Todas" onChange={setAccion} opciones={opciones.acciones} />
              </>
            )}
            <button
              type="button"
              className="btn btn-sm fw-bold text-white"
              style={{ backgroundColor: BORDO, fontSize: '0.78rem' }}
              onClick={() => {
                if (!verResumen) setCargandoResumen(true)
                setVerResumen(!verResumen)
              }}
            >
              <i className={`bi ${verResumen ? 'bi-list-ul' : 'bi-people'} me-1`}></i>
              {verResumen ? 'Ver renglones' : 'Resumen por usuario'}
            </button>
            <span className="ms-auto text-muted" style={{ fontSize: '0.75rem' }}>
              {verResumen ? (
                `${resumen.length} ${resumen.length === 1 ? 'usuario' : 'usuarios'}`
              ) : (
                <>
                  {lista.length} {lista.length === 1 ? 'renglón' : 'renglones'}
                  {recortado && ' · se muestran los 2000 más nuevos: acortá las fechas'}
                </>
              )}
            </span>
          </div>
        </Card>

        <div
          className="flex-grow-1 shadow-sm rounded-3 bg-white"
          style={{ minHeight: 0, overflowY: 'auto', overflowX: 'auto', border: '1px solid #cbd5e1' }}
        >
          {verResumen ? (
            <ResumenUsuarios
              filas={resumen}
              cargando={cargandoResumen}
              onVer={(u) => {
                setUsuario(u.nombre || u.usuario || 'Sin usuario')
                setSeccion('')
                setAccion('')
                setVerResumen(false)
              }}
            />
          ) : (
          <Table className="mb-0 tabla-informe tabla-compras" style={{ width: '100%', minWidth: '900px' }}>
            <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
              <tr>
                <th style={thCentro}>Fecha</th>
                <th style={thCentro}>Hora</th>
                <th style={th}>Usuario</th>
                <th style={thCentro}>Acción</th>
                <th style={th}>Sección</th>
                <th style={th}>Qué</th>
              </tr>
            </thead>
            <tbody>
              {lista.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center text-muted py-4" style={td}>
                    {cargando ? 'Cargando…' : hayFiltro ? 'Ningún renglón coincide con los filtros' : 'No hay nada anotado en esas fechas'}
                  </td>
                </tr>
              ) : (
                lista.map((f) => {
                  const { fecha, hora } = fechaHora(f.fecha)
                  const a = accionDe(f)
                  return (
                    <tr key={f._id}>
                      <td style={tdCentro}>{fecha}</td>
                      <td style={tdCentro}>{hora}</td>
                      <td style={td}>
                        <span style={{ fontWeight: 500 }}>{quien(f)}</span>
                        {f.rol && <span className="text-muted"> · {nombreRol(f.rol)}</span>}
                      </td>
                      <td style={tdCentro}>
                        <span className="badge" style={{ backgroundColor: COLOR_ACCION[a] || '#334155', fontSize: '0.62rem' }}>
                          {a}
                        </span>
                      </td>
                      <td style={td}>{nombreSeccion(f.seccion)}</td>
                      <td style={td}>{resumenDe(f)}</td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </Table>
          )}
        </div>
      </Container>

    </div>
  )
}
