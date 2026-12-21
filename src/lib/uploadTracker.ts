/**
 * Cuántas subidas de adjuntos hay en marcha ahora mismo.
 *
 * Los tres apartados que suben archivos (hoja de carga, adjuntar file y fotos
 * de observaciones) están en componentes distintos y quien lo enseña vive en
 * otro sitio. Un contador de módulo evita tener que hacer llegar ese estado a
 * mano por media pantalla.
 *
 * Lo que NO hace, desde el 21/12/2026: bloquear Guardar. Durante dos años lo
 * bloqueó, y el día que dos fotos se abortaron por la cobertura de plataforma
 * el agente se quedó sin poder guardar una escala en puerta. El adjunto ya
 * está protegido por tres vías —el guardado inmediato en cuanto cambia la
 * lista de adjuntos, el borrador del móvil y la copia en IndexedDB—, así que
 * el bloqueo sólo costaba lo que no se recupera: las horas.
 */

/**
 * Cuándo empezó cada subida que sigue en marcha, en orden.
 *
 * Antes esto era un número y una sola marca de «última vez que se movió el
 * contador», y esa marca es la que falló el 21/12/2026: con dos fotos en
 * vuelo, cada vez que una de ellas se movía se reiniciaba el plazo de la
 * otra, así que una subida podía estar atascada indefinidamente sin que el
 * contador llegara nunca a estar tres minutos quieto. Guardando la hora de
 * cada una se mide lo que de verdad importa: cuánto lleva en marcha ESTA.
 *
 * La cola se procesa en orden, así que al terminar una se descuenta la más
 * antigua.
 */
let enCurso: number[] = [];
const oyentes = new Set<(n: number) => void>();

const avisar = () => {
  oyentes.forEach(f => f(enCurso.length));
};

export const uploadStarted = (): void => { enCurso.push(Date.now()); avisar(); };

export const uploadFinished = (): void => {
  enCurso.shift();
  avisar();
};

export const getUploadsInFlight = (): number => enCurso.length;

export const subscribeUploads = (f: (n: number) => void): (() => void) => {
  oyentes.add(f);
  f(enCurso.length);
  return () => { oyentes.delete(f); };
};

/** Sólo para los tests: deja el contador a cero entre casos. */
export const __resetUploadTracker = (): void => { enCurso = []; avisar(); };

/**
 * La válvula de seguridad del contador.
 *
 * Desde el 21/12/2026 este contador ya no bloquea Guardar —sólo mueve el
 * indicador de «subiendo»—, pero una subida eterna sigue sin tener sentido:
 * deja el indicador girando para siempre y hace creer al agente que algo va
 * en camino cuando no va nada.
 *
 * Lo que se mide es la edad de cada subida, no el tiempo que el contador
 * lleva quieto. Esa fue la lección del 21/12: con dos fotos en vuelo se
 * turnaban para reiniciar el plazo y la válvula no abría nunca.
 *
 * Soltar de más no pierde nada: la foto se queda en la copia del móvil
 * (IndexedDB) y vuelve con «Recuperar archivos».
 */
const ATASCADO_MS = 3 * 60_000;

export function vigilarSubidasAtascadas(
  anotar?: (texto: string) => void,
): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const reloj = setInterval(() => {
    const limite = Date.now() - ATASCADO_MS;
    const atascadas = enCurso.filter(t => t <= limite).length;
    if (!atascadas) return;
    enCurso = enCurso.filter(t => t > limite);
    avisar();
    anotar?.(
      `${atascadas} subida(s) llevaban más de 3 min en marcha; se dan por ` +
        'atascadas. El archivo sigue en el móvil y vuelve con Recuperar archivos.',
    );
  }, 30_000);
  return () => clearInterval(reloj);
}
