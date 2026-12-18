import { describe, it, expect } from 'vitest';
import { decideConnectivity, probeIntervalMs, type Connectivity } from '@/utils/connectivityState';

/**
 * Los cortes de red del 18/12/2026.
 *
 * Catorce cortes, 2 h 24 min sin llegar al servidor, el más largo de 36 min.
 * No es un día raro: 16/12 fueron 41 min y 17/12 una hora. Va a más.
 *
 * Lo que convertía el corte en trabajo perdido no era el corte. Era que el
 * guardado decidía si hablar con el servidor mirando `navigator.onLine`, que
 * en la rampa dice «sí» casi siempre: hay 5G de sobra, lo que no hay es
 * respuesta. Así que lanzaba la petición igual y esperaba los 15 s del tope
 * antes de rendirse y caer a la cola. 31 veces ese día.
 *
 * Mientras tanto el formulario decidía con `isBackendReachable()`. Las dos
 * mitades del mismo guardado miraban cosas distintas.
 */

const TOPE_GUARDADO_MS = 15_000;

/** La puerta de antes: ¿tiene red el móvil? */
const puertaVieja = (navigatorOnline: boolean): boolean => navigatorOnline;

/** La puerta de ahora: ¿se llega al servidor? */
const puertaNueva = (estado: Connectivity): boolean => estado === 'online';

/** Lo que cuesta un Guardar, según se intente la red o no. */
const esperaMs = (seIntenta: boolean): number => (seIntenta ? TOPE_GUARDADO_MS : 0);

describe('la puerta del guardado durante un corte', () => {
  it('EL FALLO: con red pero sin servidor, la puerta vieja dejaba pasar', () => {
    // El caso de la rampa: 5G lleno, servidor inalcanzable.
    const estado = decideConnectivity(true, false);
    expect(estado).toBe('unreachable');
    expect(puertaVieja(true)).toBe(true);        // ← se lanzaba la petición
    expect(esperaMs(puertaVieja(true))).toBe(15_000);
  });

  it('la puerta nueva no la deja pasar, y el guardado es inmediato', () => {
    const estado = decideConnectivity(true, false);
    expect(puertaNueva(estado)).toBe(false);
    expect(esperaMs(puertaNueva(estado))).toBe(0);
  });

  it('sin cobertura las dos puertas coinciden: no hay nada que intentar', () => {
    const estado = decideConnectivity(false, null);
    expect(estado).toBe('offline');
    expect(puertaVieja(false)).toBe(false);
    expect(puertaNueva(estado)).toBe(false);
  });

  it('con servidor, la puerta nueva deja pasar igual que antes', () => {
    const estado = decideConnectivity(true, true);
    expect(estado).toBe('online');
    expect(puertaNueva(estado)).toBe(true);
  });

  it('al arrancar, sin haber comprobado todavía, se intenta', () => {
    // Importa: al abrir la app no se manda todo a la cola por no haber
    // preguntado aún.
    expect(puertaNueva(decideConnectivity(true, null))).toBe(true);
  });

  it('los 31 intentos del 18/12 eran casi ocho minutos de espera en seco', () => {
    const perdido = 31 * esperaMs(puertaVieja(true));
    expect(Math.round(perdido / 60_000)).toBe(8);
    expect(31 * esperaMs(puertaNueva('unreachable'))).toBe(0);
  });
});

/**
 * Y el otro medio arreglo: avisar al detector en cuanto una petición falla.
 */
describe('cuánto tarda la app en enterarse de un corte', () => {
  it('creyéndose conectada, la siguiente ronda tarda hasta un minuto', () => {
    expect(probeIntervalMs('online')).toBe(60_000);
  });

  it('una vez enterada, pregunta tres veces más a menudo', () => {
    expect(probeIntervalMs('unreachable')).toBe(20_000);
    expect(probeIntervalMs('unreachable')).toBeLessThan(probeIntervalMs('online'));
  });

  it('EL HUECO: en ese minuto cabían varios Guardar de 15 s cada uno', () => {
    // Por eso el guardado avisa ahora al detector en su propio catch, en vez
    // de esperar a la ronda. El 18/12 hubo siete esperas seguidas entre las
    // 14:35 y las 14:58.
    expect(Math.floor(probeIntervalMs('online') / TOPE_GUARDADO_MS)).toBe(4);
  });
});
