/**
 * El número de un pedido como se muestra en Compras: B-012 los de Berdina,
 * SP-045 los de San Pablo. Los que salen de Reparaciones San Pablo
 * (`origen` "reparaciones", 06/10/2026) llevan una R adelante del número:
 * SP-R045. Los de servicio (29/10/2026) llevan una S al final: SP-045-S.
 * Los de reparación anual (16/12/2026) llevan RA al final: SP-045-RA (o
 * SP-045-S-RA si también es de servicio).
 */
export const fmtNro = (n, src, origen, servicio, reparacionAnual) =>
  `${src === 'berdina' ? 'B' : 'SP'}-${origen === 'reparaciones' ? 'R' : ''}${String(n).padStart(3, '0')}${servicio ? '-S' : ''}${reparacionAnual ? '-RA' : ''}`

/**
 * Lo que va entre paréntesis después del número en el modal del pedido
 * (16/12/2026): " (Pedido de servicio)", " (Reparación anual de la cosecha
 * 2027)", los dos juntos, o nada si no es ninguno.
 */
export const tipoPedido = (servicio, reparacionAnual, cosecha) => {
  const anual = cosecha ? `Reparación anual de la cosecha ${cosecha}` : 'Reparación anual'
  const tipos = [servicio && 'Pedido de servicio', reparacionAnual && anual].filter(Boolean)
  return tipos.length ? ` (${tipos.join(' · ')})` : ''
}
