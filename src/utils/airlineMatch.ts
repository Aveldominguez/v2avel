// Cruce entre el nombre de aerolínea que publica ARION y el catálogo de la app.
//
// ARION no usa códigos IATA: escribe nombres libres y con formatos dispares
// ("AJET", "WIZZ AIR MALTA", "ALBA STAR S.A.", "AZUL BRAZILIAN AIRLI"…). El
// cruce se hacía comparando cadenas tal cual, así que "AJET" no encontraba
// "A Jet" por el espacio y la escala se quedaba sin aerolínea, sin modelo y
// sin matrícula.

export interface AirlineLike {
  code: string;
  name: string;
  shortName?: string;
  /**
   * Código IATA de la compañía (el prefijo de sus números de vuelo: PC, TP,
   * W6…). ARION no siempre manda el nombre: en algunos vuelos manda sólo este
   * código, y entonces es lo único con lo que se puede cruzar.
   */
  prefix?: string;
}

/** Deja solo letras y números en mayúsculas: "Alba Star S.A." → "ALBASTARSA". */
export const normalizeAirlineName = (s: string): string =>
  (s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * Distancia de edición entre dos cadenas, con tope: en cuanto se pasa de
 * `tope` se deja de calcular y se devuelve tope + 1. Sirve para aguantar las
 * erratas de ARION sin ponerse a comparar nombres que no se parecen en nada.
 */
export const editDistance = (a: string, b: string, tope: number): number => {
  if (Math.abs(a.length - b.length) > tope) return tope + 1;
  let fila = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i];
    let mejor = i;
    for (let j = 1; j <= b.length; j++) {
      const coste = a[i - 1] === b[j - 1] ? 0 : 1;
      nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + coste);
      if (nueva[j] < mejor) mejor = nueva[j];
    }
    if (mejor > tope) return tope + 1;
    fila = nueva;
  }
  return fila[b.length];
};

/** Erratas que se toleran según lo largo que sea el nombre. */
const erratasPermitidas = (largo: number): number => (largo >= 10 ? 2 : largo >= 6 ? 1 : 0);

// Por debajo de esta longitud no se acepta una coincidencia parcial: "A" o "AC"
// aparecen dentro de media lista y cruzarían con la compañía equivocada.
const MIN_PARCIAL = 4;

/**
 * Busca la aerolínea del catálogo que corresponde al nombre de ARION.
 * Devuelve su código interno, o null si no hay una coincidencia fiable.
 */
export function matchAirlineByArionName<T extends AirlineLike>(
  arionName: string,
  airlines: T[],
): T | null {
  const arion = normalizeAirlineName(arionName);
  if (!arion) return null;

  const candidatos = airlines.map((a) => ({
    a,
    code: normalizeAirlineName(a.code),
    name: normalizeAirlineName(a.name),
    short: normalizeAirlineName(a.shortName ?? ''),
    prefix: normalizeAirlineName(a.prefix ?? ''),
  }));

  // 1. Coincidencia exacta con el código, el nombre o el nombre corto.
  const exacto = candidatos.find(
    (c) => arion === c.code || arion === c.name || (c.short && arion === c.short),
  );
  if (exacto) return exacto.a;

  // 2. Código IATA de la compañía ("PC" = Pegasus). Cuando ARION manda el
  //    código en vez del nombre no hay nada más con lo que cruzar, y por abajo
  //    no entra: con dos letras no se permite coincidencia parcial.
  //    Sólo vale si ese código es de UNA sola compañía: "AC" es a la vez Air
  //    Canada y Air Canada Cargo, y ahí es mejor no rellenar que acertar a
  //    medias. Tampoco valen los de una letra (Aegean "A", Wizz "W"), que
  //    cruzarían con cualquier cosa.
  if (arion.length >= 2) {
    const porCodigo = candidatos.filter((c) => c.prefix.length >= 2 && c.prefix === arion);
    if (porCodigo.length === 1) return porCodigo[0].a;
  }

  // 3. Parcial: ARION suele añadir el país o la forma jurídica ("WIZZ AIR MALTA",
  //    "ALBA STAR S.A."), o recortar el nombre ("AZUL BRAZILIAN AIRLI").
  //    Se prefiere la coincidencia más larga, que es la más específica.
  //    Se exige longitud mínima EN AMBOS lados: con un nombre de ARION de una
  //    o dos letras, cualquier compañía lo contiene y resolvería una al azar.
  if (arion.length < MIN_PARCIAL) return null;

  //    Y una trampa real: "WIZZ AIR MALTA" contiene a la vez "WIZZ AIR" y
  //    "AIR MALTA", que son DOS compañías del catálogo, y por longitud ganaba
  //    Air Malta. Wizz Air Malta es la filial maltesa de Wizz y opera buena
  //    parte de sus vuelos en Madrid, así que eso le robaba a Wizz esos vuelos
  //    y le ponía las bodegas y la mercancía de otra compañía.
  //
  //    Lo que los distingue es DÓNDE empieza la coincidencia: ARION escribe
  //    primero el nombre del operador y le añade detrás el país o la forma
  //    jurídica ("WIZZ AIR malta", "ALBA STAR s.a.", "AZUL brazilian airli").
  //    Así que una coincidencia pegada al principio manda sobre una que
  //    aparece por el medio, y sólo entre las que empiezan igual decide la
  //    longitud.
  const pegadaAlPrincipio = (clave: string): boolean =>
    arion.startsWith(clave) || clave.startsWith(arion);

  const parciales = candidatos
    .flatMap((c) => {
      const claves = [c.name, c.short, c.code].filter((k) => k.length >= MIN_PARCIAL);
      const dentro = claves.filter((k) => arion.includes(k) || k.includes(arion));
      if (!dentro.length) return [];
      const ancladas = dentro.filter(pegadaAlPrincipio);
      const elegida = (ancladas.length ? ancladas : dentro)
        .reduce((mejor, k) => (k.length > mejor.length ? k : mejor));
      return [{ a: c.a, peso: elegida.length, anclada: ancladas.length > 0 }];
    })
    .sort((x, y) => Number(y.anclada) - Number(x.anclada) || y.peso - x.peso);

  if (parciales[0]) return parciales[0].a;

  // 4. Último recurso: el nombre de ARION trae una errata. Caso real: publica
  //    "PEGAGUS AIRLINES", con G en vez de S, y así ni coincide entero ni se
  //    contiene por ningún lado, de modo que esos vuelos se quedaban sin
  //    aerolínea, sin modelo y sin matrícula.
  //
  //    Se admite una letra de diferencia (dos en nombres largos) y se exige
  //    que gane UNA sola compañía: si dos quedan a la misma distancia no se
  //    elige a cara o cruz, se deja vacío.
  const cercanos = candidatos
    .flatMap((c) => {
      const claves = [c.name, c.short, c.code].filter((k) => k.length >= 6);
      const distancias = claves.map((k) => {
        const tope = erratasPermitidas(Math.max(k.length, arion.length));
        return tope === 0 ? Infinity : editDistance(arion, k, tope);
      });
      const mejor = Math.min(...distancias, Infinity);
      const tope = erratasPermitidas(arion.length);
      return mejor <= tope ? [{ a: c.a, dist: mejor }] : [];
    })
    .sort((x, y) => x.dist - y.dist);

  if (cercanos.length === 1) return cercanos[0].a;
  if (cercanos.length > 1 && cercanos[0].dist < cercanos[1].dist) return cercanos[0].a;

  return null;
}

