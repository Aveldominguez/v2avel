import { describe, it, expect } from 'vitest';
import {
  getCompartmentsByAirline, isPairedHold, nombreDeCampoDeBodega,
  type HoldDefinition, type HoldEntry,
} from './compartmentDefinitions';
import { buildControlRampa, type ControlRampaInput } from '@/utils/controlRampaData';
import { AIRLINE_PREFIXES } from '@/types/turnaround';
import { getEmptyTimes } from '@/hooks/useTurnaroundStore';
import { matchAirlineByFlightNumber } from '@/utils/airlineMatch';

const sueltas = (holds: HoldEntry[]): HoldDefinition[] =>
  holds.flatMap((h) => (isPairedHold(h) ? [h.left, h.right] : [h]));

/**
 * El compartimiento 2 del A321, en las compañías a las que les faltaba.
 *
 * El A321 lleva la bodega delantera partida en el 1 y el 2. Comprobado el
 * 24/12/2026 en los LDM que guarda ARION: 125 de 137 de Aegean y 141 de 154
 * de Pegasus traen kilos en el compartimiento 2.
 */
describe('compartimiento 2 del A321', () => {
  it.each(['AEGEAN', 'PEGASUS', 'NILE_AIR', 'SIN_MARCA'] as const)(
    '%s lo tiene, entre el 1 y el 3', (aerolinea) => {
      const numeros = getCompartmentsByAirline(aerolinea, 'A321')
        .map((c) => c.compartmentName.match(/\d/)?.[0]);
      expect(numeros).toEqual(['1', '2', '3', '4', '5']);
    });

  /*
   * Lo importante: hay unas noventa escalas guardadas con estas bodegas. Si
   * el identificador cambiara, su carga desaparecería de la pantalla.
   */
  it.each([
    ['AEGEAN', ['aegean-hold-a32111', 'aegean-hold-a32121', 'aegean-hold-a32131',
      'aegean-hold-a32141', 'aegean-hold-a32142', 'aegean-hold-a3215']],
    ['PEGASUS', ['pegasus-hold-a32111', 'pegasus-hold-a32112', 'pegasus-hold-a32131',
      'pegasus-hold-a32141', 'pegasus-hold-a32151']],
  ] as const)('%s conserva los identificadores de siempre, y en el mismo orden', (aerolinea, ids) => {
    const ahora = getCompartmentsByAirline(aerolinea, 'A321').flatMap((c) => sueltas(c.holds).map((h) => h.id));
    expect(ahora).toEqual([...ids]);
  });

  it.each([
    ['AEGEAN', 'aegean-hold-a32111', 'aegean-hold-a32121'],
    ['PEGASUS', 'pegasus-hold-a32111', 'pegasus-hold-a32112'],
  ] as const)('en la hoja de Control de Rampa de %s la carga del 2 sale en BOD-2', (airline, uno, dos) => {
    const hoja = buildControlRampa({
      airline, aircraftModel: 'A321', flightNumber: 'X1', date: new Date('2026-12-24'),
      times: getEmptyTimes(), isRemote: false, observations: '',
      fieldValues: [
        { fieldDefinitionId: uno, value: '10 BY' },
        { fieldDefinitionId: dos, value: '40 BT' },
      ],
    } as unknown as ControlRampaInput);
    const bodega = (n: number) => hoja.bodegas.find((b) => b.label === `BOD-${n}`)?.value;
    expect(bodega(1)).toBe('10 BY');
    expect(bodega(2)).toBe('40 BT');
  });

  it('Nile Air ya no lleva las normas de carga de Wizz', () => {
    const texto = getCompartmentsByAirline('NILE_AIR', 'A321').map((c) => c.compartmentName).join(' ');
    expect(texto).not.toMatch(/90 maletas|Resto aquí/);
  });

  it.each([['NILE_AIR'], ['SIN_MARCA']] as const)(
    'el recuperador sabe nombrar las bodegas nuevas de %s', (aerolinea) => {
      const comp2 = getCompartmentsByAirline(aerolinea, 'A321')
        .find((c) => c.compartmentName === 'COMPARTIMIENTO 2')!;
      expect(sueltas(comp2.holds).map((h) => nombreDeCampoDeBodega(h.id)))
        .toEqual(['Bodega 21', 'Bodega 22', 'Bodega 23']);
    });
});

describe('SkyUp entra por el número de vuelo', () => {
  // «U» es lo que tiene puesto el catálogo de producción; «U5», el del código.
  it.each(['U', 'U5', AIRLINE_PREFIXES.SKYUP])('con el prefijo %s', (prefix) => {
    const lista = [
      { code: 'SKYUP', name: 'SkyUp', shortName: 'SKYUP', prefix },
      { code: 'WIZZ', name: 'Wizz Air', shortName: 'WIZZ', prefix: 'W' },
    ];
    expect(matchAirlineByFlightNumber('U5407', lista)?.code).toBe('SKYUP');
  });
});
