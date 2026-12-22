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
 * Cada interruptor tiene SU valor por defecto, que es lo que vale cuando no
 * hay nada guardado, cuando lo guardado no se entiende o cuando el almacén no
 * se puede leer. Nace apagado y se enciende por defecto cuando la fase ya se
 * ha probado en rampa — hasta entonces, apagado.
 */
import { useSyncExternalStore } from 'react';

export type Interruptor =
  | 'bodegas-del-registro'
  | 'tiempos-al-registro'
  | 'diario-al-calzar';

export const ENCENDIDO = 'sí';
export const APAGADO = 'no';

/**
 * Lo que vale cada uno si nadie lo ha tocado en este aparato.
 *
 * `tiempos-al-registro` pasa a encendido el 22/12/2026. Vivía en el almacén
 * de cada móvil y nacía apagado, así que el registro de horas sólo existía en
 * los aparatos donde alguien lo había encendido a mano — en la práctica, uno.
 * Se descubrió en la W9001 de prueba: primera pasada, cero filas, y no era un
 * fallo del código. La fase 5 va a leer de ese registro y no puede leer de
 * algo que sólo está encendido en un móvil.
 *
 * Lo que NO cambia es poder apagarlo desde el panel sin publicar nada, que es
 * para lo que existen estos interruptores.
 *
 * `diario-al-calzar` nace encendido y es TEMPORAL. Está para recoger datos
 * mientras se cierran las fases 3 a 5: cada hora de calzos manda el diario
 * del móvil al panel, sin que el agente tenga que acordarse. Se apaga desde
 * el panel en cuanto sobre, y por eso es un interruptor y no una constante en
 * el código: apagarlo no puede depender de publicar una versión.
 */
const POR_DEFECTO: Record<Interruptor, boolean> = {
  'bodegas-del-registro': false,
  'tiempos-al-registro': true,
  'diario-al-calzar': true,
};

const CLAVE = (nombre: Interruptor) => `v2avel.interruptor.${nombre}`;

/** Avisa a los componentes de esta pestaña; entre pestañas ya avisa `storage`. */
const AVISO = 'v2avel:interruptor';

export function interruptorEncendido(nombre: Interruptor): boolean {
  try {
    const v = localStorage.getItem(CLAVE(nombre));
    if (v === ENCENDIDO) return true;
    if (v === APAGADO) return false;
    return POR_DEFECTO[nombre];
  } catch {
    return POR_DEFECTO[nombre];
  }
}

export function ponerInterruptor(nombre: Interruptor, encendido: boolean): void {
  try {
    /*
     * Apagar escribe «no», no borra la clave.
     *
     * Antes apagar borraba, porque con todo apagado por defecto borrar y
     * apagar eran lo mismo. Ya no: con `tiempos-al-registro` encendido por
     * defecto, borrar la clave sería volver a encenderlo. Quien lo apaga en
     * rampa porque algo va mal necesita que siga apagado mañana.
     */
    localStorage.setItem(CLAVE(nombre), encendido ? ENCENDIDO : APAGADO);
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
    () => POR_DEFECTO[nombre],
  );
}
