import { describe, it, expect } from 'vitest';
import {
  getCompartmentsByAirline,
  isPairedHold,
  type HoldDefinition,
  type HoldEntry,
} from './compartmentDefinitions';

// Las bodegas pueden venir sueltas o emparejadas izquierda/derecha.
const flatten = (holds: HoldEntry[]): HoldDefinition[] =>
  holds.flatMap((h) => (isPairedHold(h) ? [h.left, h.right] : [h]));

/**
 * Bodegas del A321 de Eurowings.
 *
 * Hasta el 03/12/2026 este modelo no tenía definición propia: se le prestaba
 * la de Wizz Air. El agente de Eurowings veía las normas de carga de OTRA
 * compañía —«hasta 90 maletas», «Resto aquí»— y no tenía Compartimiento 2.
 *
 * Reparto confirmado con el cuadro de la oficina: una bodega por
 * compartimiento, como el A319 y el A320 de Eurowings; del 3 en adelante,
 * parte trasera del avión; el 5 es el bulk.
 */
describe('Eurowings A321', () => {
  const comps = getCompartmentsByAirline('EUROWINGS', 'A321');

  it('tiene los cinco compartimientos, el 2 incluido', () => {
    // El 2 era justo el que faltaba al heredar la definición de Wizz.
    expect(comps).toHaveLength(5);
    expect(comps.map(c => c.compartmentName)).toEqual([
      'COMPARTIMIENTO 1 FWD',
      'COMPARTIMIENTO 2 FWD',
      'COMPARTIMIENTO 3 AFT',
      'COMPARTIMIENTO 4 AFT',
      'BULK 5 AFT',
    ]);
  });

  it('una sola bodega por compartimiento, como el A319 y el A320', () => {
    comps.forEach(c => expect(flatten(c.holds)).toHaveLength(1));
    expect(comps.flatMap(c => flatten(c.holds).map(h => h.label))).toEqual([
      'Bodega 1', 'Bodega 2', 'Bodega 3', 'Bodega 4', 'Bodega 5',
    ]);
  });

  it('del 3 en adelante son los de la parte trasera', () => {
    const traseros = comps.filter(c => c.compartmentName.includes('AFT'));
    expect(traseros).toHaveLength(3);
    expect(traseros.map(c => c.compartmentName.charAt(c.compartmentName.search(/\d/)))).toEqual(['3', '4', '5']);
  });

  it('ya NO lleva las normas de carga de Wizz', () => {
    /*
     * Esto es lo que de verdad se estaba arreglando: el agente leía
     * instrucciones de otra compañía sobre cómo repartir la carga.
     */
    const texto = JSON.stringify(comps);
    expect(texto).not.toContain('90 maletas');
    expect(texto).not.toContain('Resto aquí');
    expect(texto).not.toContain('wizz');
  });

  it('las bodegas son suyas, no prestadas de Wizz', () => {
    // Si compartieran identificador, lo apuntado en una escala de Wizz
    // podría aparecer en una de Eurowings.
    const ids = comps.flatMap(c => flatten(c.holds).map(h => h.id));
    ids.forEach(id => expect(id.startsWith('eurowings-hold-')).toBe(true));
    expect(new Set(ids).size).toBe(ids.length);
  });
});
