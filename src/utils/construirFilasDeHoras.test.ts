/**
 * Las filas de horas del PDF de escala.
 *
 * Esta parte no tenía ninguna prueba, y el 23/12/2026 se descubrió por qué
 * importaba: de las 1.595 escalas de producción, 264 tenían una hora de 2º
 * Muelle que el PDF no imprimía, y el recuento de tránsitos no se imprimía
 * nunca. Los campos del botón «+» estaban escritos a mano aquí, y faltaban
 * dos de las cinco familias.
 */
import { describe, it, expect } from 'vitest';
import { construirFilasDeHoras } from './generateTurnaroundPdf';
import { getEmptyTimes } from '@/hooks/useTurnaroundStore';
import type { TimeFieldConfig, TurnaroundTimes } from '@/types/turnaround';

const campo = (key: string, label: string, extra: Partial<TimeFieldConfig> = {}) =>
  ({ key, label, type: 'time', ...extra }) as TimeFieldConfig;

const horas = (extra: Partial<TurnaroundTimes> = {}): TurnaroundTimes =>
  ({ ...getEmptyTimes(), ...extra });

/** Las etiquetas impresas, en el orden en que salen en el papel. */
const etiquetas = (html: string): string[] =>
  [...html.matchAll(/<tr><td>([^<]*)<\/td>/g)].map(m => m[1]);

const valorDe = (html: string, etiqueta: string): string | undefined =>
  html.match(new RegExp(`<tr><td>${etiqueta}</td><td>([^<]*)</td>`))?.[1];

describe('los muelles del botón «+», que es el fallo que se encontró', () => {
  it('el 2º y el 3º Muelle se imprimen', () => {
    const html = construirFilasDeHoras(
      [campo('dock1', '1ª Muelle')],
      horas({ dock1: '10:05', dock2: '10:17', dock3: '10:24' }),
      'WIZZ',
    );
    expect(valorDe(html, '1ª Muelle')).toBe('10:05');
    expect(valorDe(html, '2ª Muelle')).toBe('10:17');
    expect(valorDe(html, '3ª Muelle')).toBe('10:24');
  });

  it('van justo detrás del primero, no al final del papel', () => {
    const html = construirFilasDeHoras(
      [campo('dock1', '1ª Muelle'), campo('chocksOff', 'Calzos Salida')],
      horas({ dock1: '10:05', dock2: '10:17', chocksOff: '11:00' }),
      'WIZZ',
    );
    expect(etiquetas(html)).toEqual(['1ª Muelle', '2ª Muelle', 'Calzos Salida']);
  });

  it('un muelle sin usar no ocupa una fila vacía', () => {
    const html = construirFilasDeHoras(
      [campo('dock1', '1ª Muelle')],
      horas({ dock1: '10:05' }),
      'WIZZ',
    );
    expect(etiquetas(html)).toEqual(['1ª Muelle']);
  });

  it('en FedEx se llaman ristras, como en rampa', () => {
    const html = construirFilasDeHoras(
      [campo('dock1', '1ª Ristra Llegada')],
      horas({ dock2: '09:30' }),
      'FEDEX',
    );
    expect(valorDe(html, '2ª Ristra')).toBe('09:30');
  });
});

describe('el recuento de un sí/no, que no salía nunca', () => {
  it('«Tránsitos: sí» imprime además cuántos', () => {
    const html = construirFilasDeHoras(
      [campo('transit', 'Tránsitos', { type: 'number-toggle', countKey: 'transitBags' })],
      horas({ transit: true, transitBags: '14' }),
      'WIZZ',
    );
    // Antes aquí salía «true»: `number-toggle` caía en la rama de texto.
    expect(valorDe(html, 'Tránsitos')).toBe('SÍ');
    expect(valorDe(html, 'Tránsitos \\(cuántos\\)')).toBe('14');
  });

  it('sin tránsitos pone NO, no una raya', () => {
    const html = construirFilasDeHoras(
      [campo('transit', 'Tránsitos', { type: 'number-toggle', countKey: 'transitBags' })],
      horas(),
      'WIZZ',
    );
    expect(etiquetas(html)).toEqual(['Tránsitos']);
    expect(valorDe(html, 'Tránsitos')).toBe('NO');
  });
});

