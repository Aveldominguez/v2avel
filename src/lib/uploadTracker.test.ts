import { describe, it, expect, beforeEach, afterEach, vi, beforeEach } from 'vitest';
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
   * el botón Guardar estuvo bloqueado media escala: «Guardar bloqueado: 1
   * subida(s) a medias» a las 17:53 y otra vez a las 18:30, en el mismo
   * vuelo. Sólo se arreglaba cerrando la app, porque el contador vive en
   * memoria. No poder guardar con el avión en puerta pierde horas que no se
   * recuperan; una foto que todavía iba en camino se queda en la copia del
   * móvil y vuelve con el recuperador.
   */
  beforeEach(() => { __resetUploadTracker(); vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('desatasca el contador si lleva más de tres minutos sin moverse', () => {
    const parar = vigilarSubidasAtascadas();
    uploadStarted();
    expect(getUploadsInFlight()).toBe(1);
    vi.advanceTimersByTime(4 * 60_000);
    expect(getUploadsInFlight()).toBe(0);
    parar();
  });

  it('no toca nada si las subidas van avanzando', () => {
    const parar = vigilarSubidasAtascadas();
    uploadStarted();
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(60_000);
      uploadStarted();            // sigue habiendo movimiento
    }
    expect(getUploadsInFlight()).toBeGreaterThan(0);
    parar();
  });

  it('avisa al diario de que ha tenido que desatascar', () => {
    const dichos: string[] = [];
    const parar = vigilarSubidasAtascadas(t => dichos.push(t));
    uploadStarted();
    vi.advanceTimersByTime(4 * 60_000);
    expect(dichos).toHaveLength(1);
    expect(dichos[0]).toContain('sin moverse');
    parar();
  });
});
