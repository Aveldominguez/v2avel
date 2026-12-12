import { describe, it, expect } from 'vitest';
import { escalaDemasiadoCorta, minutosEnTierra, enMinutos } from '@/utils/escalaImposible';

describe('minutos en tierra', () => {
  it('cuenta bien, también pasada la medianoche', () => {
    expect(minutosEnTierra('08:00', '08:45')).toBe(45);
    expect(minutosEnTierra('23:50', '00:05')).toBe(15);
    expect(minutosEnTierra('23:40', '07:00')).toBe(440);   // pernocta
    expect(minutosEnTierra('10:00', '10:00')).toBe(0);
  });

  it('no se inventa nada con horas que no lo son', () => {
    expect(enMinutos('25:00')).toBeNull();
    expect(enMinutos('10:70')).toBeNull();
    expect(enMinutos('sin hora')).toBeNull();
    expect(minutosEnTierra('08:00', null)).toBeNull();
    expect(minutosEnTierra(null, '08:00')).toBeNull();
  });
});

describe('el aviso de escala imposible', () => {
  it('salta con las dos del histórico que no pudieron pasar', () => {
    // Wizz A321, 10 min sobre 423 escalas. Wizz A320, 13 min sobre 60.
    expect(escalaDemasiadoCorta('08:00', '08:10', 45)).toContain('10 min');
    expect(escalaDemasiadoCorta('08:00', '08:13', 40)).toContain('13 min');
  });

  it('dice cuánto debería ser y por qué importa', () => {
    const aviso = escalaDemasiadoCorta('08:00', '08:10', 45)!;
    expect(aviso).toContain('Esta escala son 45');
    expect(aviso).toContain('se manda a la compañía');
  });

  it('avisa aparte si las dos horas son la misma', () => {
    expect(escalaDemasiadoCorta('08:00', '08:00', 45)).toContain('MISMA hora');
  });

  /*
   * El umbral se calibró contra las escalas reales. La más corta de todo el
   * histórico, descontando las dos imposibles, son 37 min (Eurowings A319), y
   * ésa es buena. Estas son las más rápidas medidas de cada compañía: ninguna
   * puede saltar, o el aviso se convierte en ruido y se ignora.
   */
  it.each([
    ['Eurowings A319', '08:00', '08:37', 40],
    ['TAP EMB90',      '08:00', '08:39', 45],
    ['Wizz A321',      '08:00', '08:52', 45],
    ['Transavia 737',  '08:00', '08:44', 45],
    ['Pegasus A320',   '08:00', '08:38', 50],
    ['Croatia A220',   '08:00', '09:02', 45],
    ['Atlas carguero', '08:00', '09:30', 120],
  ])('no molesta en la escala más rápida de %s', (_n, a, b, t) => {
    expect(escalaDemasiadoCorta(a, b, t)).toBeNull();
  });

  it('un avión que pernocta no es una escala corta', () => {
    expect(escalaDemasiadoCorta('23:40', '07:00', 45)).toBeNull();
  });

  it('nunca pasa de 25 min de umbral, aunque la escala sea larguísima', () => {
    // Un carguero de 2 h: 26 min en tierra es raro, pero no imposible, y la
    // mitad de 120 serían 60, que convertiría el aviso en ruido constante.
    expect(escalaDemasiadoCorta('08:00', '08:26', 120)).toBeNull();
    expect(escalaDemasiadoCorta('08:00', '08:24', 120)).toContain('24 min');
  });

  it('se calla mientras falte una de las dos horas', () => {
    expect(escalaDemasiadoCorta('08:00', null, 45)).toBeNull();
    expect(escalaDemasiadoCorta(null, null, 45)).toBeNull();
    expect(escalaDemasiadoCorta('', '', 45)).toBeNull();
  });
});
