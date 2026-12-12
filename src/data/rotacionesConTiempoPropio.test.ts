import { describe, it, expect } from 'vitest';
import { getTurnaroundDuration, normalizarVuelo, tiempoDeLaRotacion } from '@/data/aircraftModels';

/**
 * «PC1101 / PC1102 → 55 MIN», escrito a mano en la hoja de la oficina, cuando
 * el A320 de Pegasus son 50. Va por la ROTACIÓN ENTERA: vale igual mirando el
 * vuelo de llegada que el de salida.
 */
describe('rotaciones con tiempo propio', () => {
  it('PC1101 y PC1102 llevan 55, mirando cualquiera de los dos', () => {
    expect(getTurnaroundDuration('PEGASUS', 'A320', ['PC1101', 'PC1102'])).toBe(55);
    expect(getTurnaroundDuration('PEGASUS', 'A320', ['PC1101', null])).toBe(55);
    expect(getTurnaroundDuration('PEGASUS', 'A320', [null, 'PC1102'])).toBe(55);
  });

  it('el resto de Pegasus sigue con el tiempo de su modelo', () => {
    expect(getTurnaroundDuration('PEGASUS', 'A320', ['PC1241', 'PC1242'])).toBe(50);
    expect(getTurnaroundDuration('PEGASUS', 'A321', ['PC1241', 'PC1242'])).toBe(60);
    expect(getTurnaroundDuration('PEGASUS', 'A320')).toBe(50);
  });

  it('aguanta cómo escribe ARION los números de vuelo', () => {
    // Ceros de relleno y espacios: PC01101, "PC 1101" y PC1101 son el mismo.
    expect(normalizarVuelo('PC01101')).toBe('PC1101');
    expect(normalizarVuelo('pc 1101')).toBe('PC1101');
    expect(getTurnaroundDuration('PEGASUS', 'A320', ['PC01101'])).toBe(55);
    expect(getTurnaroundDuration('PEGASUS', 'A320', ['PC 1102'])).toBe(55);
  });

  it('no confunde un vuelo que sólo se le parece', () => {
    expect(tiempoDeLaRotacion(['PC110'])).toBeNull();
    expect(tiempoDeLaRotacion(['PC11010'])).toBeNull();
    expect(tiempoDeLaRotacion(['W61101'])).toBeNull();
    expect(tiempoDeLaRotacion([])).toBeNull();
    expect(tiempoDeLaRotacion([null, undefined, ''])).toBeNull();
  });

  it('los cargueros van a dos horas', () => {
    for (const m of ['B744F', 'B767F', 'OTHER']) {
      expect(getTurnaroundDuration('ATLAS', m)).toBe(120);
      expect(getTurnaroundDuration('ATLAS_FLORES', m)).toBe(120);
    }
    expect(getTurnaroundDuration('CMA_CGM', 'OTHER')).toBe(120);
  });
});
