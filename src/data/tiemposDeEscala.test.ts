import { describe, it, expect } from 'vitest';
import { AIRCRAFT_MODELS } from '@/data/aircraftModels';

/**
 * La hoja TURNAROUND TIMES de la oficina, puesta aquí entera.
 *
 * Foto del 12/12/2026, incluidas las cifras corregidas a bolígrafo. Esto no
 * es decoración: el tiempo de escala fija la salida estimada cuando sólo se
 * tienen los calzos de llegada, y con ella CUÁNDO SALTA EL AVISO DE PUERTA DE
 * CARGA. Cinco minutos de más o de menos mueven ese aviso.
 *
 * Al contrastarla, la app tenía mal los tres de Pegasus (45/65/45 en vez de
 * 50/60/50) y el B738 de Wizz (40 en vez de 45).
 *
 * Lo que NO está en la hoja no se comprueba aquí: queda dicho abajo, para no
 * dar por respaldado lo que nadie ha confirmado.
 */
const HOJA: Array<[string, string, number, number | undefined]> = [
  // aerolínea,        modelo,      escala, limpieza
  ['AEGEAN',           'A320',          50, 12],
  ['AEGEAN',           'A321',          55, 15],
  ['AIR_CANADA',       'B777',          85, undefined],
  ['AIR_CANADA',       'A333',          90, undefined],   // la hoja dice A330
  ['AIR_CANADA',       '787-800',       85, 25],
  ['AIR_CANADA',       '787-900',       95, 25],
  ['ALBASTAR',         'B737',          50, undefined],
  ['ICELANDAIR',       'A320',          50, undefined],
  ['ITA',              'A220',          45, undefined],   // la hoja: A220/319
  ['ITA',              'A319',          45, undefined],
  ['ITA',              'A320',          50, undefined],   // la hoja: A320/321
  ['ITA',              'A321',          50, undefined],
  ['PEGASUS',          'A320',          50, undefined],
  ['PEGASUS',          'A321',          60, undefined],
  ['PEGASUS',          'B737',          50, undefined],
  ['TAP',              'EMB90',         45, undefined],
  ['TAP',              'EMB95',         45, undefined],
  ['TAP',              'A319',          45, undefined],
  ['TAP',              'A320',          45, undefined],
  ['TAP',              'A321',          50, 5],
  ['TRANSAVIA',        '737-800',       45, undefined],   // la hoja: B737
  ['WIZZ',             'A320',          40, undefined],
  ['WIZZ',             'A321',          45, undefined],
  ['WIZZ',             'B737',          45, undefined],   // la hoja: B738
  ['AZUL',             'B767',         105, undefined],
  ['AZUL',             'A339',         105, undefined],
  ['AMAZON',           'B734',          75, undefined],
];

describe('los tiempos de escala coinciden con la hoja de la oficina', () => {
  it.each(HOJA)('%s %s → %i min', (aerolinea, modelo, minutos, limpieza) => {
    const m = (AIRCRAFT_MODELS[aerolinea] ?? []).find((x) => x.model === modelo);
    expect(m, `falta ${aerolinea} ${modelo}`).toBeTruthy();
    expect(m!.turnaroundMinutes).toBe(minutos);
    if (limpieza !== undefined) expect(m!.cleaningMinutes).toBe(limpieza);
  });
});

/*
 * LO QUE LA HOJA NO DICE, y por tanto en la app es una estimación sin
 * respaldo. Está aquí escrito para que se sepa, no para darlo por bueno:
 *
 *  - Pegasus PC1101/PC1102 llevan 55 min a mano en la hoja, una excepción POR
 *    VUELO que la app no sabe hacer: sólo sabe de modelos.
 *  - Atlas aparece en la hoja («B744/747») SIN tiempo. La app usa 120 y 90.
 *  - «CMA MGT = 02:00 HRS», escrito a mano. La app tiene CMA CGM en 90 min.
 *  - Aerolíneas que no salen en la hoja: A Jet, WestJet, Dan Air, Air Malta,
 *    Eurowings, Croatia, Air Est, BBN, Nile Air, Sky Express, SkyUp, FedEx.
 *  - Modelos que no salen: el A321 Granel de Aegean y el 321 Granel de TAP,
 *    el A321 XLR de Wizz, el B787-8 de Azul, el A320 y el A321 de Transavia.
 *
 * Y tres reglas de la hoja que son de códigos de retraso, no de tiempos, y
 * que la app no aplica:
 *  - Aegean: los retrasos de menos de 4 min se suman al código principal.
 *  - Un retraso de STD/ETD +5 min no lleva código.
 *  - MGT 4 min de cortesía → sin retraso → CM DL/06.
 */

