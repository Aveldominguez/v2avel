// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.932';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "Guardar ya no se queda quince segundos pensando cuando no hay servidor. La app sabía de sobra que no se llegaba —lo enseña en el aviso rojo— pero el guardado lo intentaba igual porque sólo miraba si el móvil tenía red, y en la rampa red hay casi siempre; lo que no hay es respuesta. Ahora, cuando no se llega, la escala se guarda en el móvil al instante y sube sola en cuanto vuelve el servidor.",
  "Y en cuanto un guardado falla de verdad, la app se entera en el acto en vez de tardar hasta un minuto en darse cuenta. Antes, en ese minuto, cabían cuatro esperas más.",
];
