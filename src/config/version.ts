// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.894';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "ARREGLADO: Atlas Air, BBN y CMA CGM no mostraban ningún modelo de avión, así que no se podía ni empezar la escala. Atlas lleva ya sus aviones reales (B747-400F y B767F). Y si alguna compañía se queda sin modelos, ahora sale el genérico en vez de bloquear.",
  "Nuevo en el menú: «Enviar diario de fallos». Un toque, sin escribir nada ni hacer capturas, y el administrador recibe lo que la app lleva apuntado. NO hace falta pulsarlo en el momento del fallo: guarda una jornada entera, así que puedes mandarlo al acabar el turno.",
  "La app detecta sola cuándo se queda congelada y apunta cuántos segundos estuvo sin responder. Antes eso sólo se sabía si alguien lo contaba.",
  "El propio diario ya no puede ser la causa de un tirón: antes escribía en el móvil cada vez que apuntaba algo y, con la red fallando, eso son decenas de escrituras seguidas.",
];
