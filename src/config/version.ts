// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.907';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "ARREGLADO: el botón Guardar se quedaba inservible el resto de la escala si una foto se quedaba subiendo a medias, y sólo se recuperaba cerrando la app del todo. Al salir de la pantalla ya se sueltan las subidas pendientes, y si alguna se queda atascada más de tres minutos se desatasca sola.",
  "Esto es lo que estaba detrás de «no me deja registrar horas y tengo que cerrar la aplicación». Quedó en el diario del móvil: «Guardar bloqueado: 1 subida a medias», dos veces en la misma escala con media hora de diferencia.",
];
