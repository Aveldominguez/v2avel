// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.891';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "El botón Guardar ahora dice qué ha pasado y se queda dicho: «Guardado 20:22» en verde si subió al servidor, «En el móvil 20:22» en naranja si quedó guardado aquí esperando cobertura. Y cuando por fin sube, cambia solo a verde. Antes era un parpadeo de un segundo que no daba tiempo a ver.",
  "El aviso de «no se ha podido comprobar con el servidor» ahora empieza diciendo lo que importa: lo que escribas SÍ se está guardando en el móvil. Lo único que no se hace sola es subirlo.",
  "Mercancía y correo actualizados con el cuadro de la oficina: TAP pasa a IAS, AJet llega a WFS2, y se añaden Croatia y Sky Up, que no estaban y no avisaban de nada. Añadidas también cinco cargueras: BBN, CMA CGM, Atlas Air, Atlas flores y Air Est.",
  "FedEx y Amazon ya rellenan solos la escala desde ARION. No lo hacían porque ARION los llama «TNT Airways» y «ASL Airlines»; eran 241 escalas al trimestre abriéndose en blanco, y FedEx además sin sus campos propios.",
  "Los vuelos privados (UFO) ya se reconocen como tales en vez de decir que falta una aerolínea en el catálogo.",
  "La conexión alternativa pasa a usarse SÓLO cuando la normal falla, y se vuelve a la normal en cuanto responde. Estar siempre en la alternativa hacía la app más lenta sin necesidad.",
  "Si algo falla, la app ahora lo apunta en el móvil con su hora y lo envía dentro del reporte de fallo. Así un bloqueo se puede diagnosticar en vez de adivinar.",
];
