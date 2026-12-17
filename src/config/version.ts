// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.919';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "La app se actualiza sola al abrirla. Hasta ahora había que ver el banner de arriba y pulsarlo, y con el avión en puerta nadie lo pulsa: había móviles dando vueltas con paquetes de hace semanas. Ahora, si al abrir hay versión nueva, se la trae y arranca con ella.",
  "No lo hace nunca con una escala abierta en pantalla, ni con la app ya abierta, ni sin llegar al servidor, y sólo lo intenta UNA vez por versión: si no entra, se rinde y deja el banner de siempre. Tampoco borra la copia que permite trabajar sin cobertura.",
  "La versión se pinta entera. Antes se recortaba y la 4.920 habría salido como «4.92», que se lee igual que otra versión distinta; a la hora de mandar un fallo eso impide saber de qué paquete viene.",
];
