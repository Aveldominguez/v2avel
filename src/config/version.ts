// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.942';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "Guardar ya no se bloquea porque una foto siga subiendo. Se guarda, se avisa de cuántas quedan, y cada archivo entra solo en la escala en cuanto termina de subir.",
  "Si una subida se queda colgada, ahora se suelta aunque haya otras moviéndose. Antes dos fotos a la vez se turnaban para reiniciar el plazo y la subida atascada no se soltaba nunca.",
  "El archivo no se pierde en ningún caso: sigue en el móvil y vuelve con «Recuperar archivos».",
  "Primer paso de la fase 3: las horas también pueden dejar su fila en el registro, con tu nombre y el momento en que las escribiste. Viene APAGADO y en pantalla no cambia nada; se enciende en Administración → Interruptores de fase.",
];
