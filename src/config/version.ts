// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.928';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "Ya no hace falta teclear el número de vuelo para empezar una escala. En Nueva Escala hay un botón, «Elegir del listado», que abre las llegadas de la jornada. Se abre por hora de llegada pero empezando por el avión que viene ahora: lo que está por llegar arriba y en orden, y debajo lo ya llegado, de lo más reciente hacia atrás. Un vuelo que aterrizó hace menos de tres cuartos de hora sigue contando como de ahora, porque la escala se empieza con el avión ya en puerta.",
  "Cada línea trae la hora, el vuelo, el origen, el avión, la matrícula, el puesto y el vuelo de salida. La hora es la estimada, que es a la que el avión llega de verdad; cuando se aparta un cuarto de hora o más de la de pizarra, aparece también la programada debajo. Al elegir un vuelo se rellena todo solo, igual que si lo hubieras escrito. Se busca por vuelo, matrícula, puesto u origen, marca los vuelos de los que ya tienes escala abierta, y la lista queda guardada en el móvil: sin cobertura sigue saliendo la última buena, diciendo de qué hora es.",
];
