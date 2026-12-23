import { describe, it, expect } from 'vitest';
import { rutasDeLaCopia, destinoPorDefecto, enTandas } from './bajar-copia.ts';
import { rutaOriginal } from './leer-copia.ts';

describe('qué se baja de una copia', () => {
  it('las páginas las dice el manifiesto, no una suposición', () => {
    /*
     * El cubo no se puede listar desde aquí. La alternativa sería pedir 0000,
     * 0001, … hasta que una diera 404, y eso convierte un hueco de verdad en
     * el medio en un final limpio: justo el fallo que ya nos costó una copia
     * dada por buena con el 83% de las filas fuera.
     */
    const m = { tablas: [{ tabla: 'turnarounds', paginas: 4 }, { tabla: 'informes', paginas: 1 }] };
    expect(rutasDeLaCopia('copias/diaria/2026-12-23T1900', m)).toEqual([
      'copias/diaria/2026-12-23T1900/turnarounds/0000.ndjson.enc',
      'copias/diaria/2026-12-23T1900/turnarounds/0001.ndjson.enc',
      'copias/diaria/2026-12-23T1900/turnarounds/0002.ndjson.enc',
      'copias/diaria/2026-12-23T1900/turnarounds/0003.ndjson.enc',
      'copias/diaria/2026-12-23T1900/informes/0000.ndjson.enc',
    ]);
  });

  it('las tablas sin filas no se piden', () => {
    // Pedirlas daría 404 y ensuciaría el resultado con errores que no lo son.
    const m = { tablas: [{ tabla: 'turnarounds', paginas: 2 }, { tabla: 'vacia', paginas: 0 }] };
    const rutas = rutasDeLaCopia('copias/diaria/2026-12-23T1900', m);
    expect(rutas).toHaveLength(2);
    expect(rutas.some((r) => r.includes('/vacia/'))).toBe(false);
  });

  it('aguanta las 24 páginas de flight_cpm_data sin desordenarse', () => {
    const rutas = rutasDeLaCopia('c/d/f', { tablas: [{ tabla: 'flight_cpm_data', paginas: 24 }] });
    expect(rutas).toHaveLength(24);
    expect([...rutas].sort()).toEqual(rutas);
    expect(rutas.at(-1)).toBe('c/d/f/flight_cpm_data/0023.ndjson.enc');
  });
});

describe('dónde se deja', () => {
  it('el nombre por defecto dice qué copia es', () => {
    expect(destinoPorDefecto('copias/diaria/2026-12-23T1900')).toBe('./copias-descargadas/diaria/2026-12-23T1900');
    expect(destinoPorDefecto('copias/mensual/2027-01-01T0300')).toBe('./copias-descargadas/mensual/2027-01-01T0300');
  });

  it('el lector deduce de ahí la ruta con la que se cifró', () => {
    // La ruta va atada al cifrado: si no coincide, la copia no se abre.
    const carpeta = 'copias/diaria/2026-12-23T1900';
    expect(rutaOriginal(destinoPorDefecto(carpeta), 'manifiesto.json.enc'))
      .toBe(`${carpeta}/manifiesto.json.enc`);
  });

  it('da igual que la ruta lleve barra al final', () => {
    expect(destinoPorDefecto('copias/semanal/2026-12-27T0200/')).toBe('./copias-descargadas/semanal/2026-12-27T0200');
  });
});

describe('las tandas', () => {
  it('reparte sin perder ni repetir nada', () => {
    // 59 objetos son 59 procesos de wrangler: de golpe, no.
    const cosas = Array.from({ length: 59 }, (_, i) => i);
    const tandas = enTandas(cosas, 4);
    expect(tandas).toHaveLength(15);
    expect(tandas.flat()).toEqual(cosas);
    expect(tandas.at(-1)).toEqual([56, 57, 58]);
  });

  it('con menos cosas que el tamaño de tanda, una sola', () => {
    expect(enTandas([1, 2], 4)).toEqual([[1, 2]]);
  });

  it('sin nada que hacer, ninguna', () => {
    expect(enTandas([], 4)).toEqual([]);
  });
});
