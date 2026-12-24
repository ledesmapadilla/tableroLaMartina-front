# Reparaciones San Pablo

Taller de la base San Pablo (desde el 16/09/2026). Se entra por la tarjeta de
Mantenimiento.

## Navegación

1. `/reparaciones/sanpablo` — `CosechasSanPablo`: select "Para cosecha" (de 2026
   a cinco años después del actual, `utils/cosechas.js`). Viene marcado el año
   actual, pero nunca antes de la 2027 (la 2026 se agregó el 07/10/2026 y hay
   que elegirla a mano); elegir otro entra directo y tocar la tarjeta entra al marcado.
2. `/reparaciones/sanpablo/:cosecha` — `ReparacionesSanPablo`: 7 tarjetas.
3. `/reparaciones/sanpablo/:cosecha/<tipo>` — la tabla de cada tarjeta.
   `RutaCosecha` manda al 404 si la cosecha no es válida. Colectivos, Carros
   porta bines y Pulverizadoras todavía son 404.

Permiso: `sanpablo.ingresos` (Roles › San Pablo).

## Datos

Una sola colección, `IngresoSanPablo` (back: `ingresossanpablo.controller.js`,
ruta `/api/ingresos-sanpablo`). Cada documento tiene `cosecha` y `tipo`.

- **Manitous, Tolvas, Carros porta escaleras** (`IngresosSanPablo.jsx`): equipo
  (CC del padrón con ese equipo), fecha, quién lo ingresa (supervisores,
  `utils/supervisores.js`), revisada y plan de mantenimiento (círculo azul sí /
  rojo no), observaciones. Los carros cargan además la cantidad de escaleras y
  la fecha de egreso (`fechaEgreso`, opcional, no anterior al ingreso).
- **Escaleras** (`IngresosEscaleras.jsx`), cinco clases de filas:
  - de un carro (`origen` = ingreso del carro): se crean, cambian y borran con
    el carro; acá se cargan sanas, rotas y reparadas.
  - nuevas (`nuevas`): fecha, cantidad, quién las construye.
  - sin carro (`sinCarro`): escaleras que entran al taller sin carro; fecha,
    cantidad, qué supervisor las trae.
  - retiros (`retiro`): fecha, supervisor, carro, cantidad. Cada retiro anota
    una **salida** en Carros porta escaleras (`salida`, `origen` = retiro), que
    solo se toca desde Escaleras.
  - bajas (`baja`): fecha, cantidad, motivo, quién las desecha, a quién se avisa.

  **Entradas y salidas de un carro** (24/12/2026): un carro entra y sale las
  veces que haga falta en la cosecha, alternando (`controlarMovimientoCarro` en
  el back, `utils/movimientosCarro.js` en el front; por fecha y, el mismo día,
  por orden de carga). Puede entrar y salir vacío (cantidad 0). El botón
  **Carros porta escaleras** da en cada carro la Entrada o la Salida que le
  toca y su Historial. El "S/N" no se controla.

  Retiros y bajas no pueden sacar más escaleras de las que quedan en la
  cosecha. El historial muestra, por supervisor, retiradas de la cosecha
  anterior e ingresadas y retiradas de esta (sin nuevas ni bajas).

**Frentes** (02/10/2026): colección `FrenteSanPablo` (nombre único y cliente),
en `/api/ingresos-sanpablo/frentes` con los mismos permisos que los ingresos.
Se dan de alta con el botón **Alta de frente** de Carros porta escaleras y se
eligen (`frente`, optativo) en el ingreso de un carro, en el ingreso sin carro
y en el retiro de Escaleras. Las escaleras de un carro copian el frente de su
carro, y la salida de un retiro, el del retiro. Componentes en
`shared/FrenteSanPablo.jsx`.

Todo lo cargado antes de las cosechas quedó en la 2027.

## Colectivos con plantilla (09/12/2026)

Colectivos funciona como Manitous y Tolvas: **General es la plantilla** y lo
que se carga ahí se copia a cada colectivo del padrón (equipo "Colectivo"),
donde se trabaja (avance %, peso, no aplica, detalle de reparación,
repuestos, cotizar y pedir con grupo "Colectivos"). Son las mismas pantallas
con `FAMILIA_COLECTIVO` (utils/familiasReparacion.js); en el back es la
segunda familia de `FAMILIAS_PADRON` (catalogos/tolvas.js), con sección
`colectivo-<id del CC>` y General `colectivos-general`. Pesos en
PesosColectivo, fechas de cada colectivo en FechaLimiteColectivo; la total
sigue en FechaLimiteEscaleras.colectivos. También salen en la planilla de
Reunión, en su solapa.

Las seis tarjetas salen del checklist de mantenimiento (Mercedes Benz 1418,
"Check list colectivos-Victor.pdf"). Electricidad y Carrocería estuvieron
juntas unas horas; se separaron con scripts/separarElectricidadCarroceria.js.
Las 28 tareas se cargaron en la cosecha 2027 con
`TableroBack/scripts/cargarColectivosGeneral.js` (no duplica). Un colectivo
nuevo en el padrón recibe la plantilla al darlo de alta.

## Reparación carros con plantilla (14/12/2026)

Reparación carros (carros porta escaleras) funciona como Manitous, Tolvas y Colectivos: `FAMILIA_CARRO_ESCALERAS` (utils/familiasReparacion.js) y `FAMILIA_CARROS_ESCALERAS` en el back (catalogos/tolvas.js). General es la plantilla, con una sola tarjeta, **Reparación** (y Presupuesto al lado), y se copia a cada carro del padrón (sin el S/N, `sinCC`). Tareas: Revisión de soldaduras; Revisión de ejes, rodamientos y masas; Pintura (scripts/cargarCarrosEscalerasGeneral.js, cargado en 2027 con peso 100% para la tarjeta). Modelos nuevos PesosCarroEscaleras y FechaLimiteCarroEscaleras; la fecha total sigue en FechaLimiteEscaleras.carros, ahora arriba de las tarjetas. La General vieja (solo la fecha límite) quedó para porta bines y porta bolsones.
