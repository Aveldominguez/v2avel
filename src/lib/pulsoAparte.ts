/**
 * El segundo pulso, el que late en otro hilo.
 *
 * El latido de src/lib/latido.ts tiene un punto ciego que no se puede tapar
 * desde dentro: si deja de latir, no sabemos por qué. Hay dos causas posibles
 * y la cura es distinta en cada una:
 *
 *   a) El hilo principal se queda atascado (un bucle infinito, un render que
 *      no termina). La página sigue viva, pero no puede hacer nada: ni
 *      responder a un toque, ni repintar, ni latir. Eso es un fallo NUESTRO.
 *
 *   b) El sistema operativo mata el proceso de la página por memoria. El
 *      móvil deja la última imagen congelada en la pantalla, y nada responde
 *      porque ya no hay nadie dentro. Eso NO es un bucle: es consumo.
 *
 * Un `Worker` es un hilo aparte: un bucle infinito en el hilo principal no lo
 * para, pero una muerte del proceso sí. Así que si los dos pulsos mueren en el
 * mismo segundo, fue (b); si este sigue latiendo después de que el otro se
 * calle, fue (a). Con eso dejamos de adivinar.
 *
 * Escribe en IndexedDB porque un Worker no puede tocar localStorage.
 */

const BASE = 'v2avel-pulso';
const TIENDA = 'pulso';
const LLAVE = 'ultimo';

/**
 * El worker va escrito a mano como texto y se arranca desde un Blob, no como
 * módulo aparte: así no depende de que el empaquetador genere un fichero más
 * ni de que ese fichero esté en la caché cuando no hay cobertura.
 */
const CODIGO = `
var BASE='${BASE}', TIENDA='${TIENDA}', LLAVE='${LLAVE}', base=null;
function abrir(){
  return new Promise(function(ok,mal){
    var p=indexedDB.open(BASE,1);
    p.onupgradeneeded=function(){
      var b=p.result;
      if(!b.objectStoreNames.contains(TIENDA)) b.createObjectStore(TIENDA);
    };
    p.onsuccess=function(){ ok(p.result); };
    p.onerror=function(){ mal(p.error); };
  });
}
function latir(){
  (base?Promise.resolve(base):abrir().then(function(b){ base=b; return b; }))
    .then(function(b){
      var tx=b.transaction(TIENDA,'readwrite');
      tx.objectStore(TIENDA).put({t:Date.now()},LLAVE);
    })
    .catch(function(){ base=null; });
}
latir();
setInterval(latir,5000);
`;

const abrirBase = (): Promise<IDBDatabase> =>
  new Promise((ok, mal) => {
    const p = indexedDB.open(BASE, 1);
    p.onupgradeneeded = () => {
      const b = p.result;
      if (!b.objectStoreNames.contains(TIENDA)) b.createObjectStore(TIENDA);
    };
    p.onsuccess = () => ok(p.result);
    p.onerror = () => mal(p.error);
  });

/** La hora del último latido del hilo aparte, o null si no hay. */
export async function leerPulsoAparte(): Promise<number | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const base = await abrirBase();
    return await new Promise<number | null>((ok) => {
      const tx = base.transaction(TIENDA, 'readonly');
      const pide = tx.objectStore(TIENDA).get(LLAVE);
      pide.onsuccess = () => {
        const v = pide.result as { t?: unknown } | undefined;
        ok(typeof v?.t === 'number' ? v.t : null);
      };
      pide.onerror = () => ok(null);
    });
  } catch {
    return null;
  }
}

/** Arranca el pulso del hilo aparte. Devuelve la función para pararlo. */
export function latirAparte(): () => void {
  if (typeof Worker === 'undefined' || typeof indexedDB === 'undefined') {
    return () => undefined;
  }
  let obrero: Worker | null = null;
  let url = '';
  try {
    url = URL.createObjectURL(new Blob([CODIGO], { type: 'text/javascript' }));
    obrero = new Worker(url);
  } catch {
    if (url) URL.revokeObjectURL(url);
    return () => undefined;
  }
  return () => {
    obrero?.terminate();
    if (url) URL.revokeObjectURL(url);
  };
}
