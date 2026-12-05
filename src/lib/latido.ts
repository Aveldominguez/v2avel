import { anotar } from '@/lib/diario';

/**
 * El pulso de la app.
 *
 * Un vigilante de congelaciones sólo puede avisar CUANDO EL BLOQUEO TERMINA:
 * mide el retraso de un reloj que debía sonar. Si el bloqueo no termina —si
 * la única salida es cerrar la app— ese reloj no vuelve a sonar jamás y no
 * queda constancia de nada.
 *
 * Eso es exactamente lo que pasó el 04/12/2026: la red entraba y salía cada
 * pocos minutos y el diario lo apuntaba todo… y de pronto 55 minutos sin una
 * sola línea, seguidos de un arranque. La app no estuvo tranquila: estuvo
 * muerta, y no pudo ni apuntarlo.
 *
 * Esto lo resuelve al revés: en vez de medir el bloqueo cuando acaba, deja
 * constancia de que seguía viva. Cada pocos segundos escribe la hora y si la
 * pantalla estaba delante del agente. Al arrancar se mira ese último latido:
 * si la app estaba EN PANTALLA y de repente dejó de latir, eso es una
 * congelación, y queda apuntada con la hora exacta en que murió y cuánto
 * tardó en volver.
 *
 * El matiz de «en pantalla» es lo que lo hace fiable: con la app en segundo
 * plano el móvil para los relojes a propósito y el pulso se detiene sin que
 * pase nada malo. Eso no cuenta.
 */

const CLAVE = 'v2avel.latido';
const CADA_MS = 5000;

/** Por debajo de esto es el móvil haciendo sus cosas, no una muerte. */
const MUERTE_MINIMA_MS = 45_000;

interface Latido {
  t: number;
  visible: boolean;
}

const leer = (): Latido | null => {
  try {
    const crudo = localStorage.getItem(CLAVE);
    if (!crudo) return null;
    const l = JSON.parse(crudo);
    return typeof l?.t === 'number' ? l : null;
  } catch {
    return null;
  }
};

/**
 * Mira cómo acabó la sesión anterior y lo deja dicho si acabó mal.
 *
 * Se llama UNA vez al arrancar, antes de empezar a latir.
 */
export function revisarLatidoAnterior(): void {
  const ultimo = leer();
  if (!ultimo) return;

  const parado = Date.now() - ultimo.t;
  if (parado < MUERTE_MINIMA_MS) return;      // cierre normal y reapertura rápida
  if (!ultimo.visible) return;                // estaba en segundo plano: normal

  const hora = new Date(ultimo.t).toLocaleTimeString('es-ES', {
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const minutos = Math.round(parado / 60_000);
  anotar(
    'bloqueo',
    `la app dejó de responder a las ${hora} CON LA PANTALLA DELANTE, y no volvió hasta ${minutos} min después`,
  );
}

/** Empieza a latir. Devuelve la función para parar. */
export function latir(): () => void {
  if (typeof window === 'undefined') return () => undefined;

  const pulso = () => {
    try {
      const visible = typeof document === 'undefined' || document.visibilityState === 'visible';
      localStorage.setItem(CLAVE, JSON.stringify({ t: Date.now(), visible } satisfies Latido));
    } catch {
      /* Sin almacenamiento no hay pulso, y no pasa nada. */
    }
  };

  pulso();
  const reloj = setInterval(pulso, CADA_MS);
  // Al salir ordenadamente se marca como NO visible, para no confundir un
  // cierre normal con una muerte.
  const alIrse = () => {
    try {
      localStorage.setItem(CLAVE, JSON.stringify({ t: Date.now(), visible: false } satisfies Latido));
    } catch { /* ignore */ }
  };
  window.addEventListener('pagehide', alIrse);

  return () => {
    clearInterval(reloj);
    window.removeEventListener('pagehide', alIrse);
  };
}
