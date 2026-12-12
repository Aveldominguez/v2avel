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