/**
 * Aviación privada.
 *
 * ARION mete los vuelos privados con el nombre «DEFAULT AIRLINE» y números
 * que empiezan por UFO. No es una compañía que falte en el catálogo: es
 * aviación general, y esta división no la trabaja. Son 604 vuelos en dos
 * meses y medio, unos ocho al día.
 *
 * Decir «esa aerolínea no está en el catálogo» mandaba al agente a buscar
 * una compañía inexistente. Lo útil es decirle que ese vuelo no es suyo.
 */
export const esAviacionPrivada = (arionName: string, flightNumber = ''): boolean =>
  normalizeAirlineName(arionName) === 'DEFAULTAIRLINE'
  || /^UFO[0-9]/.test(normalizeAirlineName(flightNumber));

/**
 * Cruce por el PREFIJO DEL NÚMERO DE VUELO, cuando el nombre no sirve.
 *
 * ARION llama a las compañías como le parece, y hay dos que nunca cruzaban:
 * FedEx le llega como «TNT AIRWAYS S.A.» —la aerolínea europea que FedEx
 * compró— y Amazon como «ASL AIRLINES», que es quien le vuela. Entre las dos,
 * 241 vuelos en dos meses y medio abriéndose sin aerolínea y, en el caso de
 * FedEx, sin su juego de campos propio.
 *
 * No hace falta inventar nada: la app YA sabe que FedEx vuela como 3V y
 * Amazon como ABR, porque está en su tabla de prefijos. Basta con mirar el
 * número de vuelo.
 *
 * Gana el prefijo MÁS LARGO que encaje, porque los hay contenidos en otros:
 * «WS014» empieza por W (Wizz) y por WS (WestJet), y el bueno es WestJet.
 * Y si dos compañías comparten prefijo —Air Canada y Air Canada Cargo son
 * las dos «AC»— no se elige a cara o cruz: se deja vacío.
 */
export function matchAirlineByFlightNumber<T extends AirlineLike>(
  flightNumber: string,
  airlines: T[],
): T | null {
  const vuelo = normalizeAirlineName(flightNumber);
  if (!vuelo) return null;

  const conPrefijo = airlines
    .filter((a) => (a.prefix ?? '').trim() !== '')
    .map((a) => ({ a, p: normalizeAirlineName(a.prefix as string) }))
    // El prefijo tiene que ir seguido de un número: si no, «A» cruzaría con
    // «AEG471» y Aegean se quedaría con los vuelos de Air Est.
    .filter(({ p }) => p.length > 0 && vuelo.startsWith(p) && /^[0-9]/.test(vuelo.slice(p.length)));

  if (conPrefijo.length === 0) return null;

  const masLargo = Math.max(...conPrefijo.map(({ p }) => p.length));
  const finalistas = conPrefijo.filter(({ p }) => p.length === masLargo);
  return finalistas.length === 1 ? finalistas[0].a : null;
}
