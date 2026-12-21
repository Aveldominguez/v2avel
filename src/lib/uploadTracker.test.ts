import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  uploadStarted, uploadFinished, getUploadsInFlight, subscribeUploads, __resetUploadTracker,
  vigilarSubidasAtascadas,
} from './uploadTracker';

beforeEach(() => __resetUploadTracker());

describe('contador de subidas en curso', () => {
  it('cuenta las que empiezan y descuenta las que acaban', () => {
    uploadStarted(); uploadStarted();
    expect(getUploadsInFlight()).toBe(2);
    uploadFinished();
    expect(getUploadsInFlight()).toBe(1);
    uploadFinished();
    expect(getUploadsInFlight()).toBe(0);
  });

  it('nunca baja de cero aunque se descuente de más', () => {
    // Si se quedara en negativo, Guardar creería que hay subidas fantasma y
    // se bloquearía para siempre.
    uploadFinished(); uploadFinished();
    expect(getUploadsInFlight()).toBe(0);
    uploadStarted();
    expect(getUploadsInFlight()).toBe(1);
  });

  it('avisa a quien escucha, incluido el valor actual al suscribirse', () => {
    uploadStarted();
    const vistos: number[] = [];
    const baja = subscribeUploads(n => vistos.push(n));
    uploadStarted();
    uploadFinished();
    baja();
    uploadStarted(); // ya no debería llegar
    expect(vistos).toEqual([1, 2, 1]);
  });
});

describe('la válvula de seguridad del contador', () => {
  /*
   * El 03/12/2026 una subida se quedó a medias, nadie la dio por terminada y
   * el botón Guardar estuvo bloqueado media escala. El 21/12/2026 volvió a
   * pasar con DOS fotos, y entonces se vio por qué la válvula no había
   * abierto: medía el tiempo que el contador llevaba quieto, así que dos
   * subidas en vuelo se turnaban para reiniciarle el plazo.
   *
   * Ahora se mide la edad de cada subida. Y Guardar ya no se bloquea: esto
   * sólo mueve el indicador de «subiendo».
   */
  beforeEach(() => { __resetUploadTracker(); vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('desatasca una subida que lleva más de tres minutos en marcha', () => {
    const parar = vigilarSubidasAtascadas();
    uploadStarted();
    expect(getUploadsInFlight()).toBe(1);
    vi.advanceTimersByTime(4 * 60_000);
    expect(getUploadsInFlight()).toBe(0);
    parar();
  });

  it('no toca una subida que acaba de empezar', () => {
    const parar = vigilarSubidasAtascadas();
    uploadStarted();
    vi.advanceTimersByTime(2 * 60_000);
    expect(getUploadsInFlight()).toBe(1);
    parar();
  });

  /*
   * El caso del 21/12/2026, exactamente. Con el plazo viejo esta prueba
   * fallaba: la segunda foto le reiniciaba el reloj a la primera y la
   * atascada no se soltaba nunca.
   */
  it('una subida atascada se suelta aunque otras sigan moviéndose', () => {
    const parar = vigilarSubidasAtascadas();
    uploadStarted();                    // la que se va a quedar atascada
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(60_000);
      uploadStarted();                  // movimiento constante al lado
    }
    // Han pasado 5 min: la primera lleva atascada de sobra y ya no está.
    expect(getUploadsInFlight()).toBeLessThan(6);
    // Y las recientes siguen contando, que es lo que no se puede romper.
    expect(getUploadsInFlight()).toBeGreaterThan(0);
    parar();
  });

  it('las que van rápidas no las toca ninguna vez', () => {
    const parar = vigilarSubidasAtascadas();
    for (let i = 0; i < 5; i++) {
      uploadStarted();
      vi.advanceTimersByTime(40_000);
      uploadFinished();
    }
    expect(getUploadsInFlight()).toBe(0);
    parar();
  });

  it('avisa al diario de que ha tenido que desatascar', () => {
    const dichos: string[] = [];
    const parar = vigilarSubidasAtascadas(t => dichos.push(t));
    uploadStarted();
    vi.advanceTimersByTime(4 * 60_000);
    expect(dichos).toHaveLength(1);
    expect(dichos[0]).toContain('en marcha');
    expect(dichos[0]).toContain('Recuperar archivos');
    parar();
  });

  it('no avisa dos veces por la misma subida', () => {
    const dichos: string[] = [];
    const parar = vigilarSubidasAtascadas(t => dichos.push(t));
    uploadStarted();
    vi.advanceTimersByTime(10 * 60_000);
    expect(dichos).toHaveLength(1);
    parar();
  });
});