describe('las familias que ya funcionaban, para no romperlas al unificar', () => {
  it('las jardineras siguen saliendo', () => {
    const html = construirFilasDeHoras(
      [campo('busArrival', '1ª Jardinera')],
      horas({ busArrival: '08:00', bus2: '08:10', bus4: '08:25' }),
      'WIZZ',
    );
    expect(etiquetas(html)).toEqual(['1ª Jardinera', '2ª Jardinera', '4ª Jardinera']);
  });

  it('las reediciones de la LIR siguen saliendo numeradas', () => {
    const html = construirFilasDeHoras(
      [campo('lirReception', 'Recepción de LIR')],
      horas({ lirReception: '09:00', lirReception2: '09:40', lirReception3: '10:05' }),
      'TAP',
    );
    expect(etiquetas(html)).toEqual(['Recepción de LIR', 'LIR Ed. 2', 'LIR Ed. 3']);
  });

  it('las ristras de Amazon siguen saliendo, y sólo en Amazon', () => {
    const conRistras = horas({ firstBag: '07:00', ristra2: '07:20' });
    expect(etiquetas(construirFilasDeHoras([campo('firstBag', 'Envío 1ª Ristra')], conRistras, 'AMAZON')))
      .toEqual(['Envío 1ª Ristra', 'Envío 2ª Ristra']);
    expect(etiquetas(construirFilasDeHoras([campo('firstBag', '1ª Maleta')], conRistras, 'WIZZ')))
      .toEqual(['1ª Maleta']);
  });

  it('el sí/no con texto sigue imprimiendo su texto', () => {
    const html = construirFilasDeHoras(
      [campo('asu', 'ASU', { type: 'boolean-text' })],
      horas({ asu: true, asuData: 'DE 09:10 A 09:50' }),
      'WIZZ',
    );
    expect(valorDe(html, 'ASU')).toBe('SÍ — DE 09:10 A 09:50');
  });

  it('el ACU imprime sus datos y sus dos horas, no «true»', () => {
    // Lo llevan las 28 aerolíneas, así que esto salía mal en todos los PDF.
    const html = construirFilasDeHoras(
      [campo('acu', 'ACU', { type: 'acu' })],
      horas({ acu: true, acuData: 'ACU-4', acuStart: '09:10', acuEnd: '09:50' }),
      'WIZZ',
    );
    expect(valorDe(html, 'ACU')).toBe('SÍ — ACU-4');
    expect(valorDe(html, 'ACU Inicio')).toBe('09:10');
    expect(valorDe(html, 'ACU Retirada')).toBe('09:50');
  });

  it('sin ACU no se imprimen sus horas vacías', () => {
    const html = construirFilasDeHoras([campo('acu', 'ACU', { type: 'acu' })], horas(), 'WIZZ');
    expect(etiquetas(html)).toEqual(['ACU']);
    expect(valorDe(html, 'ACU')).toBe('NO');
  });

  it('una hora sin poner sale con raya, que es como se lee en papel', () => {
    const html = construirFilasDeHoras([campo('chocksOff', 'Calzos Salida')], horas(), 'WIZZ');
    expect(valorDe(html, 'Calzos Salida')).toBe('—');
  });
});

describe('lo que no puede pasar nunca', () => {
  it('un valor con < o & no rompe el PDF', () => {
    const html = construirFilasDeHoras(
      [campo('transit', 'Tránsitos', { type: 'number-toggle', countKey: 'transitBags' })],
      horas({ transit: true, transitBags: '3 & <b>' }),
      'WIZZ',
    );
    expect(html).toContain('3 &amp; &lt;b&gt;');
    expect(html).not.toContain('<b>');
  });

  it('sin campos devuelve cadena vacía y no revienta', () => {
    expect(construirFilasDeHoras([], horas(), 'WIZZ')).toBe('');
  });
});
