// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.921';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "El desbloqueador de pantalla ahora apunta también cuando decide NO actuar, y qué vio. Lleva semanas vigilando cada dos segundos y no ha saltado ni una vez, con cuatro pantallas muertas por medio: o el fallo no es ése, o estaba desarmado y no había forma de saberlo. Su silencio no distinguía entre las dos cosas.",
  "El sospechoso concreto: la librería de ventanas deja a veces un envoltorio vacío colgando en la página, y uno solo basta para que el desbloqueador se calle toda la jornada. Si eso pasa con la pantalla apagada, ahora queda escrito como fallo. Si lo que la sostiene es un diálogo abierto de verdad y dura más de medio minuto, queda como aviso, que no cuenta como congelación. Y con la pantalla bien sigue sin apuntar nada: a partir de ahora el silencio significa una sola cosa.",
];
