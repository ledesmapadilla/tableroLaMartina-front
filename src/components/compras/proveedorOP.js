import { useCallback, useEffect, useState } from 'react'
import { api } from '../../services/api'

/**
 * A qué proveedor se le compró cada ítem. Sale de la orden de pago, que
 * guarda el proveedor de cada ítem tal como quedó al generarla (el comprador
 * puede cambiarlo en la vista previa); el pedido solo guarda el número de OP.
 *
 * Devuelve una función que, para una fila de las tablas de pedidos (un ítem o
 * un pedido agrupado), da el nombre del proveedor, "Varios" si son distintos,
 * o '' si no hay ninguno. Se relee al volver a la pantalla, como el monto de
 * autorización.
 */
export const useProveedorDeOP = () => {
  const [porItem, setPorItem] = useState(() => new Map())

  useEffect(() => {
    let vigente = true
    // El mapa ítem → proveedor lo arma el back (12/12/2026): antes se bajaban
    // todas las órdenes de pago y todos los proveedores para esto.
    const leer = () =>
      api
        .get('/op/proveedores-por-item')
        .catch(() => ({}))
        .then((mapa) => {
          if (vigente) setPorItem(new Map(Object.entries(mapa || {})))
        })
    leer()
    window.addEventListener('focus', leer)
    return () => {
      vigente = false
      window.removeEventListener('focus', leer)
    }
  }, [])

  return useCallback(
    (fila) => {
      const items = fila?._agrupado ? fila._items : [fila]
      const nombres = [...new Set(items.map((i) => porItem.get(String(i?._id))).filter(Boolean))]
      return nombres.length === 0 ? '' : nombres.length === 1 ? nombres[0] : 'Varios'
    },
    [porItem]
  )
}
