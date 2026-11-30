// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.898';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "Guardar confirma AL INSTANTE que lo apuntado está en el móvil, sin esperar a que la subida termine. Con mala cobertura eso eran hasta 20 segundos mirando un botón que no reaccionaba. Ahora el botón se pone ámbar con la hora en cuanto lo tienes a salvo, y pasa a verde cuando sube.",
  "La app ya NO se recarga sola en mitad de una escala. El cambio entre conexión normal y alternativa provocaba recargas con el avión en puerta: ahora espera a que salgas de la escala, deja media hora entre cambios y comprueba el fallo dos veces antes de dar por mala la conexión buena.",
  "ARREGLADO un caso en que las hojas de carga ya subidas desaparecían de la pantalla tras recargar la app, y a partir de ahí saltaba sin parar el aviso de «guardado automático detenido». Los archivos nunca se perdieron —la protección hizo su trabajo— pero ahora tampoco se esconden.",
];
