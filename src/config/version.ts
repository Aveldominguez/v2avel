// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.914';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "La app ahora detecta también el bloqueo que impide ESCRIBIR, no sólo el que impide pulsar. Son dos cosas distintas por dentro y el desbloqueador sólo miraba una; ésta se le escapaba entera y ni siquiera quedaba apuntada.",
  "Y lleva un pulso: deja constancia de que sigue viva. Si se queda muerta del todo, al volver a abrirla queda escrito a qué hora dejó de responder y cuánto tardó en volver. Antes, una congelación que no terminaba no dejaba ni rastro.",
  "Los errores se apuntan en el diario al instante. Antes se agrupaban para no dar tirones, y eso hacía que lo último —justo lo que explica un bloqueo— se perdiera al cerrar la app.",
];
