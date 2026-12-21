/**
 * Fase 2 de PLAN_POR_BLOQUES.md.
 *
 * Dos cosas se comprueban aquí por encima de todo:
 *
 * 1. Con el interruptor APAGADO no se pide nada ni se abre canal. Una fase
 *    apagada tiene que costar cero, o apagarla en rampa no serviría de nada.
 * 2. Un fallo de la consulta NO se guarda como «esta escala no tiene bodegas».
 *    Supabase devuelve el error en vez de lanzarlo, y darlo por vacío haría
 *    desaparecer de la pantalla bodegas que sí están escritas.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

type Respuesta = { data: unknown[] | null; error: { message: string } | null };

let respuesta: Respuesta = { data: [], error: null };
const select = vi.fn();
const removeChannel = vi.fn();
const subscribe = vi.fn();
/** El `callback` que el hook registra para las filas que llegan en vivo. */
let alLlegarFila: ((payload: { new: unknown }) => void) | null = null;

vi.mock('@/integrations/supabase/client', () => {
  const cadena = () => {
    const eslabón = {
      select: (...a: unknown[]) => { select(...a); return eslabón; },
      eq: () => eslabón,
      order: () => eslabón,
      limit: () => Promise.resolve(respuesta),
    };
    return eslabón;
  };
  return {
    supabase: {
      from: () => cadena(),
      channel: () => {
        const canal = {
          on: (_e: string, _f: unknown, cb: (p: { new: unknown }) => void) => {
            alLlegarFila = cb;
            return canal;
          },
          subscribe: () => { subscribe(); return canal; },
        };
        return canal;
      },
      removeChannel: (...a: unknown[]) => removeChannel(...a),
    },
  };
});

const alcanzable = vi.fn(() => true);
vi.mock('@/lib/backendReachability', () => ({
  isBackendReachable: () => alcanzable(),
}));

const apuntado = vi.fn();
vi.mock('@/lib/diario', () => ({
  anotar: (...a: unknown[]) => apuntado(...a),
}));

import { useBodegasDelRegistro } from './useBodegasDelRegistro';
import { ponerInterruptor } from '@/lib/interruptores';

const ESCALA = '2fda8d7f-77b5-40bf-a161-1f0294ead11a';
const OTRO = '41778992-28da-42e9-94ab-4d0b66164c62';

const fila = (campo: string, valor: string, anotado_en: string) => ({
  campo, valor, anotado_en, autor_id: OTRO, autor_nombre: 'Abel',
});

