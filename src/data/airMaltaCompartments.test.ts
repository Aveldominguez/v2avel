import { describe, it, expect } from 'vitest';
import { getCompartmentsByAirline, isPairedHold } from '@/data/compartmentDefinitions';
import type { HoldEntry } from '@/data/compartmentDefinitions';
import { getModelsForAirline } from '@/data/aircraftModels';

/**
 * Air Malta, dada de alta el 09/12/2026 con las bodegas que dictó el
 * supervisor. El riesgo aquí no es la lista: es el ENGANCHE. Con Atlas la
 * aerolínea estaba en el catálogo y la tabla salía vacía, así que el agente no
 * podía cargar nada y la escala no avanzaba. Esto comprueba el camino entero:
 * modelo seleccionable y bodegas de verdad detrás.
 */
describe('Air Malta A320', () => {
  it('tiene el A320 seleccionable', () => {
    const modelos = getModelsForAirline('AIR_MALTA').map((m) => m.model);
    expect(modelos).toContain('A320');
  });

  it('da los cuatro compartimientos con sus bodegas', () => {
    const comps = getCompartmentsByAirline('AIR_MALTA', 'A320');
    expect(comps.map((c) => c.compartmentName)).toEqual([
      'COMPARTIMIENTO 1 FWD',
      'COMPARTIMIENTO 3 AFT',
      'COMPARTIMIENTO 4',
      'Bulk',
    ]);
    // Air Malta no tiene bodegas partidas; si alguna lo fuera, esto lo diría
    // en vez de reventar.
    const etiqueta = (h: HoldEntry) => (isPairedHold(h) ? `${h.left.label}|${h.right.label}` : h.label);
    expect(comps.map((c) => c.holds.map(etiqueta))).toEqual([
      ['Bodega 11 🚪', 'Bodega 12', 'Bodega 13'],
      ['Bodega 31', 'Bodega 32'],
      ['Bodega 41 🚪', 'Bodega 42'],
      ['Bodega 5 🚪'],
    ]);
  });

  it('nunca deja la tabla vacía, aunque ARION mande otro modelo', () => {
    for (const modelo of ['A320', 'A319', 'A321', '', 'LO_QUE_SEA']) {
      expect(getCompartmentsByAirline('AIR_MALTA', modelo).length).toBeGreaterThan(0);
    }
  });

  it('cada bodega guarda en un sitio distinto', () => {
    const ids = getCompartmentsByAirline('AIR_MALTA', 'A320').flatMap((c) =>
      c.holds.flatMap((h) => (isPairedHold(h) ? [h.left.id, h.right.id] : [h.id])),
    );
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(8);
  });
});
