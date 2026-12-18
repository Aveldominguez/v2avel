// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.933';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "Arreglada la pantalla que se ve entera y no responde a ningún toque. El 18/12 a las 15:41 la ventana del navegador midió -62 píxeles de alto: con eso no hay superficie donde aterrice un dedo, el toque no llega a ningún sitio y la app se queda con el último dibujo, perfecta y muerta. No estaba colgada: el hilo seguía vivo. Ahora se detecta y se empuja al navegador a rehacer la ventana en vez de tener que cerrar la app.",
  "Guardar ya no se queda quince segundos pensando cuando no hay servidor. La app lo sabía de sobra —lo enseña en el aviso rojo— pero el guardado lo intentaba igual porque sólo miraba si el móvil tenía red, y en la rampa red hay casi siempre; lo que no hay es respuesta. Ahora la escala se guarda en el móvil al instante y sube sola en cuanto vuelve el servidor. El 18/12 eso fueron 31 esperas en seco.",
  "La puerta alternativa ya entra estando dentro de una escala. Hasta ahora no se cambiaba nunca mientras hubiera una escala abierta, y como los cortes pasan justo trabajando, no entró ni una sola vez. Ahora se decide dentro de la escala y el cambio se aplica al cerrarla: nunca se recarga la app con la escala abierta.",
  "El listado de escalas del día ya está preparado antes de que lo pidas. Antes se bajaba en el momento de pulsar el botón, y sin cobertura te dejaba esperando; ahora se trae al abrir la escala nueva y, si hay lista guardada en el móvil, se enseña al instante mientras se actualiza por detrás.",
  "Al A321 de Wizz Air le faltaba el compartimiento 2. El A321 lleva la bodega delantera partida en dos, el 1 y el 2, y en la app sólo estaba el 1: las bodegas 21, 22 y 23 no se podían anotar en ninguna parte. Ya están. El A320 se queda como estaba: ése no tiene compartimiento 2 de verdad.",
];
