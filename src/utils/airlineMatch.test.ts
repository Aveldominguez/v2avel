import { describe, it, expect } from 'vitest';
import { matchAirlineByArionName, matchAirlineByFlightNumber, esAviacionPrivada, normalizeAirlineName } from './airlineMatch';
import { AIRLINES, AIRLINE_PREFIXES } from '@/types/turnaround';

const match = (arion: string) => matchAirlineByArionName(arion, AIRLINES)?.code ?? null;
/** El catálogo tal como lo recibe la escala: con el prefijo de cada compañía. */
const lista = AIRLINES.map((a) => ({ ...a, prefix: AIRLINE_PREFIXES[a.code] }));

describe('normalizeAirlineName', () => {
  it('quita espacios, puntos y guiones bajos', () => {
    expect(normalizeAirlineName('A Jet')).toBe('AJET');
    expect(normalizeAirlineName('A_JET')).toBe('AJET');
    expect(normalizeAirlineName('Alba Star S.A.')).toBe('ALBASTARSA');
  });
});

describe('matchAirlineByArionName · nombres reales de ARION', () => {
  it('resuelve A Jet, que era el caso roto (ARION escribe "AJET" sin espacio)', () => {
    expect(match('AJET')).toBe('A_JET');
    expect(match('A JET')).toBe('A_JET');
  });

  it('mantiene las aerolíneas que ya funcionaban', () => {
    expect(match('TRANSAVIA FRANCE')).toBe('TRANSAVIA');
    expect(match('AEGEAN AIRLINES SA')).toBe('AEGEAN');
    expect(match('TAP')).toBe('TAP');
    expect(match('ITA')).toBe('ITA');
    expect(match('AIR CANADA')).toBe('AIR_CANADA');
    expect(match('WIZZ AIR MALTA')).toBe('WIZZ');
    expect(match('WIZZ AIR MALTA LTD')).toBe('WIZZ');
    expect(match('WIZZAIR MALTA')).toBe('WIZZ');
    expect(match('WIZZ AIR LTD')).toBe('WIZZ');
    expect(match('AZUL BRAZILIAN AIRLI')).toBe('AZUL');
    expect(match('ALBA STAR S.A.')).toBe('ALBASTAR');
  });

  it('no confunde Air Canada con Air Canada Cargo', () => {
    expect(match('AIR CANADA CARGO')).toBe('AIR_CANADA_CARGO');
  });

  it('no inventa una aerolínea cuando el nombre no es de ninguna', () => {
    expect(match('IBERIA')).toBeNull();
    expect(match('RYANAIR')).toBeNull();
    expect(match('')).toBeNull();
  });

  it('no cruza por coincidencias demasiado cortas', () => {
    // "A" o "AC" aparecen dentro de muchos nombres: no deben resolver nada.
    expect(match('A')).toBeNull();
    expect(match('AC')).toBeNull();
  });
});

describe('matchAirlineByArionName · ARION manda el código IATA en vez del nombre', () => {
  const conCodigo = AIRLINES.map(a => ({ ...a, prefix: AIRLINE_PREFIXES[a.code] ?? '' }));
  const porCodigo = (arion: string) => matchAirlineByArionName(arion, conCodigo)?.code ?? null;

  it('resuelve Pegasus por su código, que era el caso roto', () => {
    expect(porCodigo('PC')).toBe('PEGASUS');
  });

  it('resuelve otros códigos de dos letras', () => {
    expect(porCodigo('TP')).toBe('TAP');
    expect(porCodigo('TO')).toBe('TRANSAVIA');
    expect(porCodigo('GQ')).toBe('SKYEXPRESS');
  });

  it('no resuelve un código compartido por dos compañías', () => {
    // "AC" es Air Canada y Air Canada Cargo: mejor vacío que la equivocada.
    expect(porCodigo('AC')).toBeNull();
  });

  it('no resuelve códigos de una sola letra', () => {
    expect(porCodigo('A')).toBeNull();
    expect(porCodigo('W')).toBeNull();
  });

  it('el nombre completo sigue mandando sobre el código', () => {
    expect(porCodigo('PEGASUS AIRLINES')).toBe('PEGASUS');
    expect(porCodigo('AIR CANADA CARGO')).toBe('AIR_CANADA_CARGO');
  });
});

describe('matchAirlineByArionName · erratas de ARION', () => {
  it('resuelve "PEGAGUS AIRLINES", que es como ARION escribe Pegasus (con G)', () => {
    // Dato real de scheduled_flights: todos los vuelos PC vienen así.
    expect(match('PEGAGUS AIRLINES')).toBe('PEGASUS');
  });

  it('aguanta otras erratas de una letra', () => {
    expect(match('ICELANDAIF')).toBe('ICELANDAIR');
    expect(match('EUROWINHS')).toBe('EUROWINGS');
  });

  it('no tapa una errata que ademas recorta o alarga el nombre', () => {
    // Se tolera una letra cambiada, no un nombre distinto: 'TRANSAVIE FRANCE'
    // tiene la errata Y el pais, y ahi ya no hay forma de estar seguro.
    // 'TRANSAVIA FRANCE', que es lo que manda ARION de verdad, sigue cruzando.
    expect(match('TRANSAVIA FRANCE')).toBe('TRANSAVIA');
  });

  it('sigue sin inventarse una aerolínea que no está en el catálogo', () => {
    expect(match('IBERIA')).toBeNull();
    expect(match('RYANAIR')).toBeNull();
    expect(match('LUFTHANSA')).toBeNull();
    expect(match('BRITISH AIRWAYS')).toBeNull();
    expect(match('VUELING')).toBeNull();
  });

  it('ninguna aerolínea del catálogo se cruza con otra', () => {
    // Si dos nombres reales quedasen a distancia de errata, el cruce sería
    // una lotería: se comprueba que cada una se resuelve a sí misma.
    const fallos = AIRLINES.filter(a => match(a.name) !== a.code).map(a => a.name);
    expect(fallos).toEqual([]);
  });
});

