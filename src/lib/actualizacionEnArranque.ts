/**
 * Coger la versión nueva al abrir, sin que nadie tenga que tocar el banner.
 *
 * El banner existe desde hace tiempo y funciona, pero espera a que alguien lo
 * pulse. Con el avión en puerta nadie lo pulsa, así que había móviles dando
 * vueltas con paquetes viejos: el 16/12 el diario traía líneas con un formato
 * que el código de ese día ya no podía escribir.
 *
 * Eso hasta ahora era un incordio. En cuanto la app guarde por campos y admita
 * varias cuentas a la vez en la misma escala, deja de serlo: dos móviles con
 * versiones distintas escribiendo en la misma escala se pisan el trabajo, y esa
 * hora acaba en el parte que se manda a la compañía.
 *
 * Reglas, y el motivo de cada una:
 *
 *  - SÓLO en arranque en frío. Recargar con una escala a medias es exactamente
 *    el susto que estamos persiguiendo; al abrir no hay nada escrito a mano.
 *  - NUNCA con una escala abierta en pantalla, aunque sea arranque en frío: la
 *    app vuelve a la última ruta, y si esa ruta es el formulario, una recarga
 *    automática se ve igual que un cuelgue.
 *  - SÓLO con el servidor alcanzable. La recarga tiene que poder traer el
 *    paquete nuevo; sin conexión se queda a medias.
 *  - UNA sola vez por versión de destino. Si se intentó llegar a la 4.920 y
 *    seguimos en la 4.918, no se vuelve a intentar: se deja el banner. Sin esto
 *    un despliegue a medias en el CDN deja la app recargándose en bucle, que es
 *    peor que la versión vieja.
 *  - Y NO se borran cachés ni se desregistra el service worker. Eso lo hace el
 *    botón de la cabecera a mano. Hacerlo solo deja la app sin copia offline
 *    justo cuando la cobertura es mala, y entonces no arranca.
 */
import { anotar } from '@/lib/diario';

export const CLAVE_SESION_VIVA = 'v2avel.sesion.viva';
export const CLAVE_INTENTO = 'v2avel.actualizacion.intentada';

/** Cuánto se espera a que el service worker nuevo tome el mando. */
export const TOPE_RELEVO_MS = 20_000;

/**
 * ¿Se acaba de abrir la app, o ya estaba abierta?
 *
 * `sessionStorage` dura lo que dura la app abierta y se vacía al cerrarla del
 * todo, que es justo la diferencia que hace falta. Llamar a esto MARCA la
 * sesión, así que la segunda llamada ya dice que no.
 */
export const esArranqueEnFrio = (): boolean => {
  try {
    const yaEstaba = sessionStorage.getItem(CLAVE_SESION_VIVA) !== null;
    sessionStorage.setItem(CLAVE_SESION_VIVA, '1');
    return !yaEstaba;
  } catch {
    // Modo privado o almacenamiento capado: no se puede distinguir, así que no
    // se recarga nada. Queda el banner.
    return false;
  }
};

let recordado: boolean | null = null;

/**
 * Lo mismo, pero contesta igual durante toda la carga de la página.
 *
 * React monta los efectos dos veces en desarrollo, y `esArranqueEnFrio` marca
 * la sesión al preguntar: la segunda pasada diría que la app ya estaba abierta
 * y no se actualizaría nunca. Esta es la que usa la app.
 */
export const arranqueEnFrio = (): boolean => {
  if (recordado === null) recordado = esArranqueEnFrio();
  return recordado;
};

/** Sólo para los tests: vuelve a empezar. */
export const olvidarArranque = (): void => { recordado = null; };

/** ¿Esta ruta es una escala abierta? */
export const esRutaDeEscala = (ruta: string): boolean => /^\/turnaround(\/|$)/.test(ruta);

export interface Circunstancias {
  arranqueEnFrio: boolean;
  versionLocal: string;
  versionRemota: string;
  ruta: string;
  servidorAlcanzable: boolean;
  /** Versión a la que ya se intentó saltar y no entró, si la hubo. */
  intentoPrevio: string | null;
}

