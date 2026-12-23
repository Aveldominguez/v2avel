/**
 * Los campos del botón «+», que no salen en ninguna rejilla.
 *
 * El fallo que obliga a tener esto: el 23/12/2026 se midió sobre las 1.595
 * escalas de producción que 264 tenían una hora de 2º Muelle y que esa hora
 * no había salido NUNCA en un PDF ni en la hoja de Control de Rampa. Cada
 * salida conocía una parte distinta de estos campos.
 *
 * Estas pruebas valen para que no se vuelva a desincronizar: si mañana
 * alguien añade un botón «+» y no lo apunta aquí, aquí se nota.
 */
import { describe, it, expect } from 'vitest';
import { camposQueCuelgan, clavesQueCuelgan, etiquetaDeMuelle } from '@/lib/camposQueCuelgan';
import type { TimeFieldConfig } from '@/types/turnaround';

type Clave = TimeFieldConfig['key'];
const campo = (key: string, label = key, countKey?: string) => ({
  key: key as Clave,
  label,
  countKey: countKey as Clave | undefined,
});

describe('qué cuelga de cada campo', () => {
  it('de 1ª Muelle cuelgan el 2º, el 3º y el 4º', () => {
    expect(clavesQueCuelgan(campo('dock1'))).toEqual(['dock2', 'dock3', 'dock4']);
  });

  it('de la 1ª Jardinera cuelgan hasta la 6ª', () => {
    expect(clavesQueCuelgan(campo('busArrival')))
      .toEqual(['bus2', 'bus3', 'bus4', 'bus5', 'bus6']);
  });

  it('de la 1ª Maleta cuelgan las ristras de Amazon', () => {
    expect(clavesQueCuelgan(campo('firstBag'))).toEqual(['ristra2', 'ristra3', 'ristra4']);
  });

  it('de la Recepción de LIR cuelgan sus reediciones', () => {
    expect(clavesQueCuelgan(campo('lirReception')))
      .toEqual(['lirReception2', 'lirReception3', 'lirReception4', 'lirReception5']);
  });

  it('el recuento cuelga del campo que lo lleva', () => {
    expect(clavesQueCuelgan(campo('transit', 'Tránsitos', 'transitBags')))
      .toEqual(['transitBags']);
  });

  it('de un campo normal no cuelga nada', () => {
    expect(clavesQueCuelgan(campo('chocksOff'))).toEqual([]);
  });
});

describe('las etiquetas, que son las que acaban impresas', () => {
  it('son muelles en casi todas', () => {
    expect(etiquetaDeMuelle('WIZZ', 2)).toBe('2ª Muelle');
    expect(etiquetaDeMuelle('TAP', 4)).toBe('4ª Muelle');
  });

  it('y ristras en FedEx y Amazon, que es como se llaman en rampa', () => {
    expect(etiquetaDeMuelle('FEDEX', 2)).toBe('2ª Ristra');
    expect(etiquetaDeMuelle('AMAZON', 3)).toBe('3ª Ristra');
  });

  it('la jardinera no se queda en «bus2»', () => {
    // No está en TIME_FIELD_FALLBACK_LABELS: si se dejara al mapa, el PDF
    // imprimiría la clave en crudo.
    const salida = camposQueCuelgan(campo('busArrival'), 'WIZZ');
    expect(salida.map(c => c.label))
      .toEqual(['2ª Jardinera', '3ª Jardinera', '4ª Jardinera', '5ª Jardinera', '6ª Jardinera']);
  });

  it('el recuento sale con su nombre, no con la clave', () => {
    const salida = camposQueCuelgan(campo('transit', 'Tránsitos', 'transitBags'), 'WIZZ');
    expect(salida).toEqual([{ key: 'transitBags', label: 'Tránsitos (cuántos)' }]);
  });

  it('las reediciones de la LIR van numeradas desde la 2', () => {
    const salida = camposQueCuelgan(campo('lirReception'), 'WIZZ');
    expect(salida[0]).toEqual({ key: 'lirReception2', label: 'LIR Ed. 2' });
    expect(salida[3]).toEqual({ key: 'lirReception5', label: 'LIR Ed. 5' });
  });
});

describe('el ACU y el sí/no con texto, que esconden más campos', () => {
  it('del ACU cuelgan sus datos y sus dos horas', () => {
    // La pantalla, al marcar el ACU, abre los datos del equipo y las horas de
    // puesta y retirada. Ninguna de las tres sale en la rejilla.
    expect(clavesQueCuelgan({ ...campo('acu'), type: 'acu' }))
      .toEqual(['acuData', 'acuStart', 'acuEnd']);
  });

  it('y se imprimen con la etiqueta de la pantalla', () => {
    const salida = camposQueCuelgan({ ...campo('acu', 'ACU'), type: 'acu' }, 'WIZZ');
    expect(salida).toEqual([
      { key: 'acuStart', label: 'ACU Inicio' },
      { key: 'acuEnd', label: 'ACU Retirada' },
    ]);
  });

  it('los datos del ACU no se imprimen aparte: van en su propia fila', () => {
    const salida = camposQueCuelgan({ ...campo('acu', 'ACU'), type: 'acu' }, 'WIZZ');
    expect(salida.map(c => c.key)).not.toContain('acuData');
  });

  it('del sí/no con texto cuelga lo tecleado, para el registro', () => {
    expect(clavesQueCuelgan({ ...campo('asu'), type: 'boolean-text' })).toEqual(['asuData']);
  });
});

describe('lo que depende de la aerolínea', () => {
  it('las ristras son de Amazon y de nadie más', () => {
    expect(camposQueCuelgan(campo('firstBag'), 'AMAZON').map(c => c.key))
      .toEqual(['ristra2', 'ristra3', 'ristra4']);
    expect(camposQueCuelgan(campo('firstBag'), 'WIZZ')).toEqual([]);
  });

  it('pero el registro las vigila igual, porque pedir de más no hace daño', () => {
    // Una hora vacía y sin pasado no deja fila, así que preguntar por
    // `ristra2` en un Wizz no ensucia nada y ahorra pasarle la aerolínea.
    expect(clavesQueCuelgan(campo('firstBag'))).toContain('ristra2');
  });
});
