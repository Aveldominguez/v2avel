/**
 * Interruptores de fase.
 *
 * Cada fase de PLAN_POR_BLOQUES.md se publica apagada. Si en plena jornada
 * algo sale raro en rampa, se apaga desde el panel y la app vuelve al
 * comportamiento de siempre SIN publicar nada: apagar no depende de que haya
 * cobertura para bajarse una versión nueva, que es justo lo que no hay cuando
 * hace falta.
 *
 * Viven en el almacén local a propósito, no en la base de datos. Son del
 * aparato, no de la cuenta: el móvil que está dando problemas se apaga solo,
 * sin tocar a los demás, y se puede apagar sin servidor.
 *
 * Apagado es siempre el valor por defecto. Un almacén que no se puede leer,
 * una clave que no existe o un valor que no se entiende dan apagado.
 */
import { useSyncExternalStore } from 'react';

export type Interruptor = 'bodegas-del-registro' | 'tiempos-al-registro';

export const ENCENDIDO = 'sí';

const CLAVE = (nombre: Interruptor) => `v2avel.interruptor.${nombre}`;

/** Avisa a los componentes de esta pestaña; entre pestañas ya avisa `storage`. */
const AVISO = 'v2avel:interruptor';

export function interruptorEncendido(nombre: Interruptor): boolean {
  try {
    return localStorage.getItem(CLAVE(nombre)) === ENCENDIDO;
  } catch {
    return false;
  }
}

export function ponerInterruptor(nombre: Interruptor, encendido: boolean): void {
  try {
    if (encendido) localStorage.setItem(CLAVE(nombre), ENCENDIDO);
    else localStorage.removeItem(CLAVE(nombre));
  } catch {
    /* almacén lleno o bloqueado: se queda como estaba */
  }
  try {
    window.dispatchEvent(new CustomEvent(AVISO, { detail: nombre }));
  } catch {
    /* sin ventana (pruebas en node) */
  }
}

function suscribir(avisar: () => void): () => void {
  window.addEventListener(AVISO, avisar);
  window.addEventListener('storage', avisar);
  return () => {
    window.removeEventListener(AVISO, avisar);
    window.removeEventListener('storage', avisar);
  };
}

/**
 * Lee un interruptor y se entera de los cambios.
 *
 * Con `useSyncExternalStore` para que todas las pantallas que lo miran cambien
 * a la vez: si se apaga desde el panel con el formulario abierto detrás, el
 * formulario se entera sin recargar.
 */
export function useInterruptor(nombre: Interruptor): boolean {
  return useSyncExternalStore(
    suscribir,
    () => interruptorEncendido(nombre),
    () => false,
  );
}
