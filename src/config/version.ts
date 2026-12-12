// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.917';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "Ajustados los tiempos de escala de cinco aviones que los tenían demasiado cortos, sacados de la programación de ARION: Croatia A220 pasa de 45 a 85, Sky Express A320 de 40 a 55, el 737 MAX de A Jet de 45 a 60, Nile Air A320 de 40 a 50 y Eurowings A320 de 40 a 45. Todos estaban por debajo de la escala más rápida que se ha hecho nunca con ese avión, así que la salida estimada salía siempre optimista y el aviso de bodegas saltaba antes de tiempo.",
  "Si de calzos a calzos sale un tiempo que no pudo pasar, la app te lo pregunta debajo de la hora de calzos de salida. No bloquea nada ni corrige nada: sólo avisa, porque esa hora es la que se manda a la compañía. En el histórico había una escala de Wizz de 10 minutos y otra de 13, y nadie se enteró.",
  "Corregidos los tiempos de escala contra la hoja de la oficina: Pegasus A320 pasa de 45 a 50, el A321 de 65 a 60, el B737 de 45 a 50, y el B738 de Wizz de 40 a 45.",
  "La rotación PC1101 / PC1102 de Pegasus lleva 55 minutos, no los 50 de su modelo. La app lo reconoce mirando tanto el vuelo de llegada como el de salida.",
  "Los cargueros de Atlas y CMA CGM pasan a dos horas de escala.",
  "Aegean tiene un A321 a granel, sin cinta corrediza en las bodegas. Ya se puede elegir como modelo «A321 Granel», con las bodegas 11 🚪 y 12; 21, 22 y 23; 31, 32 y 33; 41 🚪 y 42; y la 51 en el bulk.",
  "La app arranca haciendo muchas menos peticiones. Media docena de partes de la pantalla preguntaban cada una por su cuenta qué permisos tienes, así que al abrir salían doce a la vez y con cobertura mala se caían todas juntas.",
  "El diario ya no escribe cosas como «no volvió hasta 4803 min después»: lo dice en días y horas.",
];
