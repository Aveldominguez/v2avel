import { describe, it, expect } from 'vitest';
import { esCreacion } from './rescatarPendientes';
import type { LocalTurnaround } from './turnaroundLocalStore';
import { yaEstaba } from '@/hooks/useOfflineSync';
import { FalloAlCrear, idDelFallo } from '@/hooks/useTurnarounds';

/**
 * LA ESCALA DUPLICADA DEL 17/12/2026.
 *
 * Dos pares en la misma jornada, los dos con mala cobertura en remoto:
 *
 *   W47546 → 247df39a (15:59:48, nunca más tocada) y d28e02f1 (15:59:58)
 *   TO4638 → ff4b2652 (18:24:14, nunca más tocada) y e9aa6e56 (18:24:39)
 *
 * Diez y veinticinco segundos entre las dos filas, y en los dos casos la
 * primera se quedó vacía mientras el operario trabajaba la segunda.
 *
 * La cadena completa:
 *   1. Guardar escala nueva. `createTurnaround` inserta SIN identificador y
 *      deja que el servidor invente uno.
 *   2. La petición se corta (AbortError: hubo 15 el 17/12). Pero el INSERT ya
 *      había entrado: la fila EXISTE.
 *   3. El formulario lo da por fallido y encola el reintento con
 *      `turnaroundId: id`, que al crear una escala nueva es `undefined`
 *      porque todavía no hay `id` en la ruta.
 *   4. La cola inserta otra vez sin identificador → el servidor inventa OTRO
 *      → segunda fila. Eso es el duplicado.
 *   5. Y si el reintento sí llevaba identificador (el del rescatador), chocaba
 *      con la clave primaria y se trataba como fallo de red: diez reintentos,
 *      `reportBackendFailure` en cada uno y la operación tirada al final.
 *      El 17/12 hubo nueve choques seguidos entre las 14:16 y las 14:29.
 */

const escala = (p: Partial<LocalTurnaround>): LocalTurnaround => ({
  id: 'x', user_id: 'u', flightNumber: 'W47546', date: '2026-12-17',
  airline: 'WZZ' as LocalTurnaround['airline'], times: {} as LocalTurnaround['times'],
  fieldValues: [], observations: '', createdAt: '', updatedAt: '', ...p,
});

describe('el identificador viaja dentro del fallo de creación', () => {
  it('sin identificador, la cola insertaría sin él y el servidor inventa otro', () => {
    // El paso 3 de la cadena: así era antes, y así nacía el duplicado.
    const sinId: string | undefined = undefined;
    expect(sinId ?? idDelFallo(new Error('Fetch is aborted'))).toBeUndefined();
  });

  it('createTurnaround manda el identificador que ya generó en el móvil', () => {
    const fallo = new FalloAlCrear('247df39a-536d-46d1-b21c-1cb771e40fb6', new Error('Fetch is aborted'));
    expect(idDelFallo(fallo)).toBe('247df39a-536d-46d1-b21c-1cb771e40fb6');
    // Y sigue siendo un Error de verdad, con su mensaje, para los registros.
    expect(fallo.message).toBe('Fetch is aborted');
  });

  it('un fallo cualquiera no inventa identificadores', () => {
    expect(idDelFallo(new Error('vaya'))).toBeUndefined();
    expect(idDelFallo(null)).toBeUndefined();
    expect(idDelFallo({ code: '23505' })).toBeUndefined();
  });
});

describe('un choque de clave primaria significa «ya estaba»', () => {
  it('reconoce el código de Postgres', () => {
    expect(yaEstaba({ code: '23505' })).toBe(true);
  });

  it('reconoce también el texto, porque PostgREST no siempre trae el código', () => {
    expect(yaEstaba({
      message: 'duplicate key value violates unique constraint "turnarounds_pkey"',
    })).toBe(true);
  });

  it('NO confunde un fallo de red con un choque', () => {
    // Importa: si lo confundiera, daría por subida una escala que no lo está.
    expect(yaEstaba({ message: 'Fetch is aborted' })).toBe(false);
    expect(yaEstaba({ message: 'Load failed' })).toBe(false);
    expect(yaEstaba(new Error('AbortError'))).toBe(false);
    expect(yaEstaba(null)).toBe(false);
    expect(yaEstaba('23505')).toBe(false);
  });
});

describe('crear o actualizar: no confundirlos al reintentar', () => {
  /*
   * Esto hay que vigilarlo desde que las escalas se crean CON su
   * identificador del móvil: a partir de ahí `_localId === id` también en las
   * que ya están subidas, y ése era el único indicio que había.
   */
  it('una escala que nunca subió se crea', () => {
    expect(esCreacion(escala({ id: 'local-1', _localId: 'local-1' }))).toBe(true);
  });

  it('una ya confirmada por el servidor se ACTUALIZA, aunque el id coincida', () => {
    // Si se tratara como creación: choque de clave primaria → «ya estaba» →
    // se daría por buena y el cambio del operario se perdería sin decir nada.
    expect(esCreacion(escala({ id: 'local-1', _localId: 'local-1', _enServidor: true }))).toBe(false);
  });

  it('las escalas viejas de los móviles siguen bien sin la marca nueva', () => {
    // Antes del cambio, el servidor inventaba el id: al confirmarse quedaba
    // distinto del local, y eso ya bastaba para saber que había que actualizar.
    expect(esCreacion(escala({ id: 'd28e02f1', _localId: '247df39a' }))).toBe(false);
  });

  it('una bajada del servidor nunca se reintenta como creación', () => {
    expect(esCreacion(escala({ id: 'e9aa6e56', _enServidor: true }))).toBe(false);
  });
});
