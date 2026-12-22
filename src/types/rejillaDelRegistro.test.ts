/*
 * Qué rejilla de horas ve el registro por bloques.
 *
 * La W61701 del 22/12/2026 —la primera escala real con las horas anotándose—
 * dejó tres fuera: 2ª Muelle (10:17), 3ª Muelle (10:24) y Cierre Puertas
 * Bodega (10:32). Estaban en la escala, estaban en el PDF, y no estaban en el
 * registro.
 *
 * La causa: `anotarBloques` pedía la rejilla con `getTimeFieldsForAirline`,
 * que es el selector heredado. Para una aerolínea de pantalla partida —que
 * son casi todas— la escala se pinta con `getArrivalFields` +
 * `getDepartureFields`, y los dos listados llevan años separados.
 *
 * El PDF ya pagó este error y de ahí nació `getEscalaTimeFields`. Estas
 * pruebas están para que la diferencia entre los dos selectores quede escrita
 * y nadie vuelva a coger el viejo creyendo que son lo mismo.
 */
import { describe, it, expect } from 'vitest';
import {
  AIRLINES, getEscalaTimeFields, getTimeFieldsForAirline, usesSplitLayout,
  type AirlineCode,
} from '@/types/turnaround';

const claves = (c: AirlineCode, selector: typeof getEscalaTimeFields) =>
  new Set(selector(c, false).map((f) => String(f.key)));

describe('la rejilla que ve el registro', () => {
  it('con WIZZ, el selector viejo se dejaba las tres horas de la W61701', () => {
    const viejo = claves('WIZZ', getTimeFieldsForAirline);
    expect(viejo.has('dock2')).toBe(false);
    expect(viejo.has('dock3')).toBe(false);
    expect(viejo.has('cargoDoorsClosed')).toBe(false);
  });

  it('con WIZZ, el bueno trae el cierre de puertas de bodega', () => {
    expect(claves('WIZZ', getEscalaTimeFields).has('cargoDoorsClosed')).toBe(true);
  });

  /*
   * Los muelles de más son harina de otro costal: no los lista NINGÚN
   * selector, ni el viejo ni el bueno. La pantalla los añade con el botón
   * «+» que cuelga de 1ª Muelle, así que el registro se los añade por su
   * cuenta en `clavesDeTiempos`. Queda aquí escrito que el hueco es real,
   * porque el PDF lo sigue teniendo.
   */
  it('los muelles de más no están en ninguno de los dos selectores', () => {
    for (const sel of [getTimeFieldsForAirline, getEscalaTimeFields]) {
      const k = claves('WIZZ', sel);
      expect([k.has('dock1'), k.has('dock2'), k.has('dock3')]).toEqual([true, false, false]);
    }
  });

  it('el bueno nunca trae MENOS que el viejo, en ninguna aerolínea', () => {
    for (const a of AIRLINES) {
      const viejo = claves(a.code, getTimeFieldsForAirline);
      const bueno = claves(a.code, getEscalaTimeFields);
      const perdidas = [...viejo].filter((k) => !bueno.has(k));
      expect({ aerolinea: a.code, perdidas }).toEqual({ aerolinea: a.code, perdidas: [] });
    }
  });

  /*
   * Lo que de verdad estaba en juego: cuántas horas se quedaban sin fila en
   * el registro, aerolínea por aerolínea. Si algún día sale cero, es que los
   * dos selectores se han unificado y este fichero sobra.
   */
  it('de pantalla partida, alguna aerolínea perdía horas de verdad', () => {
    const partidas = AIRLINES.filter((a) => usesSplitLayout(a.code));
    expect(partidas.length).toBeGreaterThan(0);
    const perdidas = partidas.map((a) => {
      const viejo = claves(a.code, getTimeFieldsForAirline);
      return [...claves(a.code, getEscalaTimeFields)].filter((k) => !viejo.has(k)).length;
    });
    expect(Math.max(...perdidas)).toBeGreaterThan(0);
  });

  it('sin pantalla partida los dos selectores son el mismo', () => {
    for (const a of AIRLINES.filter((x) => !usesSplitLayout(x.code))) {
      expect([...claves(a.code, getEscalaTimeFields)])
        .toEqual([...claves(a.code, getTimeFieldsForAirline)]);
    }
  });
});
