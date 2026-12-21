/**
 * Fase 2 de PLAN_POR_BLOQUES.md.
 *
 * Lo que de verdad importa de un interruptor de fase: que APAGADO sea lo que
 * sale por defecto pase lo que pase. Un almacén lleno, una clave con basura
 * dentro o un navegador que bloquea `localStorage` tienen que dar apagado, no
 * encendido: encendido por accidente significa media rampa con una fase sin
 * probar.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { interruptorEncendido, ponerInterruptor, ENCENDIDO } from './interruptores';

const CLAVE = 'v2avel.interruptor.bodegas-del-registro';

describe('interruptores', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('sin nada guardado está apagado', () => {
    expect(interruptorEncendido('bodegas-del-registro')).toBe(false);
  });

  it('se enciende y se lee encendido', () => {
    ponerInterruptor('bodegas-del-registro', true);
    expect(localStorage.getItem(CLAVE)).toBe(ENCENDIDO);
    expect(interruptorEncendido('bodegas-del-registro')).toBe(true);
  });

  it('apagar borra la clave, no deja un «no» que mañana se lea mal', () => {
    ponerInterruptor('bodegas-del-registro', true);
    ponerInterruptor('bodegas-del-registro', false);
    expect(localStorage.getItem(CLAVE)).toBe(null);
    expect(interruptorEncendido('bodegas-del-registro')).toBe(false);
  });

  it('un valor que no es el esperado cuenta como apagado', () => {
    localStorage.setItem(CLAVE, 'true');
    expect(interruptorEncendido('bodegas-del-registro')).toBe(false);
    localStorage.setItem(CLAVE, '1');
    expect(interruptorEncendido('bodegas-del-registro')).toBe(false);
  });

  it('si no se puede leer el almacén, apagado', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    expect(interruptorEncendido('bodegas-del-registro')).toBe(false);
  });

  it('si no se puede escribir, no revienta la pantalla', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('lleno');
    });
    expect(() => ponerInterruptor('bodegas-del-registro', true)).not.toThrow();
  });

  it('avisa a la pestaña para que las pantallas abiertas se enteren', () => {
    const oído = vi.fn();
    window.addEventListener('v2avel:interruptor', oído);
    ponerInterruptor('bodegas-del-registro', true);
    expect(oído).toHaveBeenCalledTimes(1);
    window.removeEventListener('v2avel:interruptor', oído);
  });
});
