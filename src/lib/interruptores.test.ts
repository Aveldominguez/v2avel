/**
 * Fase 2 de PLAN_POR_BLOQUES.md.
 *
 * Lo que de verdad importa de un interruptor de fase: que SU valor por
 * defecto sea lo que sale pase lo que pase. Un almacén lleno, una clave con
 * basura dentro o un navegador que bloquea `localStorage` no pueden dar lo
 * contrario de lo que se decidió — encendido por accidente significa media
 * rampa con una fase sin probar, y apagado por accidente significa una fase
 * probada que no está funcionando y nadie se entera.
 *
 * Una fase nace apagada y se enciende por defecto cuando ya se ha probado en
 * rampa. Lo que no cambia nunca es poder apagarla a mano en un aparato y que
 * siga apagada mañana.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { interruptorEncendido, ponerInterruptor, ENCENDIDO, APAGADO } from './interruptores';

const CLAVE = 'v2avel.interruptor.bodegas-del-registro';
const CLAVE_TIEMPOS = 'v2avel.interruptor.tiempos-al-registro';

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

  /*
   * Esta prueba decía antes lo contrario: «apagar borra la clave, no deja un
   * «no» que mañana se lea mal». Valía mientras TODOS nacían apagados, porque
   * entonces borrar y apagar eran la misma cosa. Desde que
   * `tiempos-al-registro` nace encendido ya no: borrar sería encender. El «no»
   * que se temía ahora es una constante con nombre, `APAGADO`, y lo que se lee
   * mal no es ése sino cualquier otro — eso lo cubre la prueba de abajo.
   */
  it('apagar deja dicho que está apagado, y sigue apagado al releerlo', () => {
    ponerInterruptor('bodegas-del-registro', true);
    ponerInterruptor('bodegas-del-registro', false);
    expect(localStorage.getItem(CLAVE)).toBe(APAGADO);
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

  /*
   * El de los tiempos nace encendido desde el 22/12/2026. Lo que importa de
   * verdad no es que arranque encendido, sino que quien lo apague en rampa lo
   * encuentre apagado mañana: ésa es la razón de ser de estos interruptores.
   */
  describe('el de los tiempos, que nace encendido', () => {
    it('sin nada guardado está encendido', () => {
      expect(interruptorEncendido('tiempos-al-registro')).toBe(true);
    });

    it('apagarlo lo deja apagado, y al releerlo sigue apagado', () => {
      ponerInterruptor('tiempos-al-registro', false);
      expect(localStorage.getItem(CLAVE_TIEMPOS)).toBe(APAGADO);
      expect(interruptorEncendido('tiempos-al-registro')).toBe(false);
    });

    it('un valor que no se entiende vuelve a su defecto, que es encendido', () => {
      localStorage.setItem(CLAVE_TIEMPOS, 'true');
      expect(interruptorEncendido('tiempos-al-registro')).toBe(true);
    });

    it('si no se puede leer el almacén, también encendido', () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('bloqueado');
      });
      expect(interruptorEncendido('tiempos-al-registro')).toBe(true);
      // Y el otro, que nace apagado, sigue dando apagado en el mismo caso.
      expect(interruptorEncendido('bodegas-del-registro')).toBe(false);
    });
  });

  it('avisa a la pestaña para que las pantallas abiertas se enteren', () => {
    const oído = vi.fn();
    window.addEventListener('v2avel:interruptor', oído);
    ponerInterruptor('bodegas-del-registro', true);
    expect(oído).toHaveBeenCalledTimes(1);
    window.removeEventListener('v2avel:interruptor', oído);
  });
});
