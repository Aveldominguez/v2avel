import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

/**
 * El fallo que encerró al agente durante una jornada entera.
 *
 * La librería de Supabase no lanza excepción cuando algo va mal: devuelve
 * `data: null` y el error aparte. Al ignorarlo, un segundo de mala cobertura
 * se leía como «este usuario no tiene ningún módulo» y —lo grave— se GUARDABA
 * en el móvil. A partir de ahí la app bloqueaba, cerrarla del todo no servía
 * porque al abrir volvía a leer lo guardado, y como también decía que no era
 * administrador, no podía entrar al panel a arreglarlo.
 *
 * La regla, para siempre: un fallo NUNCA se guarda como si fuera una respuesta.
 */
const respuesta = vi.hoisted(() => ({
  rol: { data: null as unknown, error: null as unknown },
  acceso: { data: null as unknown, error: null as unknown },
  /** Cuántas veces se ha ido al servidor de verdad. */
  consultas: 0,
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (tabla: string) => {
      respuesta.consultas++;
      const cadena: Record<string, unknown> = {};
      const devolver = () => (tabla === 'user_roles' ? respuesta.rol : respuesta.acceso);
      ['select', 'eq'].forEach(m => { cadena[m] = () => cadena; });
      cadena.maybeSingle = () => Promise.resolve(devolver());
      (cadena as { then?: unknown }).then = (f: (v: unknown) => unknown) => Promise.resolve(devolver()).then(f);
      return cadena;
    },
  },
}));

// Estable entre renders: si devolviera un objeto nuevo cada vez, el efecto
// que depende de `user` se relanzaría sin parar y la prueba se comería la
// memoria del proceso.
const SESION = vi.hoisted(() => ({ user: { id: 'u1' }, loading: false }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => SESION }));

const CLAVE = 'module_access_cache_v1_u1';

describe('useModuleAccess', () => {
  beforeEach(() => {
    localStorage.clear();
    respuesta.rol = { data: null, error: null };
    respuesta.acceso = { data: null, error: null };
    respuesta.consultas = 0;
  });

  it('un fallo del servidor NO se guarda como «no tienes acceso»', async () => {
    const { useModuleAccess, olvidarConsultaEnVuelo } = await import('./useModuleAccess');
    olvidarConsultaEnVuelo();
    respuesta.acceso = { data: null, error: { message: 'Failed to fetch' } };

    const { result } = renderHook(() => useModuleAccess());
    await waitFor(() => expect(result.current.loading).toBe(false));

    // Esto es lo que arruinaba la jornada: que quedara apuntado en el móvil.
    expect(localStorage.getItem(CLAVE)).toBeNull();
    expect(result.current.error).toBe(true);
  });

  it('una respuesta buena sí se guarda, para que funcione sin cobertura', async () => {
    const { useModuleAccess, olvidarConsultaEnVuelo } = await import('./useModuleAccess');
    olvidarConsultaEnVuelo();
    respuesta.acceso = { data: [{ module: 'rampa' }], error: null };

    const { result } = renderHook(() => useModuleAccess());
    await waitFor(() => expect(result.current.rampa).toBe(true));

    expect(JSON.parse(localStorage.getItem(CLAVE) ?? '{}').rampa).toBe(true);
    expect(result.current.error).toBe(false);
  });

  it('con un fallo después, se conserva el acceso que ya estaba guardado', async () => {
    // Sin cobertura la app tiene que seguir dejando trabajar, no bloquear.
    localStorage.setItem(CLAVE, JSON.stringify({ rampa: true, equipos: false, isAdmin: false }));
    const { useModuleAccess, olvidarConsultaEnVuelo } = await import('./useModuleAccess');
    olvidarConsultaEnVuelo();
    respuesta.acceso = { data: null, error: { message: 'Failed to fetch' } };

    const { result } = renderHook(() => useModuleAccess());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.rampa).toBe(true);
    expect(result.current.error).toBe(false);
  });

  /*
   * El hook lo llaman media docena de componentes —App dos veces— y cada uno
   * lanzaba SUS DOS consultas. En el diario del 06/12/2026 salieron seis «no
   * se pudo comprobar el acceso» en el mismo segundo, y nueve en otro móvil:
   * una docena de peticiones a la vez en el arranque, haciendo cola y
   * abortando juntas sobre una cobertura mala.
   */
  it('seis componentes preguntando son DOS consultas, no doce', async () => {
    const { useModuleAccess, olvidarConsultaEnVuelo } = await import('./useModuleAccess');
    olvidarConsultaEnVuelo();
    respuesta.acceso = { data: [{ module: 'rampa' }], error: null };

    const vistas = Array.from({ length: 6 }, () => renderHook(() => useModuleAccess()));
    await waitFor(() => vistas.forEach(v => expect(v.result.current.rampa).toBe(true)));

    // user_roles + user_module_access, una sola vez para todos.
    expect(respuesta.consultas).toBe(2);
  });

  it('cuando la compartida termina, el siguiente vuelve a preguntar de verdad', async () => {
    // Compartir la petición en vuelo no debe convertirse en una caché: un
    // fallo guardado es lo que encerró al agente una jornada entera.
    const { useModuleAccess, olvidarConsultaEnVuelo } = await import('./useModuleAccess');
    olvidarConsultaEnVuelo();
    respuesta.acceso = { data: [{ module: 'rampa' }], error: null };

    const primera = renderHook(() => useModuleAccess());
    await waitFor(() => expect(primera.result.current.rampa).toBe(true));
    expect(respuesta.consultas).toBe(2);

    const segunda = renderHook(() => useModuleAccess());
    await waitFor(() => expect(segunda.result.current.rampa).toBe(true));
    expect(respuesta.consultas).toBe(4);
  });
});
