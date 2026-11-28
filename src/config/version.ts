// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.885';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "ARREGLADO el bloqueo que obligaba a cerrar la app: un fallo de red de un segundo se interpretaba como «esta cuenta no tiene acceso» y además se guardaba en el móvil, así que cerrar y volver a abrir no servía de nada. Ahora un fallo se trata como fallo y nunca se guarda.",
  "Si la conexión alternativa deja de responder, la app vuelve sola a la conexión normal. Y en la pantalla de bloqueo hay un botón para hacerlo a mano, para no quedarse nunca encerrado.",
  "Los avisos ya no salen en mitad de la pantalla: pasan abajo, se quitan solos a los 5 segundos y no hace falta buscar la X. Además dejaban un trozo del centro sin responder al dedo aunque no hubiera ningún aviso; eso también está corregido.",
  "El recuadro del tiempo ya no salta al centro cuando se abre el teclado: se esconde mientras escribes y vuelve al cerrarlo.",
];
