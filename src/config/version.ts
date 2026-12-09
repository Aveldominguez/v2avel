// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.915';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "Nueva aerolínea: Air Malta, con A320 y sus bodegas. El compartimiento 1 lleva las bodegas 11, 12 y 13; el 3 la 31 y la 32; el 4 la 41 y la 42; y la 5 va en el bulk. Vuela como KM.",
  "Si ARION manda una compañía que todavía no está en la app, el aviso ya no te deja colgado: te dice que abras la escala con «Sin Marca», que lleva bodegas genéricas, y que lo reportes al terminar. Antes decía «elígela a mano» y no había nada que elegir.",
  "Seguimos detrás de la congelación. El pulso de la versión anterior ya cazó tres, con la hora exacta en que la app se quedó muerta: el 06/12 a las 19:12, y el 07/12 a las 19:11 y a las 20:09.",
  "Ahora la app late por dos sitios a la vez, en dos hilos distintos. Comparando los dos queda escrito de qué murió: si se atascó por dentro, que es un fallo nuestro, o si fue el móvil el que la mató por falta de memoria. Son dos averías distintas y hasta ahora se veían iguales.",
  "También apunta en qué pantalla se quedó muerta y cuánta memoria llevaba gastada.",
  "Y si bloqueas la pantalla del móvil ya no cuenta como congelación: el móvil para los relojes a propósito y eso daba falsas alarmas.",
];
