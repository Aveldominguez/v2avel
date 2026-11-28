import { useEffect } from 'react';
import {
  PUERTA_ALTERNATIVA, recordarPermiso, usandoAlternativa,
} from '@/config/puertas';
import { olvidarAccesoGuardado } from '@/hooks/useModuleAccess';

/**
 * La red de seguridad de la conexión alternativa.
 *
 * Quien la tiene concedida entra SIEMPRE por el servidor propio, porque la
 * elección queda guardada en el móvil. Eso es lo que la hace útil el día que
 * la operadora bloquea… y lo que deja al agente encerrado si ese servidor no
 * responde: la app insiste en una puerta muerta, cerrarla y abrirla no cambia
 * nada, y el interruptor para apagarla vive en el panel de administración, al
 * que tampoco se puede llegar sin servidor.
 *
 * Esto lo comprueba al arrancar. Si la puerta alternativa no contesta pero la
 * normal sí, se vuelve sola al camino de siempre. Lo importante es la segunda
 * mitad de esa frase: si NINGUNA de las dos contesta no se toca nada, porque
 * entonces no es que la puerta esté rota, es que no hay cobertura, y cambiarla
 * sólo serviría para perder el único camino que puede que funcione luego.
 */

/** Marca de «ya lo he mirado en este arranque», para no entrar en bucle. */
const YA_MIRADO = 'v2avel.puerta.vigilada';

const ESPERA_MS = 7000;

/**
 * ¿Contesta este servidor? No importa QUÉ conteste —un 401 vale— sino que la
 * petición llegue a completarse. Con `no-cors` no dependemos de cabeceras.
 */
const contesta = async (base: string): Promise<boolean> => {
  const ctrl = new AbortController();
  const reloj = setTimeout(() => ctrl.abort(), ESPERA_MS);
  try {
    await fetch(`${base}/rest/v1/?_vigia=${Date.now()}`, {
      method: 'HEAD',
      mode: 'no-cors',
      cache: 'no-store',
      signal: ctrl.signal,
    });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(reloj);
  }
};

export const PuertaVigilante: React.FC = () => {
  useEffect(() => {
    if (!usandoAlternativa()) return;

    let hecho = false;
    try {
      if (sessionStorage.getItem(YA_MIRADO)) return;
      sessionStorage.setItem(YA_MIRADO, '1');
    } catch {
      // Sin sessionStorage no hay forma de evitar el bucle: mejor no hacer
      // nada que arriesgarse a recargar sin parar.
      return;
    }

    (async () => {
      if (await contesta(PUERTA_ALTERNATIVA.supabase)) return;

      const normal = String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '');
      if (!normal || !(await contesta(normal))) return; // No hay cobertura: no se toca nada.

      if (hecho) return;
      hecho = true;
      console.warn('[puerta] la alternativa no contesta y la normal sí; se vuelve a la normal');
      recordarPermiso(false);
      olvidarAccesoGuardado();
      window.location.reload();
    })();

    return () => { hecho = true; };
  }, []);

  return null;
};