describe('las cargueras, cruzadas con lo que manda ARION de verdad', () => {
  /*
   * Nombres y códigos sacados del histórico real de `scheduled_flights`
   * (septiembre-noviembre de 2026). Si el cruce falla, la escala se abre sin
   * aerolínea, sin modelo y sin matrícula, y el agente los teclea a mano con
   * el avión ya en puerta.
   */
  const catalogo = AIRLINES.map(a => ({ ...a, prefix: AIRLINE_PREFIXES[a.code] }));

  it('«ATLAS AIR» cruza con Atlas Air, no con la de flores', () => {
    // Las dos existen y se parecen; gana la coincidencia exacta del nombre.
    expect(matchAirlineByArionName('ATLAS AIR', catalogo)?.code).toBe('ATLAS');
  });

  it('«AIR EAST» cruza con Air Est pese a la errata de ARION', () => {
    // 103 vuelos en dos meses y medio dependen de esta letra de diferencia.
    expect(matchAirlineByArionName('AIR EAST', catalogo)?.code).toBe('AIR_EST');
  });
});

describe('cruce por el número de vuelo, cuando el nombre de ARION no sirve', () => {
  const cat = AIRLINES.map(a => ({ ...a, prefix: AIRLINE_PREFIXES[a.code] }));
  const porVuelo = (fn: string) => matchAirlineByFlightNumber(fn, cat)?.code ?? null;

  it('rescata a FedEx, que ARION llama «TNT AIRWAYS S.A.»', () => {
    // 130 escalas en dos meses y medio se abrían sin aerolínea y, por tanto,
    // sin el juego de campos propio de FedEx.
    expect(matchAirlineByArionName('TNT AIRWAYS S.A.', cat)).toBeNull();
    expect(porVuelo('3V4407')).toBe('FEDEX');
    expect(porVuelo('3V4812')).toBe('FEDEX');
  });

  it('rescata a Amazon, que ARION llama «ASL AIRLINES»', () => {
    expect(matchAirlineByArionName('ASL AIRLINES', cat)).toBeNull();
    expect(porVuelo('ABR2202')).toBe('AMAZON');
  });

  it('gana el prefijo más largo: WS014 es WestJet, no Wizz', () => {
    expect(porVuelo('WS014')).toBe('WESTJET');
    expect(porVuelo('W43171')).toBe('WIZZ');
  });

  it('el prefijo tiene que ir seguido de número: AEG471 no es Aegean', () => {
    // Aegean es «A». Sin esta regla se quedaría con los vuelos de Air Est.
    expect(porVuelo('AEG471')).toBe('AIR_EST');
    expect(porVuelo('A34034')).toBe('AEGEAN');
  });

  it('si dos compañías comparten prefijo no se elige a cara o cruz', () => {
    // Air Canada y Air Canada Cargo son las dos «AC»: mejor vacío que mal.
    expect(porVuelo('AC2324')).toBeNull();
  });

  it('un número que no es de nadie no cruza con nadie', () => {
    expect(porVuelo('UFO2564')).toBeNull();
    expect(porVuelo('')).toBeNull();
  });

  it('los vuelos privados se reconocen por el nombre y por el número', () => {
    // 604 en dos meses y medio. No son una compañía que falte: son aviación
    // general, y esta división no la trabaja.
    expect(esAviacionPrivada('DEFAULT AIRLINE')).toBe(true);
    expect(esAviacionPrivada('', 'UFO2564')).toBe(true);
    expect(esAviacionPrivada('AIR EAST', 'AEG471')).toBe(false);
    // «UFO» tiene que ir seguido de número, no vale cualquier cosa.
    expect(esAviacionPrivada('', 'UFOLANDIA')).toBe(false);
  });
});

describe('Air Malta y Wizz Air Malta no se pisan', () => {
  it('Air Malta a secas es Air Malta', () => {
    expect(match('AIR MALTA')).toBe('AIR_MALTA');
    expect(match('AIRMALTA')).toBe('AIR_MALTA');
  });

  it('KM Malta Airlines, que heredó la operación, entra por el número de vuelo', () => {
    // ARION la llama por su nombre nuevo, que no se parece a "Air Malta".
    // Por nombre no cruza, y es el segundo intento —el número de vuelo— el
    // que la resuelve. Es la misma red que ya salva a FedEx ("TNT AIRWAYS").
    expect(match('KM MALTA AIRLINES')).not.toBe('WIZZ');
    // Los dos vuelos reales del 07/12/2026, vistos en ARION.
    expect(matchAirlineByFlightNumber('KM586', lista)?.code).toBe('AIR_MALTA');
    expect(matchAirlineByFlightNumber('KM587', lista)?.code).toBe('AIR_MALTA');
    expect(matchAirlineByFlightNumber('KM0586', lista)?.code).toBe('AIR_MALTA');
  });

  it('y el número de vuelo de Wizz no se va a Air Malta', () => {
    expect(matchAirlineByFlightNumber('W46207', lista)?.code).toBe('WIZZ');
  });

  it('pero Wizz Air Malta sigue siendo Wizz, que es quien opera el vuelo', () => {
    expect(match('WIZZ AIR MALTA')).toBe('WIZZ');
    expect(match('WIZZ AIR MALTA LTD')).toBe('WIZZ');
  });
});
