// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.931';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "Encontrada la pantalla que se ve entera y no responde a ningún toque. El 18/12 a las 15:41 la ventana del navegador midió -62 píxeles de alto: con eso no hay superficie donde aterrice un dedo, el toque no llega a ningún sitio y la app se queda con el último dibujo en pantalla, perfecta y muerta. No era la app colgada: el hilo seguía vivo. Ahora se detecta y se empuja al navegador a rehacer la ventana en vez de tener que cerrar la app.",
  "El registro de toques dejaba por muerta la pantalla cada vez que se desplazaba la lista de bodegas o las fotos: 19 de las 21 anotaciones del primer día eran eso. Los arrastres ya no cuentan.",
];
