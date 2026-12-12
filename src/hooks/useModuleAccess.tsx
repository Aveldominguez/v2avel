import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import type { ModuleKey } from '@/types/equipment';
import { anotar } from '@/lib/diario';
import { decirElFallo } from '@/lib/decirElFallo';

interface ModuleAccess {
  loading: boolean;
  rampa: boolean;
  equipos: boolean;
  isAdmin: boolean;
  /** true si no se pudo comprobar el acceso (red/servidor) y no había caché. */
  error: boolean;
}

const CACHE_KEY = (uid: string) => `module_access_cache_v1_${uid}`;

type PermisosCacheados = Omit<ModuleAccess, 'loading' | 'error'>;

const readCache = (uid: string): PermisosCacheados | null => {
  try {
    const raw = localStorage.getItem(CACHE_KEY(uid));
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
};

const writeCache = (uid: string, val: PermisosCacheados) => {
  try { localStorage.setItem(CACHE_KEY(uid), JSON.stringify(val)); } catch { /* ignore */ }
};

/**
 * Tira la copia guardada de los permisos, de todos los usuarios de este móvil.
 *
 * Es la salida de emergencia. Si por lo que sea queda guardado un «no tienes
 * acceso» que no es verdad, la app bloquea y cerrarla no arregla nada, porque
 * al abrir vuelve a leerlo. Esto lo borra para que la siguiente consulta
 * empiece de cero.
 */
export const olvidarAccesoGuardado = (): void => {
  try {
    const claves = Object.keys(localStorage).filter(k => k.startsWith('module_access_cache_v1_'));
    claves.forEach(k => localStorage.removeItem(k));
  } catch { /* ignore */ }
};

/**
 * Una sola consulta para todos los que preguntan.
 *
 * `useModuleAccess` lo llaman media docena de componentes —App dos veces— y
 * cada uno lanzaba SUS DOS consultas. En arranque eso son una docena de
 * peticiones a la vez, todas con 20 s de paciencia, y cuando la cobertura es
 * mala abortan juntas: en el diario del 06/12/2026 salieron seis «no se pudo
 * comprobar el acceso» en el MISMO segundo, y nueve en otro móvil.
 *
 * El navegador sólo abre unas pocas conexiones por servidor, así que esa
 * docena no va en paralelo: hace cola, y la cola se come el tiempo de lo que
 * el agente sí está esperando. Aquí se comparte la petición que ya va en
 * vuelo, de modo que doce vuelven a ser dos.
 *
 * No se guarda el resultado: sólo se comparte mientras está en el aire. Un
 * fallo cacheado es justo lo que encerró al agente una jornada entera.
 */
interface Permisos { isAdmin: boolean; rampa: boolean; equipos: boolean }

let enVuelo: { uid: string; promesa: Promise<Permisos> } | null = null;

const consultarPermisos = (uid: string): Promise<Permisos> => {
  if (enVuelo?.uid === uid) return enVuelo.promesa;

  const promesa = (async (): Promise<Permisos> => {
    const [rol, acceso] = await Promise.all([
      supabase.from('user_roles').select('role').eq('user_id', uid).eq('role', 'admin').maybeSingle(),
      supabase.from('user_module_access').select('module').eq('user_id', uid),
    ]);

    /*
     * MIRAR EL ERROR. Esto es lo que arruinó una jornada entera.
     *
     * La librería de Supabase no lanza excepción cuando algo falla: devuelve
     * `data: null` y el error en un campo aparte. Antes aquí sólo se recogía
     * `data`, así que un segundo malo de cobertura llegaba como una respuesta
     * vacía, se interpretaba como «este usuario no tiene ningún módulo», y
     * —lo peor— SE GUARDABA EN EL MÓVIL.
     *
     * A partir de ahí la app quedaba bloqueada con «no tienes módulos»,
     * cerrarla del todo no servía de nada porque al abrir lo primero que hacía
     * era leer esa caché envenenada, y como también decía `isAdmin: false` el
     * administrador no podía ni entrar al panel a arreglarlo. Un fallo de red
     * de un segundo encerraba al agente para el resto del turno.
     */
    const fallo = rol.error ?? acceso.error;
    if (fallo) throw fallo;

    const isAdmin = !!rol.data;
    const modules = new Set<ModuleKey>((acceso.data || []).map((r: { module: ModuleKey }) => r.module));
    return {
      isAdmin,
      rampa: isAdmin || modules.has('rampa'),
      equipos: isAdmin || modules.has('equipos'),
    };
  })();

  // En cuanto termina —bien o mal— deja de compartirse, para que el siguiente
  // que pregunte vuelva a intentarlo de verdad.
  enVuelo = { uid, promesa };
  void promesa.catch(() => undefined).finally(() => {
    if (enVuelo?.promesa === promesa) enVuelo = null;
  });

  return promesa;
};

/** Para los tests: olvida la consulta que estuviera compartiéndose. */
export const olvidarConsultaEnVuelo = (): void => { enVuelo = null; };

/**
 * Returns which modules the current user can access.
 * Hydrated synchronously from localStorage so it works offline.
 */
export const useModuleAccess = (): ModuleAccess => {
  const { user, loading: authLoading } = useAuth();

  const initial: ModuleAccess = (() => {
    if (user) {
      const cached = readCache(user.id);
      if (cached) return { loading: false, error: false, ...cached };
    }
    return { loading: true, rampa: false, equipos: false, isAdmin: false, error: false };
  })();

  const [state, setState] = useState<ModuleAccess>(initial);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (authLoading) return;
      if (!user) {
        if (!cancelled) setState({ loading: false, rampa: false, equipos: false, isAdmin: false, error: false });
        return;
      }

      // Always serve cached value immediately if present
      const cached = readCache(user.id);
      if (cached && !cancelled) setState({ loading: false, error: false, ...cached });

      try {
        const next = await consultarPermisos(user.id);
        writeCache(user.id, next);
        if (!cancelled) setState({ loading: false, error: false, ...next });
      } catch (e) {
        // Al diario: este es el fallo que encerró al agente una jornada
        // entera. Saber a qué hora falló y si había caché es medio
        // diagnóstico hecho.
        anotar('error', `no se pudo comprobar el acceso: ${decirElFallo(e)}${cached ? ' (había copia guardada)' : ' (SIN copia guardada: la app bloquea)'}`);
        // Sin conexión o error del servidor. Se marca como error para que la app
        // lo diga claramente en vez de tratarlo como "este usuario no tiene
        // módulos", que es lo que provocaba el rebote infinito con /auth.
        if (!cancelled && !cached) {
          setState({ loading: false, rampa: false, equipos: false, isAdmin: false, error: true });
        }
      }
    };
    run();
    return () => { cancelled = true; };
  }, [user, authLoading]);

  return state;
};