export type Decision =
  | { aplicar: true }
  | { aplicar: false; porque: string };

/**
 * La decisión, aparte de todo lo que toca el navegador, para poder probarla.
 * El orden importa: el primer motivo que impide actualizar es el que se cuenta.
 */
export function decidirActualizacion(c: Circunstancias): Decision {
  if (!c.versionRemota || c.versionRemota === c.versionLocal) {
    return { aplicar: false, porque: 'ya está en la última versión' };
  }
  if (!c.arranqueEnFrio) {
    return { aplicar: false, porque: 'la app ya estaba abierta: no se recarga con trabajo a medias' };
  }
  if (esRutaDeEscala(c.ruta)) {
    return { aplicar: false, porque: 'hay una escala abierta en pantalla' };
  }
  if (!c.servidorAlcanzable) {
    return { aplicar: false, porque: 'no se llega al servidor: la recarga no podría traer el paquete nuevo' };
  }
  if (c.intentoPrevio === c.versionRemota) {
    return {
      aplicar: false,
      porque: `ya se intentó saltar a la v${c.versionRemota} y no entró: se deja el banner`,
    };
  }
  return { aplicar: true };
}

export const leerIntentoPrevio = (): string | null => {
  try { return localStorage.getItem(CLAVE_INTENTO); } catch { return null; }
};

export const apuntarIntento = (version: string): void => {
  try { localStorage.setItem(CLAVE_INTENTO, version); } catch { /* da igual */ }
};

/**
 * Se llama cuando la versión de destino YA está corriendo: a partir de ahí el
 * intento deja de contar, y el siguiente despliegue puede volver a intentarlo.
 */
export const olvidarIntento = (versionLocal: string): void => {
  try {
    if (localStorage.getItem(CLAVE_INTENTO) === versionLocal) {
      localStorage.removeItem(CLAVE_INTENTO);
    }
  } catch { /* da igual */ }
};

/**
 * Pide al service worker que se actualice y recarga en cuanto el nuevo toma el
 * mando. Devuelve `false` si no se pudo (no hay service worker, o tardó más de
 * la cuenta), y entonces queda el banner de siempre.
 */
export async function recargarConElPaqueteNuevo(
  recargar: () => void = () => window.location.reload(),
): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false;
  const registro = await navigator.serviceWorker.getRegistration();
  if (!registro) return false;

  const relevo = new Promise<boolean>((resolve) => {
    const alRelevar = () => resolve(true);
    navigator.serviceWorker.addEventListener('controllerchange', alRelevar, { once: true });
    setTimeout(() => {
      navigator.serviceWorker.removeEventListener('controllerchange', alRelevar);
      resolve(false);
    }, TOPE_RELEVO_MS);
  });

  await registro.update();
  const relevado = await relevo;
  if (relevado) recargar();
  return relevado;
}

/**
 * El pegamento: mira las circunstancias, lo deja escrito en el diario pase lo
 * que pase —porque saber POR QUÉ no se actualizó un móvil vale tanto como que
 * se actualice— y recarga si procede.
 */
export async function actualizarAlArrancar(c: Circunstancias): Promise<boolean> {
  const decision = decidirActualizacion(c);
  if (decision.aplicar === false) {
    // La versión igual es el caso normal de cada arranque: no se escribe.
    if (c.versionRemota && c.versionRemota !== c.versionLocal) {
      anotar('aviso', `hay la v${c.versionRemota} y este móvil va por la v${c.versionLocal}, pero no se actualiza sola: ${decision.porque}`);
    }
    return false;
  }

  anotar('aviso', `actualizando sola de la v${c.versionLocal} a la v${c.versionRemota} al abrir`);
  apuntarIntento(c.versionRemota);

  const fue = await recargarConElPaqueteNuevo();
  if (!fue) {
    anotar('aviso', `el service worker no tomó el mando en ${TOPE_RELEVO_MS / 1000} s: queda el banner`);
  }
  return fue;
}
