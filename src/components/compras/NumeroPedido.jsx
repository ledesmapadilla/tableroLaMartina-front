import { COLOR_SERVICIO, COLOR_REPARACION_ANUAL } from './formato'

/**
 * Muestra el número de un pedido ya armado con fmtNro (nroPedido.js) y pinta
 * de otro color las marcas del final: la S de servicio (B-045-S, 03/11/2026)
 * y la RA de reparación anual (B-045-RA, 16/12/2026).
 * El resto del número hereda el color de donde esté puesto.
 */
const NumeroPedido = ({ texto }) => {
  if (!texto) return null
  const anual = texto.endsWith('-RA')
  const base = anual ? texto.slice(0, -3) : texto
  const servicio = base.endsWith('-S')
  if (!anual && !servicio) return texto
  return (
    <>
      {servicio ? base.slice(0, -1) : base}
      {servicio && <span style={{ color: COLOR_SERVICIO, fontWeight: 700 }}>S</span>}
      {anual && (
        <>
          -<span style={{ color: COLOR_REPARACION_ANUAL, fontWeight: 700 }}>RA</span>
        </>
      )}
    </>
  )
}

/**
 * La referencia de las marcas del número (16/12/2026): qué es la S y qué la
 * RA, con sus colores. Va arriba al medio en las pantallas de pedidos.
 */
export const ReferenciaMarcas = ({ style }) => (
  <div className="d-flex align-items-center gap-3" style={{ fontSize: "0.78rem", fontWeight: 600, color: "#475569", whiteSpace: "nowrap", ...style }}>
    <span>
      <span style={{ color: COLOR_SERVICIO, fontWeight: 700 }}>S</span> = Pedido de servicio
    </span>
    <span>
      <span style={{ color: COLOR_REPARACION_ANUAL, fontWeight: 700 }}>RA</span> = Reparación anual
    </span>
  </div>
)

export default NumeroPedido
