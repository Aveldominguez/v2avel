import { describe, it, expect } from 'vitest';
import {
  getCompartmentsByAirline,
  isPairedHold,
  nombreDeCampoDeBodega,
  type HoldDefinition,
  type HoldEntry,
} from './compartmentDefinitions';

// Las bodegas pueden venir sueltas o emparejadas izquierda/derecha.
const flatten = (holds: HoldEntry[]): HoldDefinition[] =>
  holds.flatMap((h) => (isPairedHold(h) ? [h.left, h.right] : [h]));

/**
 * Bodegas del A321 de Wizz Air.
 *
 * Reportado por un supervisor el 19/12/2026: varios A321 de Wizz trabajados el
 * día anterior, y el compartimiento 2 no aparecía. Sus bodegas no se podían
 * anotar en ninguna parte.
 *
 * El A321 lleva la bodega delantera partida en dos compartimientos, el 1 y el
 * 2. Aquí sólo estaba el 1. Se confirma con la ficha del XLR de la propia Wizz
 * —mismo avión, mismas tres posiciones en el 2— y con las de TAP, ITA,
 * Transavia y Eurowings.
 */
describe('Wizz Air A321', () => {
  const comps = getCompartmentsByAirline('WIZZ', 'A321');

  it('tiene los cinco compartimientos, el 2 incluido', () => {
    expect(comps.map((c) => c.compartmentName)).toEqual([
      'COMPARTIMIENTO 1 FWD',
      'COMPARTIMIENTO 2',
      'COMPARTIMIENTO 3 AFT (hasta 90 maletas)',
      'COMPARTIMIENTO 4 (Resto aquí)',
      'Bulk 5',
    ]);
  });

  it('el compartimiento 2 lleva sus tres bodegas: 21, 22 y 23', () => {
    const comp2 = comps.find((c) => c.compartmentName === 'COMPARTIMIENTO 2')!;
    expect(flatten(comp2.holds).map((h) => h.label)).toEqual([
      'Bodega 21', 'Bodega 22', 'Bodega 23',
    ]);
  });

  it('la bodega delantera queda igual que en el XLR, que es el mismo avión', () => {
    const delantera = (modelo: string) =>
      getCompartmentsByAirline('WIZZ', modelo)
        .filter((c) => /COMPARTIMIENTO [12]\b/.test(c.compartmentName))
        .flatMap((c) => flatten(c.holds).map((h) => h.label.replace(' 🚪', '')));

    expect(delantera('A321')).toEqual(delantera('A321_XLR'));
  });

  it('no toca el A320, que de verdad no tiene compartimiento 2', () => {
    /*
     * Importa: el A320 no es un A321 al que le falte algo. Su bodega
     * delantera es un solo compartimiento. Añadirle un 2 sería inventarse
     * una bodega que el avión no tiene.
     */
    const a320 = getCompartmentsByAirline('WIZZ', 'A320');
    expect(a320.map((c) => c.compartmentName)).not.toContain('COMPARTIMIENTO 2');
  });

  it('las bodegas nuevas no se pisan con las de ningún otro modelo de Wizz', () => {
    // Si compartieran identificador, lo escrito en un A321 saldría en un XLR.
    const idsDe = (modelo: string) =>
      getCompartmentsByAirline('WIZZ', modelo).flatMap((c) => flatten(c.holds).map((h) => h.id));
    const todos = [...idsDe('A321'), ...idsDe('A321_XLR'), ...idsDe('A320')];
    const a321 = idsDe('A321');

    expect(new Set(a321).size).toBe(a321.length);
    const repetidos = todos.filter((id) => a321.includes(id));
    expect(repetidos.length).toBe(a321.length);   // sólo los suyos, ni uno más
  });

  it('el recuperador sabe nombrar las bodegas nuevas', () => {
    /*
     * Esto es lo que hace que un dato escrito en el compartimiento 2 se pueda
     * devolver con su nombre si hay que rescatarlo. Si el identificador no
     * estuviera en el barrido, el aviso diría un código en vez de «Bodega 21».
     */
    const comp2 = comps.find((c) => c.compartmentName === 'COMPARTIMIENTO 2')!;
    flatten(comp2.holds).forEach((h) => {
      expect(nombreDeCampoDeBodega(h.id)).toBe(h.label);
    });
  });
});