describe('useBodegasDelRegistro', () => {
  beforeEach(() => {
    localStorage.clear();
    respuesta = { data: [], error: null };
    alLlegarFila = null;
    alcanzable.mockReturnValue(true);
    select.mockClear();
    subscribe.mockClear();
    removeChannel.mockClear();
    apuntado.mockClear();
  });

  afterEach(() => vi.restoreAllMocks());

  it('apagado no pide nada ni abre canal', async () => {
    const { result } = renderHook(() => useBodegasDelRegistro(ESCALA));
    await waitFor(() => expect(result.current.cargado).toBe(false));
    expect(select).not.toHaveBeenCalled();
    expect(subscribe).not.toHaveBeenCalled();
    expect(result.current.vigentes.size).toBe(0);
  });

  it('encendido y sin escala tampoco pide nada', async () => {
    ponerInterruptor('bodegas-del-registro', true);
    renderHook(() => useBodegasDelRegistro(undefined));
    await waitFor(() => expect(subscribe).not.toHaveBeenCalled());
    expect(select).not.toHaveBeenCalled();
  });

  it('encendido lee la escala y abre el canal', async () => {
    ponerInterruptor('bodegas-del-registro', true);
    respuesta = {
      data: [fila('wizz-hold-a32111', 'NIL', '2026-12-21T07:45:11.000Z')],
      error: null,
    };
    const { result } = renderHook(() => useBodegasDelRegistro(ESCALA));
    await waitFor(() => expect(result.current.cargado).toBe(true));
    expect(result.current.anotaciones).toBe(1);
    expect(result.current.vigentes.get('wizz-hold-a32111')?.valor).toBe('NIL');
    expect(subscribe).toHaveBeenCalledTimes(1);
  });

  it('un error devuelto NO se guarda como escala vacía', async () => {
    ponerInterruptor('bodegas-del-registro', true);
    respuesta = { data: null, error: { message: 'JWT expired' } };
    const { result } = renderHook(() => useBodegasDelRegistro(ESCALA));
    await waitFor(() => expect(apuntado).toHaveBeenCalled());
    expect(result.current.cargado).toBe(false);
    expect(result.current.vigentes.size).toBe(0);
    expect(String(apuntado.mock.calls[0][1])).toContain('JWT expired');
  });

  it('sin servidor no se intenta la consulta', async () => {
    ponerInterruptor('bodegas-del-registro', true);
    alcanzable.mockReturnValue(false);
    const { result } = renderHook(() => useBodegasDelRegistro(ESCALA));
    await waitFor(() => expect(subscribe).toHaveBeenCalled());
    expect(select).not.toHaveBeenCalled();
    expect(result.current.cargado).toBe(false);
  });

  it('una fila que llega en vivo se suma a lo que ya había', async () => {
    ponerInterruptor('bodegas-del-registro', true);
    respuesta = {
      data: [fila('wizz-hold-a32111', 'NIL', '2026-12-21T07:45:11.000Z')],
      error: null,
    };
    const { result } = renderHook(() => useBodegasDelRegistro(ESCALA));
    await waitFor(() => expect(result.current.cargado).toBe(true));

    act(() => {
      alLlegarFila?.({
        new: { ...fila('wizz-hold-a32121', '2DAA', '2026-12-21T07:50:00.000Z'), bloque: 'bodegas' },
      });
    });

    await waitFor(() => expect(result.current.anotaciones).toBe(2));
    expect(result.current.vigentes.get('wizz-hold-a32121')?.valor).toBe('2DAA');
  });

  it('una corrección que llega en vivo gana a la que había', async () => {
    ponerInterruptor('bodegas-del-registro', true);
    respuesta = {
      data: [fila('wizz-hold-a32133', '1DAA 1BG DAA', '2026-12-21T07:45:41.000Z')],
      error: null,
    };
    const { result } = renderHook(() => useBodegasDelRegistro(ESCALA));
    await waitFor(() => expect(result.current.cargado).toBe(true));

    act(() => {
      alLlegarFila?.({
        new: {
          ...fila('wizz-hold-a32133', '3DAA 2BG DAA', '2026-12-21T07:46:42.000Z'),
          bloque: 'bodegas',
        },
      });
    });

    await waitFor(() => expect(result.current.anotaciones).toBe(2));
    expect(result.current.vigentes.get('wizz-hold-a32133')?.valor).toBe('3DAA 2BG DAA');
  });

  it('una fila de otro bloque se ignora: aquí sólo se pintan bodegas', async () => {
    ponerInterruptor('bodegas-del-registro', true);
    const { result } = renderHook(() => useBodegasDelRegistro(ESCALA));
    await waitFor(() => expect(result.current.cargado).toBe(true));

    act(() => {
      alLlegarFila?.({
        new: { ...fila('wizz-bt', '12', '2026-12-21T07:50:00.000Z'), bloque: 'equipaje' },
      });
    });

    expect(result.current.anotaciones).toBe(0);
  });

  it('al cerrar la pantalla se cierra el canal', async () => {
    ponerInterruptor('bodegas-del-registro', true);
    const { unmount } = renderHook(() => useBodegasDelRegistro(ESCALA));
    await waitFor(() => expect(subscribe).toHaveBeenCalled());
    unmount();
    expect(removeChannel).toHaveBeenCalledTimes(1);
  });
});
