// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.922';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "Arreglada la escala que se duplicaba al crearla sin cobertura. Pasaba así: al guardar una escala nueva, el móvil mandaba la escala sin identificador y dejaba que el servidor inventara uno. Si la conexión se cortaba justo después, la escala YA había entrado en el servidor, pero el móvil lo daba por fallido y la reintentaba; como volvía a ir sin identificador, el servidor inventaba otro y nacía una segunda escala. Por eso aparecían dos del mismo vuelo con unos segundos de diferencia, una de ellas vacía.",
  "Ahora la escala viaja con su identificador desde el primer intento, así que un reintento choca con la que ya existe en vez de crear otra. Y ese choque ya no se confunde con un fallo de red: antes se reintentaba diez veces, declaraba el servidor caído estando bien, y al final tiraba el envío sin marcar la escala como subida, con lo cual el rescatador la volvía a encolar sin parar.",
];
