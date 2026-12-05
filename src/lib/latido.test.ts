import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { latir, revisarLatidoAnterior } from './latido';
import { borrarDiario, leerDiario } from './diario';

/**
 * El pulso existe porque el vigilante de congelaciones no puede avisar de un
 * bloqueo que NO TERMINA: mide el retraso de un reloj, y si ese reloj no
 * vuelve a sonar nunca, no queda constancia de nada.
 *
 * El 04/12/2026 el diario tuvo 55 minutos de silencio absoluto seguidos de un
 * arranque, en una mañana en la que la red entraba y salía cada pocos
 * minutos y todo quedaba apuntado. La app no estuvo tranquila: estuvo muerta.
 */
describe('el pulso de la app', () => {
  beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); borrarDiario(); });
  afterEach(() => { vi.useRealTimers(); });

  const bloqueos = () => leerDiario().filter(a => a.tipo === 'bloqueo');

  it('apunta la muerte si dejó de latir CON LA PANTALLA DELANTE', () => {
    const hace10min = Date.now() - 10 * 60_000;
    localStorage.setItem('v2avel.latido', JSON.stringify({ t: hace10min, visible: true }));
    revisarLatidoAnterior();
    expect(bloqueos()).toHaveLength(1);
    expect(bloqueos()[0].texto).toContain('dejó de responder');
    expect(bloqueos()[0].texto).toContain('10 min');
  });

  it('NO apunta nada si la app estaba en segundo plano', () => {
    /*
     * Con la app guardada en el bolsillo el móvil para los relojes a
     * propósito. Eso no es una congelación, y confundirlo llenaría el diario
     * de falsos positivos hasta volverlo inútil.
     */
    localStorage.setItem('v2avel.latido', JSON.stringify({ t: Date.now() - 30 * 60_000, visible: false }));
    revisarLatidoAnterior();
    expect(bloqueos()).toHaveLength(0);
  });

  it('NO apunta nada si se cerró y abrió enseguida', () => {
    localStorage.setItem('v2avel.latido', JSON.stringify({ t: Date.now() - 10_000, visible: true }));
    revisarLatidoAnterior();
    expect(bloqueos()).toHaveLength(0);
  });

  it('en el primer arranque de todos no inventa nada', () => {
    revisarLatidoAnterior();
    expect(bloqueos()).toHaveLength(0);
  });

  it('con el pulso guardado corrupto no revienta', () => {
    localStorage.setItem('v2avel.latido', 'esto no es json');
    expect(() => revisarLatidoAnterior()).not.toThrow();
  });

  it('late mientras la app vive', () => {
    const parar = latir();
    const primero = JSON.parse(localStorage.getItem('v2avel.latido')!);
    vi.advanceTimersByTime(15_000);
    const despues = JSON.parse(localStorage.getItem('v2avel.latido')!);
    expect(despues.t).toBeGreaterThan(primero.t);
    parar();
  });
});
