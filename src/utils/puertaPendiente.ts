/**
 * La decisión de cambiar de puerta tomada mientras había una escala abierta.
 *
 * Vive aparte del componente para poder probarla y para no romper el refresco
 * en caliente del desarrollo.
 */

export interface Pendiente {
  destino: 'normal' | 'alternativa';
  cuando: number;
}

/**
 * Cuánto vale una decisión guardada.
 *
 * Si el agente tarda media hora en cerrar la escala, lo que se midió al
 * principio ya no dice nada: la puerta buena puede haber vuelto mientras
 * tanto. Pasado este rato se tira la decisión y se vuelve a medir, que cuesta
 * dos peticiones de cabecera.
 */
export const FRESCURA_MS = 5 * 60_000;

/** ¿Es una decisión guardada de las nuestras? */
export const esPendiente = (x: unknown): x is Pendiente =>
  !!x && typeof x === 'object' &&
  ((x as Pendiente).destino === 'normal' || (x as Pendiente).destino === 'alternativa') &&
  typeof (x as Pendiente).cuando === 'number';

/** ¿Sigue valiendo lo que se decidió? */
export const sigueValiendo = (p: Pendiente | null, ahora = Date.now()): boolean =>
  !!p && ahora - p.cuando >= 0 && ahora - p.cuando <= FRESCURA_MS;
