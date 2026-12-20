// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.936';

/*
 * Lo que está publicado ahora mismo es la 4.933, así que esta lista recoge
 * también lo de la 4.934 y la 4.935: en el móvil sólo se ve la lista de la
 * última versión.
 */
export const APP_CHANGELOG: string[] = [
  "Encontrado por fin por qué la pantalla deja de responder sin que la app se cuelgue: el navegador del móvil se queda con la ventana en un alto imposible (el viernes, 440 x -33.554.432 píxeles) y entonces los toques no aterrizan en ningún sitio, aunque se siga viendo todo bien.",
  "Antes la app lo detectaba y empujaba la ventana con cuidado, pero el viernes estuvo empujando trece minutos sin conseguir nada. Ahora insiste más fuerte: rehace la pantalla entera por dentro, y si al minuto sigue sin responder se recarga sola. Lo que estuviera escrito ya está guardado, así que no se pierde nada: es lo mismo que cerrar y abrir la app a mano, pero sin esperar a darse cuenta.",
  "Mientras la ventana siga rota, el diario lo va apuntando cada medio minuto, para saber qué pasó sin tener que adivinarlo.",
  "A partir de ahora cada dato que se escribe queda firmado con quién lo escribió. Todavía no se ve en pantalla: es el primer paso para que varias personas puedan rellenar la misma escala a la vez y se vea de quién es cada cosa.",
  "La app deja una marca en dos sitios distintos y al arrancar los compara, para distinguir si se borró el icono y se volvió a añadir, o si el móvil tiró los datos por su cuenta. Y avisa cuando el almacenamiento va apretado.",
  "IMPORTANTE: si la app se queda sin responder, ciérrala deslizando hacia arriba, NO la borres de la pantalla de inicio. Borrar el icono borra también todo lo que el móvil tenga sin subir.",
];
