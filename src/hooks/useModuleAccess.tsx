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
        const [rol, acceso] = await Promise.all([
          supabase.from('user_roles').select('role').eq('user_id', user.id).eq('role', 'admin').maybeSingle(),
          supabase.from('user_module_access').select('module').eq('user_id', user.id),
        ]);

        /*
         * MIRAR EL ERROR. Esto es lo que arruinó una jornada entera.
         *
         * La librería de Supabase no lanza excepción cuando algo falla:
         * devuelve `data: null` y el error en un campo aparte. Antes aquí sólo
         * se recogía `data`, así que un segundo malo de cobertura llegaba como
         * una respuesta vacía, se interpretaba como «este usuario no tiene
         * ningún módulo», y —lo peor— SE GUARDABA EN EL MÓVIL.
         *
         * A partir de ahí la app quedaba bloqueada con «no tienes módulos»,
         * cerrarla del todo no servía de nada porque al abrir lo primero que
         * hacía era leer esa caché envenenada, y como también decía
         * `isAdmin: false` el administrador no podía ni entrar al panel a
         * arreglarlo. Un fallo de red de un segundo encerraba al agente para
         * el resto del turno.
         *
         * Tratándolo como lo que es —un fallo, no una respuesta— se conserva
         * la caché buena que ya hubiera y se dice la verdad: no se ha podido
         * comprobar.
         */
        const fallo = rol.error ?? acceso.error;
        if (fallo) throw fallo;

        const roleRow = rol.data;
        const accessRows = acceso.data;
        const isAdmin = !!roleRow;
        const modules = new Set<ModuleKey>((accessRows || []).map((r: { module: ModuleKey }) => r.module));
        const next = {
          isAdmin,
          rampa: isAdmin || modules.has('rampa'),
          equipos: isAdmin || modules.has('equipos'),
        };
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
