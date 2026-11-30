import { useEffect } from 'react';
import {
  PUERTA_ALTERNATIVA, hayPermiso, usandoAlternativa, usarPuerta,
} from '@/config/puertas';
import { olvidarAccesoGuardado } from '@/hooks/useModuleAccess';
import { subscribeConnectivity } from '@/lib/backendReachability';
import { anotar } from '@/lib/diario';

/**
 * Decide por cuál de los dos caminos sale la app, y lo corrige solo.
 *
 * La regla es sencilla y tiene un favorito claro: **se va por el camino
 * normal salvo que no funcione**. El normal es la red global de Cloudflare;
 * el alternativo es una sola máquina en Alemania. Mandar por el alternativo a
 * alguien cuyo camino bueno funciona es cambiarle cientos de centros de datos
 * por uno, y se nota.
 *
 * De modo que:
 *
 *   · Yendo por la ALTERNATIVA, en cuanto la normal vuelva a responder, se
 *     regresa a la normal. Aunque la alternativa esté yendo bien.
 *   · Yendo por la NORMAL, sólo se cambia cuando la app dice que no llega al
 *     servidor Y la alternativa sí responde. Eso es el bloqueo del fútbol.
 *
 * Si no responde ninguna de las dos no se toca nada: eso no es un bloqueo, es
 * falta de cobertura, y cambiar de puerta sólo serviría para empeorarlo.
 */

/** Cuándo se cambió por última vez, para no estar yendo y viniendo. */
const CLAVE_ULTIMO_CAMBIO = 'v2avel.puerta.ultimoCambio';

/*
 * Media hora entre cambios, no tres minutos.
 *
 * El 30/11/2026, con la cobertura entrando y saliendo en rampa, el vigilante
 * cambió de puerta a las 08:23 y otra vez a las 08:37. Cada cambio RECARGA la
 * app, y el agente estaba en plena escala: lo vivió como que la app se le
 * quedaba congelada. Con mala cobertura las dos puertas fallan a ratos, así
 * que ir y venir no arregla nada y molesta mucho.
 */
const DESCANSO_MS = 30 * 60_000;

/**
 * ¿Está el agente dentro de una escala?
 *
 * Si lo está, NO se recarga la app pase lo que pase. Una recarga en mitad de
 * un turnaround es justo lo que no se puede hacer: pierde el foco, cierra el
 * teclado, lo manda al principio de la pantalla y, con mala cobertura, deja
 * la app en blanco un buen rato. El cambio de puerta espera a que salga.
 */
const dentroDeUnaEscala = (): boolean =>
  typeof location !== 'undefined' && location.pathname.startsWith('/turnaround/');

const ESPERA_MS = 8000;
const CADA_MS = 45_000;

/**
 * ¿Contesta este servidor? No importa QUÉ conteste —un 401 vale— sino que la
 * petición llegue a completarse. Con `no-cors` no dependemos de cabeceras.
 */
const contesta = async (base: string): Promise<boolean> => {
  if (!base) return false;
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

const puedeCambiar = (): boolean => {
  try {
    const t = Number(localStorage.getItem(CLAVE_ULTIMO_CAMBIO) ?? 0);
    return !Number.isFinite(t) || Date.now() - t > DESCANSO_MS;
  } catch {
    return false; // Sin poder recordarlo, mejor no cambiar: se evita el bucle.
  }
};

const cambiarA = (destino: 'normal' | 'alternativa'): void => {
  try { localStorage.setItem(CLAVE_ULTIMO_CAMBIO, String(Date.now())); } catch { return; }
  if (!usarPuerta(destino)) return;
  // Los permisos guardados se piden de nuevo por el camino nuevo: si lo que
  // había se apuntó durante el fallo, no vale.
  olvidarAccesoGuardado();
  anotar('puerta', `se cambia a la puerta ${destino}`);
  console.warn(`[puerta] se cambia a la ${destino}`);
  window.location.reload();
};

export const PuertaVigilante: React.FC = () => {
  useEffect(() => {
    if (!hayPermiso()) return; // Sin permiso no hay segunda puerta que valorar.

    const normal = String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '');
    let mirando = false;
    let vivo = true;
    /** Lo último que dijo el vigilante de conexión de la app. */
    let llegaAlServidor = true;

    const revisar = async () => {
      if (!vivo || mirando || !puedeCambiar()) return;
      // Nunca en mitad de una escala. Ya se mirará al salir.
      if (dentroDeUnaEscala()) return;
      mirando = true;
      try {
        if (usandoAlternativa()) {
          // Volver a casa en cuanto se pueda.
          if (await contesta(normal)) cambiarA('normal');
          return;
        }
        // En la normal sólo se actúa si la app ya está diciendo que no llega:
        // preguntar por preguntar gastaría datos y batería sin motivo.
        if (llegaAlServidor) return;
        /*
         * Se pregunta DOS veces, separadas, antes de dar por muerta la puerta
         * buena. Un fallo suelto en rampa es lo más normal del mundo; cambiar
         * de puerta por uno solo fue lo que provocó el baile del 30/11.
         */
        if (await contesta(normal)) return;          // Fue un tropiezo; sigue valiendo.
        await new Promise(r => setTimeout(r, 5000));
        if (!vivo || dentroDeUnaEscala()) return;
        if (await contesta(normal)) return;          // Se recuperó: no se toca.
        if (await contesta(PUERTA_ALTERNATIVA.supabase)) cambiarA('alternativa');
      } finally {
        mirando = false;
      }
    };

    const baja = subscribeConnectivity((estado) => {
      llegaAlServidor = estado === 'online';
      // Si se acaba de perder el servidor, se mira enseguida en vez de
      // esperar al siguiente turno: es cuando el agente está parado.
      if (!llegaAlServidor) void revisar();
    });

    const reloj = setInterval(() => { void revisar(); }, CADA_MS);
    void revisar();

    return () => { vivo = false; baja(); clearInterval(reloj); };
  }, []);

  return null;
};
