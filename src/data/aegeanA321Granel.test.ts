import { describe, it, expect } from 'vitest';
import { getCompartmentsByAirline, isPairedHold } from '@/data/compartmentDefinitions';
import type { HoldEntry } from '@/data/compartmentDefinitions';
import { getModelsForAirline } from '@/data/aircraftModels';

/**
 * Aegean A321 a granel: un avión sin cinta corrediza en las bodegas, que se
 * carga maleta a maleta. Lo reportó un supervisor el 12/12/2026.
 *
 * Va como modelo aparte y NO tocando el A321 normal: cambiar la definición de
 * un modelo ya usado borra de la vista lo escrito en las escalas trabajadas.
 */
const etiqueta = (h: HoldEntry) => (isPairedHold(h) ? `${h.left.label}|${h.right.label}` : h.label);

describe('Aegean A321 Granel', () => {
  it('es un modelo más de Aegean, sin quitar los que ya había', () => {
    const modelos = getModelsForAirline('AEGEAN').map((m) => m.model);
    expect(modelos).toContain('A321_GRANEL');
    expect(modelos).toContain('A321');
    expect(modelos).toContain('A320');
  });

  it('da los cinco compartimientos con sus bodegas', () => {
    const comps = getCompartmentsByAirline('AEGEAN', 'A321_GRANEL');
    expect(comps.map((c) => c.compartmentName)).toEqual([
      'COMPARTIMIENTO 1', 'COMPARTIMIENTO 2', 'COMPARTIMIENTO 3',
      'COMPARTIMIENTO 4', 'COMPARTIMIENTO 5',
    ]);
    expect(comps.map((c) => c.holds.map(etiqueta))).toEqual([
      ['Bodega 11 🚪', 'Bodega 12'],
      ['Bodega 21', 'Bodega 22', 'Bodega 23'],
      ['Bodega 31', 'Bodega 32', 'Bodega 33'],
      ['Bodega 41 🚪', 'Bodega 42'],
      ['Bodega 51 (bulk)'],
    ]);
  });

  it('no le toca nada al A321 normal', () => {
    const normal = getCompartmentsByAirline('AEGEAN', 'A321');
    const granel = getCompartmentsByAirline('AEGEAN', 'A321_GRANEL');
    const ids = (cs: typeof normal) =>
      cs.flatMap((c) => c.holds.flatMap((h) => (isPairedHold(h) ? [h.left.id, h.right.id] : [h.id])));
    // Ni una sola llave compartida: lo escrito en un modelo no se ve en el otro.
    expect(ids(normal).filter((i) => ids(granel).includes(i))).toEqual([]);
    expect(normal.length).toBeGreaterThan(0);
  });

  it('cada bodega guarda en un sitio distinto', () => {
    const ids = getCompartmentsByAirline('AEGEAN', 'A321_GRANEL')
      .flatMap((c) => c.holds.flatMap((h) => (isPairedHold(h) ? [h.left.id, h.right.id] : [h.id])));
    expect(ids.length).toBe(11);
    expect(new Set(ids).size).toBe(11);
  });
});
