// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.916';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "Corregidos los tiempos de escala contra la hoja de la oficina: Pegasus A320 pasa de 45 a 50, el A321 de 65 a 60, el B737 de 45 a 50, y el B738 de Wizz de 40 a 45. Importa porque el tiempo de escala calcula la salida estimada, y con ella cuándo salta el aviso de puerta de carga.",
  "La rotación PC1101 / PC1102 de Pegasus lleva 55 minutos, no los 50 de su modelo. La app ya lo sabe, y lo reconoce mirando tanto el vuelo de llegada como el de salida.",
  "Los cargueros de Atlas y CMA CGM pasan a dos horas de escala.",
  "Aegean tiene un A321 a granel, sin cinta corrediza en las bodegas. Ya se puede elegir como modelo «A321 Granel», con sus compartimientos del 1 al 5 y las bodegas 11 🚪 y 12; 21, 22 y 23; 31, 32 y 33; 41 🚪 y 42; y la 51 en el bulk. El A321 normal se queda como estaba.",
  "La app arranca haciendo muchas menos peticiones. Media docena de partes de la pantalla preguntaban cada una por su cuenta qué permisos tienes, así que al abrir salían doce peticiones a la vez: con cobertura mala hacían cola y acababan cayéndose todas juntas. Ahora se pregunta una sola vez para todas.",
  "El diario ya no escribe cosas como «no volvió hasta 4803 min después». Lo dice en días y horas, y cuando el hueco es de días avisa de que ese número no mide la congelación, sino el tiempo que tardaste en volver a abrir la app.",
];