/*
 * PROVISIONALES: sacados de la programación de ARION, no de la hoja.
 *
 * El método lo propuso el supervisor y está comprobado: en las doce
 * compañías que SÍ están en la hoja y tienen 3 escalas o más, lo que ARION
 * programa (STD menos STA) es exactamente el valor de la hoja o exactamente
 * cinco minutos más. Nunca otra cosa, y NUNCA por debajo.
 *
 * Se ve el porqué: TAP programa todo a 50 aunque la hoja dé 45 a los
 * pequeños, y Wizz programa 45 para A320 y A321 aunque la hoja dé 40 al
 * A320. La compañía usa un horario plano por flota y la hoja de handling
 * afina más.
 *
 * Así que el estándar está entre ARION−5 y ARION, y se toma el extremo bajo
 * a propósito: si nos quedamos cortos el aviso de bodegas salta un poco
 * antes y no pasa nada; si nos pasamos, salta tarde, y eso sí es un
 * problema. Con el suelo de no bajar de la escala más rápida que esa
 * compañía ha hecho de verdad.
 *
 * Todos estaban ANTES por debajo de su propia escala más rápida jamás
 * registrada, o sea que la salida estimada iba siempre optimista.
 */
/*
 * CORRECCIÓN del 24/12/2026: el método tiene un agujero. Lo que ARION programa
 * es un HORARIO, y puede llevar holgura de temporada: Croatia va a 90 en
 * invierno e iba a 40-60 en otoño, con el mismo vuelo. Una sola temporada no
 * demuestra nada. Regla: nunca por encima de la escala más rápida que esa
 * compañía ha hecho de verdad, redondeada a la baja a múltiplo de 5.
 *
 * Por eso siguen en 45 WestJet (ARION 80, una sola escala medida), SkyUp
 * (ARION 60, real 51) y A Jet 737-800 (ARION 60, real 48), y Air Est en 60
 * (ARION 180): quedarse corto no hace daño, porque manda la hora prevista.
 */
const PROVISIONALES: Array<[string, string, number, string]> = [
  ['CROATIA',    'A220-300', 60, 'la más rápida real, 62; los 90 de ARION son holgura del horario de invierno'],
  ['SKYEXPRESS', 'A320',     55, 'ARION 60 ×8, todas exactas; mediana real 61'],
  ['A_JET',      '737_MAX',  60, 'ARION 60 ×4; la más rápida real, 60 clavados'],
  ['NILE_AIR',   'A320',     50, 'ARION 50 ×2; la más rápida real, 57'],
  ['EUROWINGS',  'A320',     45, 'ARION 45 ×5; con 40 quedaba por debajo de su más rápida (41)'],
  ['EUROWINGS',  'A319',     40, 'ARION 40 ×3; encaja con la más rápida real (37). Sin cambio'],
];

describe('tiempos provisionales sacados de la programación de ARION', () => {
  it.each(PROVISIONALES)('%s %s → %i min (%s)', (aerolinea, modelo, minutos) => {
    const m = (AIRCRAFT_MODELS[aerolinea] ?? []).find((x) => x.model === modelo);
    expect(m, `falta ${aerolinea} ${modelo}`).toBeTruthy();
    expect(m!.turnaroundMinutes).toBe(minutos);
  });
});

/*
 * SIGUEN SIN RESPALDO, ni hoja ni programación de ARION: A Jet 737-800
 * (una sola escala programada, 70, contra una real de 48: no cuadra),
 * WestJet, Dan Air, Air Malta, Air Est, BBN, SkyUp y FedEx. De SkyUp y FedEx
 * hay escalas reales pero ninguna con la programación guardada.
 *
 * La programación sólo se guarda cuando ARION respondió al abrir la escala,
 * y falla a menudo: de las 423 escalas de Wizz A321 sólo 124 la tienen.
 */
