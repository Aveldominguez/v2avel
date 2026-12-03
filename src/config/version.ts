// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.903';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "ARREGLADO el bloqueo que obligaba a cerrar la app: la pantalla se veía bien pero no respondía ningún botón. Pasaba cuando una ventana emergente desaparecía sin llegar a cerrarse del todo y dejaba la página apagada. Ahora la app lo detecta y la vuelve a encender sola en cuatro segundos.",
  "Y queda apuntado en el diario cada vez que ocurre, con su hora y su pantalla, para poder ir a por la causa de raíz.",
];
