// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.918';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "El diario ya dice con qué versión de la app se escribió cada tramo, y el reporte añade cuatro líneas del móvil: versión, si está instalada en la pantalla de inicio, si la sirve el service worker y cuánta memoria gasta. Sin eso no se podía saber si un fallo era un fallo o un móvil con una versión vieja.",
  "El contador del reporte ya sólo cuenta lo NUEVO. Antes el diario arrastraba la congelación del 9 de diciembre en todos los envíos y cada reporte parecía traer una congelación nueva.",
  "Al arrancar, la app deja escrito siempre cómo acabó la vez anterior, aunque todo fuera bien. Si el hilo de la pantalla llegó vivo hasta el final lo dice, y eso descarta de golpe que un bloqueo fuera un atasco.",
];
