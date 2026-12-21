// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.940';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "Las bodegas ya se pueden pintar desde el registro de anotaciones en vez de desde la escala entera, con el nombre de quien escribió cada valor que no sea tuyo. Viene APAGADO: se enciende en Administración → Interruptores de fase.",
  "Lo que estás escribiendo nunca se pisa: una anotación sólo cambia lo que hay en pantalla si es más nueva que lo último que tocaste.",
  "El interruptor es de este móvil y se apaga al instante, sin descargar nada: si algo no cuadra en jornada, se apaga y la app vuelve al comportamiento de siempre.",
  "Corregido: al abrir una escala desde otro móvil se volvía a anotar lo que ya estaba, poniendo tu nombre encima de lo que había escrito otra persona. Ahora un campo que firmó otro no se reanota nunca.",
  "Y tampoco se repiten las anotaciones: un móvil que abre una escala por primera vez le pregunta al servidor qué tiene ya anotado y manda sólo lo que falte.",
];
